import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { monthlyCashFlow } from '@/lib/analytics';
import { localDay, utcMonthRange } from '@/lib/dates';
import { addMonths } from '@/lib/price-index/months';
import type { CashFlowMonth, CashFlowResponse } from '@/lib/cash-flow';

const querySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});

const emptyMonth = (month: string): CashFlowMonth => ({
  month,
  income: 0,
  incomeOutside: 0,
  spending: 0,
  spendingOutside: 0,
  source: 'none',
});

export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse({
    year: req.nextUrl.searchParams.get('year') ?? localDay().slice(0, 4),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 });
  }
  const { year } = parsed.data;

  try {
    // Feb of year-2 through Dec of year: last year's months plus the 11 before January of it
    const first = `${year - 2}-02`;
    const last = `${year}-12`;
    const start = utcMonthRange(year - 2, 1).start;
    const end = utcMonthRange(year, 11).end;

    const [counted, snapshots, settings, firstTx, firstSnapshot] = await Promise.all([
      monthlyCashFlow(prisma, start, end),
      prisma.monthlySnapshot.findMany({ where: { month: { gte: first, lte: last } } }),
      prisma.userSettings.findFirst({ select: { savingsTargetPct: true } }),
      prisma.transaction.findFirst({
        where: {
          isTransfer: false,
          isOffset: false,
          account: { trackingMode: 'cash_flow' },
        },
        orderBy: { date: 'asc' },
        select: { date: true },
      }),
      prisma.monthlySnapshot.findFirst({
        where: { OR: [{ incomeTotal: { not: 0 } }, { spendingTotal: { not: 0 } }] },
        orderBy: { month: 'asc' },
        select: { month: true },
      }),
    ]);

    const byMonth = new Map(counted.map((m) => [m.month, m]));
    // Snapshot totals are already in base currency; the old route used them as stored
    const snapshotByMonth = new Map(snapshots.map((s) => [s.month, s]));

    const months: CashFlowMonth[] = [];
    for (let month = first; month <= last; month = addMonths(month, 1)) {
      const tx = byMonth.get(month);
      const snap = snapshotByMonth.get(month);
      if (tx && tx.txCount > 0) {
        months.push({
          month,
          income: tx.income,
          incomeOutside: tx.incomeOutside,
          spending: tx.spending,
          spendingOutside: tx.spendingOutside,
          source: 'transactions',
        });
      } else if (snap && (snap.incomeTotal !== 0 || snap.spendingTotal !== 0)) {
        months.push({
          ...emptyMonth(month),
          income: snap.incomeTotal,
          spending: snap.spendingTotal,
          source: 'backfill',
        });
      } else {
        months.push(emptyMonth(month));
      }
    }

    const years = [
      firstTx ? firstTx.date.getUTCFullYear() : null,
      firstSnapshot ? Number(firstSnapshot.month.slice(0, 4)) : null,
    ].filter((y): y is number => y !== null);

    const body: CashFlowResponse = {
      year,
      minYear: years.length ? Math.min(...years) : null,
      targetPct: settings?.savingsTargetPct ?? null,
      months,
    };
    return NextResponse.json(body);
  } catch (error) {
    console.error('Failed to generate cash flow report:', error);
    return NextResponse.json({ error: 'Failed to generate report' }, { status: 500 });
  }
}
