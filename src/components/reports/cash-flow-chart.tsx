'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CHART_GRID_STROKE } from '@/lib/chart-style';
import { MINUS } from '@/lib/currency';
import { fmtCalendarDay } from '@/lib/dates';
import { monthsOfYear, rolling12, savingsRate, type CashFlowMonth } from '@/lib/cash-flow';
import {
  COLUMNS,
  FLOOR,
  barRect,
  columnAt,
  columnCenter,
  linePath,
  rateScale,
  tipLeft,
  type Frame,
  type Scale,
} from './cash-flow-geometry';
import { CrosshairCard, TIP_WIDTH, type ChartColumn } from './cash-flow-crosshair';
import { fmtRate, rateTone } from './cash-flow-format';

const HEIGHT = 250;
const MARGIN = { left: 44, right: 10, top: 14, bottom: 26 };
/** Width used until the plot is measured (and in tests, where nothing has layout). */
const FALLBACK_WIDTH = 1000;
/** Below this width month labels shorten to one letter. */
const NARROW = 600;
const GRIDLINES = [-1, -0.5, 0, 0.5];
const TIP_GAP = 14;
const MARK_KEY = 'financeos-cash-flow-last-year-mark';

type Mark = 'pair' | 'dot';
const MARK_OPTIONS: { value: Mark; label: string }[] = [
  { value: 'pair', label: 'Last year: paired bar' },
  { value: 'dot', label: 'Last year: dot' },
];

const THIS_YEAR_SWATCH: CSSProperties = { background: 'var(--green)' };
const LAST_YEAR_SWATCH: Record<Mark, CSSProperties> = {
  pair: { background: 'var(--text-muted)', opacity: 0.45 },
  dot: { background: 'var(--text-secondary)', borderRadius: '50%' },
};

const hasData = (m: CashFlowMonth | undefined): m is CashFlowMonth => !!m && m.source !== 'none';

function chartColumns(
  year: number,
  months: CashFlowMonth[],
  inProgress: string | null
): ChartColumn[] {
  const lastYear = monthsOfYear(months, year - 1);
  return monthsOfYear(months, year).map((m, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    const ly = lastYear[i];
    // rolling12 doesn't know today: the in-progress month and later get no rolling value.
    const settled = inProgress === null || month < inProgress;
    return {
      month,
      rate: hasData(m) ? savingsRate(m.income, m.spending) : null,
      lastRate: hasData(ly) ? savingsRate(ly.income, ly.spending) : null,
      rolling: settled ? rolling12(months, month) : null,
      saved: hasData(m) ? m.income - m.spending : null,
      inProgress: month === inProgress,
      clickable: m?.source === 'transactions',
    };
  });
}

function readMark(): Mark {
  try {
    return localStorage.getItem(MARK_KEY) === 'dot' ? 'dot' : 'pair';
  } catch {
    return 'pair';
  }
}

