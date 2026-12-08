'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ChangeIndicator, MetricCell, MetricStrip } from '@/components/ui/metric-strip';
import { PeriodStepper, YearList } from '@/components/ui/period-stepper';
import { monthAnalyticsHref } from '@/lib/analytics-query';
import {
  YEAR_RANGE,
  finishedMonths,
  inProgressMonth,
  rolling12,
  yearTotals,
  type CashFlowResponse,
} from '@/lib/cash-flow';
import { fmtMoney } from '@/lib/currency';
import { fmtCalendarDay, localDay } from '@/lib/dates';
import { addMonths } from '@/lib/price-index/months';
import { CashFlowChart } from './cash-flow-chart';
import { CashFlowTable } from './cash-flow-table';
import { fmtRate } from './cash-flow-format';
import { TargetPill } from './target-pill';

/** The track's right end: 60%, or the target when that is higher. */
const TRACK_MAX = 0.6;
/** Header plus the chart's 250px plot, so the page doesn't jump while loading. */
const CHART_PLACEHOLDER_HEIGHT = 330;

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;
const shortMonth = (m: string) => fmtCalendarDay(`${m}-01`, { month: 'short' });
const monthYear = (m: string) => fmtCalendarDay(`${m}-01`, { month: 'short', year: 'numeric' });
/** `Jan–Nov` for the first `count` months; `Jan` alone for one. */
const monthSpan = (year: number, count: number) =>
  count === 1
    ? shortMonth(monthKey(year, 1))
    : `${shortMonth(monthKey(year, 1))}–${shortMonth(monthKey(year, count))}`;
const pts = (v: number) => `${v.toFixed(1)} pts`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function Footnote({ children }: { children: ReactNode }) {
  return <div className="mt-1.5 text-xs text-[var(--text-muted)]">{children}</div>;
}

/** A thin bar: the rate filled in muted ink, the target marked in accent. */
function TargetTrack({ rate, target }: { rate: number; target: number }) {
  const max = Math.max(TRACK_MAX, target);
  return (
    <div
      className="relative mt-3.5 h-1.5 rounded-full bg-[var(--bg-elevated)]"
      data-testid="target-track"
    >
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-[var(--text-muted)]"
        style={{ width: `${clamp(rate / max, 0, 1) * 100}%` }}
      />
      <div
        className="absolute -inset-y-1 w-0.5 rounded-sm bg-[var(--accent)]"
        style={{ left: `${(target / max) * 100}%` }}
      />
    </div>
  );
}

function Strip({ data, year, today }: { data: CashFlowResponse; year: number; today: string }) {
  const finished = finishedMonths(year, today);
  const period = finished === 12 ? 'Full year' : 'YTD';
  const lastYearLabel = `Savings rate · ${year - 1}`;

  if (finished === 0) {
    return (
      <MetricStrip>
        <MetricCell
          footnote={<Footnote>Year starts after January</Footnote>}
          label={`Savings rate · ${period}`}
          value="—"
        />
        <MetricCell label={`Saved · ${period}`} value="—" />
        <MetricCell label={lastYearLabel} value="—" />
        <MetricCell label="Rolling 12 months" value="—" />
      </MetricStrip>
    );
  }

  const target = data.targetPct === null ? null : data.targetPct / 100;
  const now = yearTotals(data.months, year, finished);
  const span = monthSpan(year, finished);

  const hasLastYear = data.minYear !== null && year - 1 >= data.minYear;
  const prev = yearTotals(data.months, year - 1, finished);

  // rolling12 doesn't know today: the card reads it at the last finished month.
  const lastMonth = monthKey(year, finished);
  const roll = rolling12(data.months, lastMonth);
  const rollPrev = rolling12(data.months, addMonths(lastMonth, -12));

  const rateGap = target !== null && now.rate !== null ? now.rate - target : null;
  const savedGap = target !== null && now.income > 0 ? now.saved - now.income * target : null;

  return (
    <MetricStrip>
      <MetricCell
        change={
          rateGap !== null &&
          target !== null &&
          now.rate !== null && (
            <>
              <ChangeIndicator
                format={(v) => pts(v * 100)}
                suffix={rateGap >= 0 ? ' above target' : ' below target'}
                value={rateGap}
              />
              <TargetTrack rate={now.rate} target={target} />
            </>
          )
        }
        footnote={
          <Footnote>
            {span}
            {data.targetPct !== null && ` · target ${data.targetPct}%`}
          </Footnote>
        }
        label={`Savings rate · ${period}`}
        value={fmtRate(now.rate)}
      />
      <MetricCell
        change={
          savedGap !== null && (
            <ChangeIndicator
              format={(v) => fmtMoney(v)}
              suffix={savedGap >= 0 ? ' above target' : ' short of target'}
              value={savedGap}
            />
          )
        }
        footnote={
          <Footnote>
            {fmtMoney(now.income)} in · {fmtMoney(now.spending)} out
          </Footnote>
        }
        label={`Saved · ${period}`}
        value={fmtMoney(now.saved)}
      />
      <MetricCell
        change={
          hasLastYear &&
          now.rate !== null &&
          prev.rate !== null && (
            <ChangeIndicator
              format={(v) => pts(v * 100)}
              suffix=" this year"
              value={now.rate - prev.rate}
            />
          )
        }
        footnote={
          <Footnote>
            {hasLastYear ? `Same months, ${span} ${year - 1}` : `No ${year - 1} data`}
          </Footnote>
        }
        label={lastYearLabel}
        value={hasLastYear ? fmtRate(prev.rate) : '—'}
      />
      <MetricCell
        change={
          roll !== null &&
          rollPrev !== null && (
            <ChangeIndicator
              format={(v) => pts(v * 100)}
              suffix=" vs a year earlier"
              value={roll - rollPrev}
            />
          )
        }
        footnote={
          <Footnote>
            {roll === null
              ? 'Needs 12 months of history'
              : `${monthYear(addMonths(lastMonth, -11))} – ${monthYear(lastMonth)}`}
          </Footnote>
        }
        label="Rolling 12 months"
        value={fmtRate(roll)}
      />
    </MetricStrip>
  );
}

