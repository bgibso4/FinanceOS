import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { DEFAULT_DATE_PRESET, parseFilters } from '@/lib/filters';
import { searchTransactions } from '@/lib/transaction-search';
import type { DateRangePreset } from '@/lib/types';
import { autoCategorize, normalizeMerchant } from '@/lib/categorization';

const createSchema = z.object({
  date: z.string(),
  amount: z.number(),
  accountId: z.string(),
  merchant: z.string(),
  categoryId: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
});

const PRESETS = new Set<string>([
  'this-month',
  'last-month',
  'last-3-months',
  'ytd',
  'last-12-months',
  'all-time',
  'custom',
]);

export async function GET(req: NextRequest) {
  const search = req.nextUrl.searchParams;
  const requested = search.get('preset') ?? '';
  const preset = PRESETS.has(requested) ? (requested as DateRangePreset) : DEFAULT_DATE_PRESET;
  return NextResponse.json(await searchTransactions(prisma, parseFilters(search), preset));
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSchema.parse(body);
  const categorization =
    parsed.categoryId !== undefined
      ? { categoryId: parsed.categoryId, confidence: 0.99 }
      : await autoCategorize(
          prisma,
          parsed.merchant,
          parsed.note ?? null,
          parsed.amount,
          parsed.accountId
        );

  // Parse date as UTC to avoid timezone issues
  const dateStr = parsed.date.split('T')[0]; // Get YYYY-MM-DD
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

  const tx = await prisma.transaction.create({
    data: {
      date: utcDate,
      amount: parsed.amount,
      accountId: parsed.accountId,
      merchant: parsed.merchant,
      merchantNormalized: normalizeMerchant(parsed.merchant),
      note: parsed.note,
      categoryId: categorization.categoryId ?? null,
      confidenceScore: categorization.confidence,
      tags: parsed.tags ? JSON.stringify(parsed.tags) : '[]',
    },
  });
  return NextResponse.json(tx);
}
