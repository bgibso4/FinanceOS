import type { PrismaClient } from '@prisma/client';

/** A recorded net worth on a calendar day, `YYYY-MM-DD`. */
export type NetWorthPoint = { date: string; netWorth: number };

export type NetWorthHistory = {
  /** The last snapshot before the window: what the window's change is measured from. */
  baseline: NetWorthPoint | null;
  /** The snapshots inside the window, oldest first. */
  points: NetWorthPoint[];
};

const toPoint = (s: { date: Date; netWorth: number }): NetWorthPoint => ({
  date: s.date.toISOString().slice(0, 10),
  netWorth: s.netWorth,
});

/** Net worth as recorded by snapshots, around and inside a window. */
export async function netWorthHistory(
  prisma: PrismaClient,
  startDate: Date,
  endDate: Date
): Promise<NetWorthHistory> {
  const [baseline, inside] = await Promise.all([
    prisma.netWorthSnapshot.findFirst({
      where: { date: { lt: startDate } },
      orderBy: { date: 'desc' },
    }),
    prisma.netWorthSnapshot.findMany({
      where: { date: { gte: startDate, lte: endDate } },
      orderBy: { date: 'asc' },
    }),
  ]);
  return { baseline: baseline && toPoint(baseline), points: inside.map(toPoint) };
}
