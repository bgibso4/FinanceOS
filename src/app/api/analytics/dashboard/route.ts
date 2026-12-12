import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { dashboardAnalytics } from '@/lib/analytics';
import { netWorthHistory } from '@/lib/net-worth';
import {
  compareRangeParam,
  DEFAULT_DATE_PRESET,
  parseFilters,
  resolveDateRange,
} from '@/lib/filters';

export async function GET(req: NextRequest) {
  const search = req.nextUrl.searchParams;
  const filters = parseFilters(search);
  const preset = (search.get('preset') ?? DEFAULT_DATE_PRESET) as any;
  const { startDate, endDate } = resolveDateRange(preset, filters.startDate, filters.endDate);

  const [payload, netWorth] = await Promise.all([
    dashboardAnalytics(prisma, filters, startDate, endDate, compareRangeParam(search)),
    netWorthHistory(prisma, startDate, endDate),
  ]);
  return NextResponse.json({ ...payload, netWorth });
}