/** The same month a year earlier: '2026-06' → '2025-06'. */
const yearBefore = (month: string) => `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;

const monthLabel = (month: string, narrow: boolean) =>
  fmtCalendarDay(`${month}-01`, { month: narrow ? 'narrow' : 'short' });

const gridLabel = (g: number) => `${g < 0 ? MINUS : ''}${Math.abs(Math.round(g * 100))}%`;

function Swatch({ style }: { style: CSSProperties }) {
  return <i className="inline-block h-2.5 w-2.5 rounded-[2px]" style={style} />;
}

/**
 * Savings rate by month for `year`: this year's bars, last year as paired bars or dots, the
 * target line, the rolling 12-month line, and a crosshair card. Clicking a month with
 * transactions calls `onMonthClick`; on touch the first tap shows the crosshair, the second opens.
 */
export function CashFlowChart({
  year,
  months,
  inProgress,
  targetPct,
  onMonthClick,
}: {
  year: number;
  months: CashFlowMonth[];
  inProgress: string | null;
  targetPct: number | null;
  onMonthClick: (month: string) => void;
}) {
  const plotRef = useRef<HTMLDivElement>(null);
  const touch = useRef(false);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  const [mark, setMark] = useState<Mark>(readMark);
  const [cross, setCross] = useState<{ col: number; visible: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth || FALLBACK_WIDTH);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hide = () => setCross((c) => c && { ...c, visible: false });

  // A tap anywhere off the plot dismisses the crosshair (touch has no pointer to leave).
  const crossVisible = !!cross?.visible;
  useEffect(() => {
    if (!crossVisible) return;
    const dismiss = (e: Event) => {
      if (!plotRef.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [crossVisible]);

  const columns = chartColumns(year, months, inProgress);
  const hasLastYear = columns.some((c) => c.lastRate !== null);
  // With no last year there is nothing to pair with: bars draw single and centred.
  const drawn: Mark = hasLastYear ? mark : 'dot';
  const target = targetPct === null ? null : targetPct / 100;
  const frame: Frame = { width, height: HEIGHT, ...MARGIN };
  const scale = rateScale(
    [...columns.flatMap((c) => [c.rate, c.lastRate, c.rolling]), target],
    frame
  );
  const narrow = width < NARROW;
  const shown = cross ? columns[cross.col] : null;
  const crossX = cross ? columnCenter(cross.col, frame) : 0;
  const colWidth = (width - MARGIN.left - MARGIN.right) / COLUMNS;

  const chooseMark = (next: Mark) => {
    setMark(next);
    try {
      localStorage.setItem(MARK_KEY, next);
    } catch {
      // Not remembered; the switch still works for this visit.
    }
  };
  const columnFor = (e: { clientX: number; currentTarget: HTMLElement }) =>
    columnAt(e.clientX - e.currentTarget.getBoundingClientRect().left, frame);
  const track = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const col = columnFor(e);
    setCross(col === null ? (c) => c && { ...c, visible: false } : { col, visible: true });
  };
  // Touch devices send pointerleave right after a tap; only a mouse leaving hides the crosshair.
  const leave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') hide();
  };
  const click = (e: MouseEvent<HTMLDivElement>) => {
    const col = columnFor(e);
    if (col === null) return hide();
    if (touch.current && !(cross?.visible && cross.col === col)) {
      setCross({ col, visible: true });
      return;
    }
    if (columns[col].clickable) onMonthClick(columns[col].month);
  };

  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div className="text-sm font-semibold">Savings rate by month</div>
        <div className="flex flex-wrap items-center gap-4">
          <div
            className="flex flex-wrap gap-4 text-xs text-[var(--text-muted)]"
            data-testid="cash-flow-legend"
          >
            <span className="inline-flex items-center gap-1.5">
              <Swatch style={THIS_YEAR_SWATCH} />
              {year}
            </span>
            {hasLastYear && (
              <span className="inline-flex items-center gap-1.5">
                <Swatch style={LAST_YEAR_SWATCH[mark]} />
                {year - 1}
              </span>
            )}
            {columns.some((c) => c.rolling !== null) && (
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-0 w-3.5 border-t-[1.5px] border-[var(--text-secondary)]" />
                Rolling 12 mo
              </span>
            )}
            {target !== null && (
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-0 w-3.5 border-t-[1.5px] border-dashed border-[var(--accent)]" />
                Target
              </span>
            )}
          </div>
          {hasLastYear && (
            <SegmentedControl
              label="Last year mark"
              options={MARK_OPTIONS}
              value={mark}
              onChange={chooseMark}
            />
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div
          ref={plotRef}
          className="relative touch-pan-y"
          data-testid="cash-flow-plot"
          style={{ cursor: cross?.visible && shown?.clickable ? 'pointer' : undefined }}
          onClick={click}
          onPointerDown={(e) => (touch.current = e.pointerType === 'touch')}
          onPointerLeave={leave}
          onPointerMove={track}
        >
          <svg
            aria-label="Savings rate by month"
            className="block"
            height={HEIGHT}
            preserveAspectRatio="none"
            role="img"
            viewBox={`0 0 ${width} ${HEIGHT}`}
            width="100%"
          >
            {cross?.visible && (
              <rect
                fill="var(--text-primary)"
                height={HEIGHT - MARGIN.top - MARGIN.bottom}
                opacity={0.035}
                width={colWidth}
                x={crossX - colWidth / 2}
                y={MARGIN.top}
              />
            )}
            {GRIDLINES.map((g) => (
              <g key={g}>
                <line
                  stroke={g === 0 ? 'var(--border-hover)' : CHART_GRID_STROKE}
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={scale.y(g)}
                  y2={scale.y(g)}
                />
                <text
                  fill="var(--text-muted)"
                  fontSize={11}
                  textAnchor="end"
                  x={MARGIN.left - 8}
                  y={scale.y(g) + 4}
                >
                  {gridLabel(g)}
                </text>
              </g>
            ))}
            {columns.map((c, i) => (
              <ColumnMarks
                key={c.month}
                column={c}
                frame={frame}
                i={i}
                mark={drawn}
                scale={scale}
              />
            ))}
            {columns.map((c, i) => (
              <text
                key={c.month}
                fill="var(--text-muted)"
                fontSize={11}
                textAnchor="middle"
                x={columnCenter(i, frame)}
                y={HEIGHT - 4}
              >
                {monthLabel(c.month, narrow)}
              </text>
            ))}
            {target !== null && (
              <>
                <line
                  stroke="var(--accent)"
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={scale.y(target)}
                  y2={scale.y(target)}
                />
                <text
                  fill="var(--accent)"
                  fontSize={11}
                  x={MARGIN.left + 6}
                  y={scale.y(target) - 6}
                >
                  {targetPct}% target
                </text>
              </>
            )}
            <path
              d={linePath(
                columns.map((c) => c.rolling),
                frame,
                scale
              )}
              fill="none"
              opacity={0.9}
              stroke="var(--text-secondary)"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
            />
            {drawn === 'dot' &&
              columns.map(
                (c, i) =>
                  c.lastRate !== null && (
                    <circle
                      key={c.month}
                      cx={columnCenter(i, frame)}
                      cy={scale.y(c.lastRate)}
                      data-testid={`last-year-dot-${yearBefore(c.month)}`}
                      fill="var(--text-secondary)"
                      r={5}
                      stroke="var(--bg-card)"
                      strokeWidth={2}
                    />
                  )
              )}
            {cross?.visible && (
              <line
                opacity={0.5}
                stroke="var(--text-secondary)"
                x1={crossX}
                x2={crossX}
                y1={MARGIN.top}
                y2={HEIGHT - MARGIN.bottom}
              />
            )}
          </svg>
          {shown && (
            <CrosshairCard
              column={shown}
              lastYearSwatch={hasLastYear ? LAST_YEAR_SWATCH[mark] : undefined}
              left={tipLeft(crossX, TIP_WIDTH, frame, TIP_GAP)}
              thisYearSwatch={THIS_YEAR_SWATCH}
              visible={!!cross?.visible}
              year={year}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** A month's bars (and last year's paired bar), with the real value under a clamped bar. */
function ColumnMarks({
  column: c,
  i,
  mark,
  frame,
  scale,
}: {
  column: ChartColumn;
  i: number;
  mark: Mark;
  frame: Frame;
  scale: Scale;
}) {
  const bar =
    c.rate === null
      ? null
      : barRect(c.rate, i, mark === 'pair' ? 'thisYear' : 'single', frame, scale);
  const lastBar =
    mark === 'pair' && c.lastRate !== null
      ? barRect(c.lastRate, i, 'lastYear', frame, scale)
      : null;
  return (
    <>
      {lastBar && (
        <rect
          {...lastBar}
          data-testid={`last-year-bar-${yearBefore(c.month)}`}
          fill="var(--text-muted)"
          opacity={0.4}
          rx={3}
        />
      )}
      {bar && c.rate !== null && (
        <>
          <rect
            {...bar}
            data-testid={`bar-${c.month}`}
            fill={rateTone(c.rate)}
            opacity={c.inProgress ? 0.35 : mark === 'pair' ? 0.85 : 0.8}
            rx={3}
          />
          {c.rate < FLOOR && (
            <text
              fill="var(--red)"
              fontSize={10}
              textAnchor="middle"
              x={bar.x + bar.width / 2}
              y={scale.y(FLOOR) + 11}
            >
              {fmtRate(c.rate)}
            </text>
          )}
        </>
      )}
    </>
  );
}