function LoadingPlaceholder() {
  return (
    <>
      <MetricStrip>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="bg-[var(--bg-card)] px-7 pt-6 pb-5" data-testid="strip-loading">
            <div className="mb-3.5 h-3 w-24 rounded bg-[var(--bg-elevated)]" />
            <div className="h-7 w-28 rounded bg-[var(--bg-elevated)]" />
            <div className="mt-2 h-3 w-32 rounded bg-[var(--bg-elevated)]" />
            <div className="mt-1.5 h-3 w-20 rounded bg-[var(--bg-elevated)]" />
          </div>
        ))}
      </MetricStrip>
      <Card style={{ height: CHART_PLACEHOLDER_HEIGHT }} />
    </>
  );
}

function EmptyState({ onBackfill }: { onBackfill: () => void }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
        <div className="text-sm font-semibold text-[var(--text-primary)]">No cash flow yet</div>
        <p className="max-w-md text-sm">
          Import transactions, or enter past months by hand with Backfill historical, to see your
          savings rate.
        </p>
        <Button variant="outline" onClick={onBackfill}>
          Backfill historical
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * Reports → Cash Flow: the year's savings rate against a target and last year. The year is in
 * the URL (`year`), bounded by the first year with data and today's year; "today" is the
 * browser's date.
 */
export function CashFlowTab({
  onBackfill,
  reloadKey,
}: {
  onBackfill: () => void;
  reloadKey: number;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const today = localDay();
  const thisYear = Number(today.slice(0, 4));

  const [data, setData] = useState<CashFlowResponse | null>(null);
  // Until the first response says where the data starts, the report's own range bounds the year.
  const [minYear, setMinYear] = useState<number>(YEAR_RANGE.min);

  const requested = Number(searchParams.get('year'));
  const year = clamp(
    Number.isInteger(requested) && requested ? requested : thisYear,
    minYear,
    thisYear
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/reports/cash-flow?year=${year}`);
        if (!res.ok) throw new Error(`cash flow ${res.status}`);
        const body: CashFlowResponse = await res.json();
        if (cancelled) return;
        setData(body);
        setMinYear(body.minYear ?? thisYear);
      } catch (error) {
        console.error('Failed to load cash flow:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [year, thisYear, reloadKey]);

  const goTo = (y: number) => {
    const params = new URLSearchParams(searchParams);
    params.set('year', String(y));
    router.replace(`/reports?${params}`);
  };

  const saveTarget = async (pct: number | null) => {
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ savingsTargetPct: pct }),
    });
    if (!res.ok) {
      console.error('Failed to save savings target:', res.status);
      return;
    }
    setData((d) => d && { ...d, targetPct: pct });
  };

  if (data && data.minYear === null) return <EmptyState onBackfill={onBackfill} />;

  const loaded = data !== null && data.year === year ? data : null;
  const inProgress = inProgressMonth(year, today);
  const finished = finishedMonths(year, today);
  const openMonth = (month: string) => monthAnalyticsHref(month, today);
  const years = Array.from({ length: thisYear - minYear + 1 }, (_, i) => String(thisYear - i));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PeriodStepper
          label={String(year)}
          nextDisabled={year >= thisYear}
          popover={(close) => (
            <YearList
              value={String(year)}
              years={years}
              onPick={(y) => {
                close();
                goTo(Number(y));
              }}
            />
          )}
          prevDisabled={year <= minYear}
          onNext={() => goTo(year + 1)}
          onPrev={() => goTo(year - 1)}
        />
        <div className="flex items-center gap-2">
          {loaded && <TargetPill value={loaded.targetPct} onSave={saveTarget} />}
          <Button className="px-2.5 py-1 text-[13px]" variant="outline" onClick={onBackfill}>
            Backfill historical
          </Button>
        </div>
      </div>

      {loaded ? (
        <>
          <Strip data={loaded} today={today} year={year} />
          <CashFlowChart
            inProgress={inProgress}
            months={loaded.months}
            targetPct={loaded.targetPct}
            year={year}
            onMonthClick={(m) => router.push(openMonth(m))}
          />
          <Card>
            <CardHeader>
              <div className="text-sm font-semibold">Month by month</div>
              <div className="text-xs text-[var(--text-muted)]">
                Click a month to open it in Analytics
              </div>
            </CardHeader>
            <CardContent>
              <CashFlowTable
                finished={finished}
                hrefFor={openMonth}
                inProgress={inProgress}
                months={loaded.months}
                year={year}
              />
            </CardContent>
          </Card>
        </>
      ) : (
        <LoadingPlaceholder />
      )}
    </div>
  );
}
