import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { netWorthHistory } from '@/lib/net-worth';
import { setupTestDb, teardownTestDb, resetTestDb } from '../../helpers/db';

describe('netWorthHistory', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await resetTestDb();
  });

  const snapshot = (date: string, netWorth: number) =>
    prisma.netWorthSnapshot.create({
      data: {
        date: new Date(date),
        netWorth,
        totalAssets: netWorth,
        totalLiabilities: 0,
        accountBalances: '{}',
      },
    });

  const year2026 = [
    new Date('2026-01-01T00:00:00Z'),
    new Date('2026-12-31T23:59:59.999Z'),
  ] as const;

  it('takes the last snapshot before the window as its baseline, then those inside it', async () => {
    await snapshot('2025-07-01T00:00:00Z', 300);
    await snapshot('2025-10-01T00:00:00Z', 350);
    await snapshot('2026-04-01T00:00:00Z', 400);
    await snapshot('2026-10-01T00:00:00Z', 450);

    const history = await netWorthHistory(prisma, ...year2026);

    expect(history.baseline).toEqual({ date: '2025-10-01', netWorth: 350 });
    expect(history.points).toEqual([
      { date: '2026-04-01', netWorth: 400 },
      { date: '2026-10-01', netWorth: 450 },
    ]);
  });

  it('has no baseline when nothing was recorded before the window', async () => {
    await snapshot('2026-04-01T00:00:00Z', 400);

    const history = await netWorthHistory(prisma, ...year2026);

    expect(history.baseline).toBeNull();
    expect(history.points).toEqual([{ date: '2026-04-01', netWorth: 400 }]);
  });
});
