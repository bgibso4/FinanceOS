import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { cleanupTransferPair, createImportHash } from '@/lib/sync-common';
import { normalizeMerchant } from '@/lib/categorization';
import { RateBook } from '@/lib/fx/rate-book';
import { TX_ROW_INCLUDE, toTxRow } from '@/lib/transaction-rows';

const updateSchema = z.object({
  date: z
    .string()
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      // Parse date as UTC to avoid timezone issues
      const dateStr = val.split('T')[0]; // Get YYYY-MM-DD
      const [year, month, day] = dateStr.split('-').map(Number);
      return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    }),
  amount: z.number().optional(),
  merchant: z.string().optional(),
  categoryId: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  note: z.string().nullable().optional(),
  isTransfer: z.boolean().optional(),
  isOutsideBudget: z.boolean().optional(),
  transferGroupId: z.string().nullable().optional(),
  confidenceScore: z.number().optional(),
  isOffset: z.boolean().optional(),
  linkedTransactionId: z.string().nullable().optional(),
  tripId: z.string().nullable().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [transaction, rates] = await Promise.all([
    prisma.transaction.findUnique({ where: { id }, include: TX_ROW_INCLUDE }),
    RateBook.load(prisma),
  ]);
  if (!transaction) {
    return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
  }
  return NextResponse.json(toTxRow(transaction, rates));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const parsed = updateSchema.parse(body);

  // Split parents are never on a trip: their parts carry it.
  if (parsed.tripId) {
    const target = await prisma.transaction.findUniqueOrThrow({
      where: { id },
      select: { isSplitParent: true },
    });
    if (target.isSplitParent) {
      return NextResponse.json(
        { error: 'A split transaction cannot join a trip' },
        { status: 400 }
      );
    }
  }

  // A row is never both a transfer and outside budget. Judge the resulting state:
  // explicitly ticking outside budget on a (resulting) transfer is refused; making a
  // row a transfer clears the tick.
  if (parsed.isTransfer !== undefined || parsed.isOutsideBudget !== undefined) {
    const existing = await prisma.transaction.findUniqueOrThrow({
      where: { id },
      select: { isTransfer: true },
    });
    const willBeTransfer = parsed.isTransfer ?? existing.isTransfer;
    if (willBeTransfer && parsed.isOutsideBudget === true) {
      return NextResponse.json({ error: "A transfer can't be outside budget" }, { status: 400 });
    }
  }

  // If editing a split part's amount, enforce sum constraint
  if (parsed.amount !== undefined) {
    const current = await prisma.transaction.findUniqueOrThrow({
      where: { id },
    });

    if (current.parentTransactionId) {
      const parent = await prisma.transaction.findUniqueOrThrow({
        where: { id: current.parentTransactionId },
      });

      const siblings = await prisma.transaction.findMany({
        where: {
          parentTransactionId: current.parentTransactionId,
          id: { not: id },
        },
      });

      const siblingSum = siblings.reduce((sum, s) => sum + s.amount, 0);
      const newTotal = siblingSum + parsed.amount;

      if (Math.abs(newTotal - parent.amount) > 0.001) {
        return NextResponse.json(
          {
            error: `Split parts must sum to ${parent.amount}. New sum would be: ${newTotal}`,
          },
          { status: 400 }
        );
      }
    }
  }

  // If manually setting a category, boost confidence to 1.0 (manual override)
  const updateData: any = {
    ...parsed,
    tags: parsed.tags ? JSON.stringify(parsed.tags) : undefined,
  };

  if (parsed.isTransfer === true) updateData.isOutsideBudget = false;

  // If categoryId is being set and confidence isn't explicitly provided, set to 1.0
  if (parsed.categoryId !== undefined && parsed.confidenceScore === undefined) {
    updateData.confidenceScore = 1.0;
  }

  // importHash is derived from (accountId, date, amount, merchantNormalized). Editing any
  // of those without recomputing leaves a hash describing the row's OLD values, which
  // silently defeats the importHash dedup tier — a later sync of the same transaction
  // computes the correct hash, matches nothing, and inserts a duplicate.
  const editsHashInputs =
    parsed.date !== undefined || parsed.amount !== undefined || parsed.merchant !== undefined;

  if (editsHashInputs) {
    const current = await prisma.transaction.findUniqueOrThrow({
      where: { id },
      select: { accountId: true, date: true, amount: true, merchant: true },
    });

    const nextMerchant = parsed.merchant ?? current.merchant;
    const nextMerchantNormalized = normalizeMerchant(nextMerchant);

    updateData.merchantNormalized = nextMerchantNormalized;
    updateData.importHash = createImportHash(
      current.accountId,
      parsed.date ?? current.date,
      parsed.amount ?? current.amount,
      nextMerchantNormalized
    );
  }

  const tx = await prisma.transaction.update({
    where: { id },
    data: updateData,
  });
  return NextResponse.json(tx);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const tx = await prisma.transaction.findUniqueOrThrow({ where: { id } });

    if (tx.parentTransactionId) {
      return NextResponse.json(
        { error: 'Cannot delete a split part. Use unsplit to restore the original transaction.' },
        { status: 400 }
      );
    }

    await cleanupTransferPair(id);
    await prisma.transaction.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to delete transaction' }, { status: 500 });
  }
}
