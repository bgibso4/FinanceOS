import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { searchTransactions } from '@/lib/transaction-search';
import { UNCATEGORIZED } from '@/lib/transaction-filters';
import { setupTestDb, teardownTestDb, resetTestDb } from '../../helpers/db';
import {
  createAccountData,
  createCategoryData,
  createTransactionData,
} from '../../helpers/factories';

describe('searchTransactions', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = await setupTestDb();
  });
  afterAll(async () => {
    await teardownTestDb();
  });
  beforeEach(async () => {
    await resetTestDb();
    await prisma.userSettings.create({ data: { baseCurrency: 'USD' } });
    await prisma.account.createMany({
      data: [
        createAccountData({ id: 'acc-a', name: 'A' }),
        createAccountData({ id: 'acc-b', name: 'B' }),
      ],
    });
    await prisma.category.createMany({
      data: [
        createCategoryData({ id: 'cat-groceries', name: 'Groceries' }),
        createCategoryData({ id: 'cat-rent', name: 'Rent' }),
      ],
    });
  });

  const add = (overrides: Parameters<typeof createTransactionData>[1], account = 'acc-a') =>
    prisma.transaction.create({
      data: createTransactionData(account, { date: new Date(), ...overrides }),
    });
  const run = (filters = {}, preset = 'all-time' as const) =>
    searchTransactions(prisma, filters, preset);

  it('finds by merchant, note and amount across all time', async () => {
    await add({ date: new Date('2019-03-04T00:00:00Z'), merchant: 'AMAZON MKTP', amount: -43.2 });
    await add({ merchant: 'Home Store', note: 'desk lamp', amount: -61.89 });
    await add({ merchant: 'Other', amount: -5 });
    expect((await run({ q: 'amazon' })).transactions).toHaveLength(1);
    expect((await run({ q: 'lamp' })).transactions).toHaveLength(1);
    expect((await run({ q: '43.20' })).transactions).toHaveLength(1);
  });

  it('whole dollars match the dollar, sign ignored', async () => {
    await add({ merchant: 'P', amount: 43.99 });
    await add({ merchant: 'Q', amount: -43 });
    await add({ merchant: 'R', amount: -44 });
    expect((await run({ q: '43' })).transactions).toHaveLength(2);
  });

  it('a % in the search is literal', async () => {
    await add({ merchant: '50% OFF' });
    await add({ merchant: '500 STORE' });
    const { transactions } = await run({ q: '50%' });
    expect(transactions.map((t) => t.merchant)).toEqual(['50% OFF']);
  });

  it('an _ in the search is literal', async () => {
    await add({ merchant: 'car_wash' });
    await add({ merchant: 'carXwash' });
    const { transactions } = await run({ q: 'car_wash' });
    expect(transactions.map((t) => t.merchant)).toEqual(['car_wash']);
  });

  it('search combines with Uncategorized', async () => {
    await add({ merchant: 'Shop A' });
    await add({ merchant: 'Shop B', categoryId: 'cat-groceries' });
    await add({ merchant: 'Cafe' });
    const { transactions } = await run({ q: 'shop', categories: [UNCATEGORIZED] });
    expect(transactions.map((t) => t.merchant)).toEqual(['Shop A']);
  });

  it('counts leave out only their own list', async () => {
    await add({ merchant: 'G1', categoryId: 'cat-groceries' }, 'acc-a');
    await add({ merchant: 'G2', categoryId: 'cat-groceries' }, 'acc-b');
    await add({ merchant: 'R1', categoryId: 'cat-rent' }, 'acc-a');
    const { counts } = await run({ categories: ['cat-groceries'] });
    expect(counts.categories).toEqual({ 'cat-groceries': 2, 'cat-rent': 1 });
    expect(counts.accounts).toEqual({ 'acc-a': 1, 'acc-b': 1 });
  });

  it('counts keep the search in every list', async () => {
    await add({ merchant: 'Shop G1', categoryId: 'cat-groceries' }, 'acc-a');
    await add({ merchant: 'Shop G2', categoryId: 'cat-groceries' }, 'acc-b');
    await add({ merchant: 'Cafe G3', categoryId: 'cat-groceries' }, 'acc-a');
    await add({ merchant: 'Shop R1', categoryId: 'cat-rent' }, 'acc-a');
    const { counts } = await run({ q: 'shop', categories: ['cat-groceries'] });
    expect(counts.categories).toEqual({ 'cat-groceries': 2, 'cat-rent': 1 });
    expect(counts.accounts).toEqual({ 'acc-a': 1, 'acc-b': 1 });
  });

  it('summary nets refunds, leaves out transfers and offsets', async () => {
    const purchase = await add({ merchant: 'Purchase', amount: -100 });
    await add({ merchant: 'Refund', amount: 30, isOffset: true, linkedTransactionId: purchase.id });
    await add({ merchant: 'Move', amount: -500, isTransfer: true });
    await add({ merchant: 'Pay', amount: 1000 });
    const { summary } = await run();
    expect(summary).toEqual({ count: 4, moneyOut: 70, moneyIn: 1000 });
  });

  it('summary converts other currencies to base', async () => {
    await prisma.account.create({
      data: createAccountData({ id: 'acc-cad', name: 'CAD', currency: 'CAD' }),
    });
    await prisma.exchangeRate.create({
      data: {
        fromCurrency: 'CAD',
        toCurrency: 'USD',
        date: new Date('2026-01-01T00:00:00.000Z'),
        rate: 0.5,
      },
    });
    await add({ merchant: 'Maple', amount: -100 }, 'acc-cad');
    const { summary } = await run();
    expect(summary.moneyOut).toBeCloseTo(50, 2);
  });

  it('every row carries its currency, linked rows included, and nets across currencies', async () => {
    await prisma.account.create({
      data: createAccountData({ id: 'acc-cad', name: 'CAD', currency: 'CAD' }),
    });
    await prisma.exchangeRate.create({
      data: {
        fromCurrency: 'CAD',
        toCurrency: 'USD',
        date: new Date('2026-01-01T00:00:00.000Z'),
        rate: 0.75,
      },
    });
    const purchase = await add({ merchant: 'Tickets', amount: -1000 });
    await add(
      { merchant: 'Payback', amount: 700, isOffset: true, linkedTransactionId: purchase.id },
      'acc-cad'
    );

    const { transactions, summary } = await run();
    const tickets = transactions.find((t) => t.merchant === 'Tickets')!;
    const payback = transactions.find((t) => t.merchant === 'Payback')!;

    expect(tickets.currency).toBe('USD');
    expect(tickets.offsetTransactions[0].currency).toBe('CAD');
    expect(tickets.net).toBeCloseTo(-475, 2);
    expect(payback.currency).toBe('CAD');
    expect(payback.linkedTransaction?.currency).toBe('USD');
    expect(summary.moneyOut).toBeCloseTo(475, 2);
  });
});
