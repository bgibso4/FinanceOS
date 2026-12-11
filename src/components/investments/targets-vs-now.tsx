'use client';

import { useId, useMemo, useState, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import type { TargetSetup } from '@/lib/investments/targets/allocation';
import {
  planFrom,
  type InvestPlan,
  type PlanInputs,
  type PlanRow,
} from '@/lib/investments/targets/plan';
import { fmtDay, fmtMoney, moneySymbol, signedTone } from './format';
import {
  DRIFT_BAND_PTS,
  DRIFT_SCALE_PTS,
  driftPts,
  driftText,
  leftOutText,
  parseAmount,
  rateNote,
  scaleNotes,
} from './plan-view';
import { CardShell, Dot, HINT_TEXT, MONO, TH, fraction } from './targets-kit';

type Ready = Extract<InvestPlan, { ready: true }>;
type Money = (v: number) => string;

const MUTED = 'text-[var(--text-muted)]';
const CELL = 'whitespace-nowrap border-t border-[var(--border)] px-2 py-[9px]';
const TD = `${CELL} text-right`;
const NOT_READY: Record<Extract<InvestPlan, { ready: false }>['reason'], string> = {
  no_class_targets: 'Set class targets and country weights to see how you compare.',
  no_country_weights: 'Set class targets and country weights to see how you compare.',
  bad_tilt: 'Fix the region tilts below to see how you compare.',
};

/**
 * Settings → Targets: the targets as drafted against what the counted accounts hold now, with the
 * trades that close the gap for new money (or a full rebalance). Recomputed in the browser on
 * every draft edit; nothing here is saved.
 */
export function TargetsVsNowCard({
  colorOf,
  inputs,
  setup,
}: {
  colorOf: (key: string) => string;
  inputs: PlanInputs;
  setup: TargetSetup;
}) {
  const [text, setText] = useState('');
  const [sells, setSells] = useState(false);
  const amount = parseAmount(text) ?? 0;
  const plan = useMemo(
    () => planFrom(inputs, setup, amount, sells),
    [inputs, setup, amount, sells]
  );
  const money: Money = (v) => fmtMoney(v, { currency: inputs.baseCurrency });

  return (
    <CardShell
      pill={plan.ready && <span className={HINT_TEXT}>{hint(plan, money)}</span>}
      title="Your targets vs. now"
    >
      {plan.ready ? (
        <ReadyBody
          colorOf={colorOf}
          money={money}
          plan={plan}
          sells={sells}
          text={text}
          onSells={setSells}
          onText={setText}
        />
      ) : (
        <p className={`mt-2 text-[13px] ${MUTED}`}>{NOT_READY[plan.reason]}</p>
      )}
    </CardShell>
  );
}

function hint(plan: Ready, money: Money): string {
  const n = plan.accountsCounted;
  const counted = `${money(plan.countedTotal)} in ${n} counted ${n === 1 ? 'account' : 'accounts'}`;
  return plan.pricesAsOf ? `${counted} · prices as of ${fmtDay(plan.pricesAsOf)}` : counted;
}

function ReadyBody({
  colorOf,
  money,
  plan,
  sells,
  text,
  onSells,
  onText,
}: {
  colorOf: (key: string) => string;
  money: Money;
  plan: Ready;
  sells: boolean;
  text: string;
  onSells: (on: boolean) => void;
  onText: (text: string) => void;
}) {
  const rows = plan.rows.filter((r) => r.targetPct > 0 || r.current > 0);
  const bought = plan.rows.reduce((s, r) => s + Math.max(r.trade, 0), 0);
  const sold = plan.rows.reduce((s, r) => s + Math.max(-r.trade, 0), 0);
  return (
    <>
      <div className="mt-3.5 grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
        <Bar colorOf={colorOf} label="Target" rows={rows} value={(r) => r.targetPct} />
        <Bar colorOf={colorOf} label="Now" rows={rows} value={(r) => r.currentPct} />
        <Bar colorOf={colorOf} label="After" rows={rows} value={(r) => r.afterPct} />
      </div>
      <Controls
        currency={plan.baseCurrency}
        sells={sells}
        text={text}
        onSells={onSells}
        onText={onText}
      />
      <div className="overflow-x-auto">
        <table className="mt-4 w-full border-collapse text-[13px]">
          <thead>
            <tr>
              <th className={`${TH} px-2 text-left`}>
                <span className="sr-only">Name</span>
              </th>
              <th className={`${TH} px-2 text-right`}>Target</th>
              <th className={`${TH} px-2 text-right`}>Now</th>
              <th className={`${TH} px-2 text-center`}>Off by</th>
              <th className={`${TH} px-2 text-right`}>pts</th>
              <th className={`${TH} px-2 text-right`}>Trade</th>
              <th className={`${TH} px-2 text-right`}>After</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <DriftRow key={row.key} color={colorOf(row.key)} money={money} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <Footer bought={bought} money={money} plan={plan} sold={sold} />
    </>
  );
}

function Bar({
  colorOf,
  label,
  rows,
  value,
}: {
  colorOf: (key: string) => string;
  label: string;
  rows: PlanRow[];
  value: (row: PlanRow) => number;
}) {
  return (
    <>
      <span aria-hidden className={`text-[11px] uppercase tracking-wide ${MUTED}`}>
        {label}
      </span>
      <div
        aria-label={`${label} allocation`}
        className="flex h-3 gap-0.5 overflow-hidden rounded-[5px] bg-[var(--border)]"
        role="img"
      >
        {rows
          .filter((r) => value(r) > 0.0005)
          .map((r) => (
            <i
              key={r.key}
              className="block h-full"
              style={{ flexGrow: value(r), flexBasis: 0, background: colorOf(r.key) }}
            />
          ))}
      </div>
    </>
  );
}

function Controls({
  currency,
  sells,
  text,
  onSells,
  onText,
}: {
  currency: string;
  sells: boolean;
  text: string;
  onSells: (on: boolean) => void;
  onText: (text: string) => void;
}) {
  const id = useId();
  const mode = (on: boolean, label: string) => (
    <button
      aria-pressed={sells === on}
      className={cn(
        'rounded-md px-[11px] py-1 text-xs font-medium',
        sells === on
          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
          : `${MUTED} hover:text-[var(--text-secondary)]`
      )}
      type="button"
      onClick={() => onSells(on)}
    >
      {label}
    </button>
  );
  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-3.5 rounded-[10px] bg-[var(--bg-elevated)] px-3.5 py-3">
      <label className="text-[12.5px] text-[var(--text-secondary)]" htmlFor={id}>
        New money
      </label>
      <span className="relative">
        <span
          aria-hidden
          className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] ${MUTED}`}
        >
          {moneySymbol(currency)}
        </span>
        <Input
          autoComplete="off"
          className={cn(MONO, 'h-[34px] w-[130px] pl-6 text-right shadow-none')}
          id={id}
          inputMode="decimal"
          placeholder="0"
          value={text}
          onChange={(e) => onText(e.target.value)}
        />
      </span>
      <div className="inline-flex gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-0.5">
        {mode(false, 'Buys only')}
        {mode(true, 'Rebalance fully')}
      </div>
    </div>
  );
}

function DriftRow({ color, money, row }: { color: string; money: Money; row: PlanRow }) {
  const pts = driftPts(row);
  const off = Math.abs(pts) > DRIFT_BAND_PTS;
  return (
    <tr aria-label={row.name}>
      <td className={`${CELL} text-left`}>
        <span className="flex items-center gap-2 whitespace-nowrap text-[var(--text-primary)]">
          <Dot color={color} />
          {row.name}
        </span>
        {row.className && (
          <span className={`ml-4 block text-[11.5px] ${MUTED}`}>{row.className}</span>
        )}
      </td>
      <td className={`${TD} ${MONO} text-[var(--text-secondary)]`}>{fraction(row.targetPct)}</td>
      <td className={`${TD} ${MONO} text-[var(--text-primary)]`}>{fraction(row.currentPct)}</td>
      <td className={`${CELL} text-center`}>
        <DriftBar off={off} pts={pts} />
      </td>
      <td className={cn(TD, MONO, off ? 'font-medium text-[var(--accent)]' : MUTED)}>
        {driftText(pts)}
      </td>
      <td className={TD}>
        <Trade money={money} row={row} />
      </td>
      <td className={`${TD} ${MONO} text-[var(--text-secondary)]`}>{fraction(row.afterPct)}</td>
    </tr>
  );
}

/** A bar out from the centre: right when over target, left when under; the band is shaded. */
function DriftBar({ off, pts }: { off: boolean; pts: number }) {
  const half = (p: number) => (Math.min(Math.abs(p), DRIFT_SCALE_PTS) / DRIFT_SCALE_PTS) * 50;
  const band = half(DRIFT_BAND_PTS);
  const width = `max(${half(pts)}%, 1px)`;
  return (
    <span aria-hidden className="relative inline-block h-2.5 w-40 align-middle">
      <span
        className="absolute inset-y-0 rounded-sm bg-[var(--track-bg)]"
        style={{ left: `${50 - band}%`, width: `${2 * band}%` }}
      />
      <span className="absolute -inset-y-[3px] left-1/2 w-px bg-[var(--border-hover)]" />
      <span
        className={cn(
          'absolute top-0.5 h-1.5 rounded-sm',
          off ? 'bg-[var(--accent)]' : 'bg-[var(--text-muted)] opacity-75'
        )}
        style={pts < 0 ? { right: '50%', width } : { left: '50%', width }}
      />
    </span>
  );
}

const shares = (n: number) => (n < 1 ? n.toFixed(3) : n.toFixed(1));

function Trade({ money, row }: { money: Money; row: PlanRow }) {
  if (Math.round(Math.abs(row.trade)) === 0) return <span className={MUTED}>—</span>;
  const buying = row.trade > 0;
  const sub = `block text-[11px] ${MUTED}`;
  let note: ReactNode = null;
  if (buying) {
    if (!row.fund) note = 'Pick a fund to buy';
    else if (row.shares == null) note = 'No price yet';
    else {
      note = (
        <>
          <span className="font-mono">{`${shares(row.shares)} ${row.fund.ticker}`}</span>
          {row.fund.stale && row.fund.priceDate && (
            <span className="ml-1.5 text-[var(--accent)]">{`price from ${fmtDay(row.fund.priceDate)}`}</span>
          )}
        </>
      );
    }
  } else if (row.sellAcross.length > 1) {
    note = `across ${row.sellAcross.join(', ')}`;
  } else if (row.sellAcross.length === 1) {
    const fund = row.sellAcross[0];
    note = (
      <span className="font-mono">
        {row.shares != null ? `${shares(row.shares)} ${fund}` : fund}
      </span>
    );
  }
  return (
    <>
      <span className={cn('font-medium', signedTone(row.trade))}>
        {`${buying ? 'Buy' : 'Sell'} ${money(Math.abs(row.trade))}`}
      </span>
      {note && <span className={sub}>{note}</span>}
    </>
  );
}

function Footer({
  bought,
  money,
  plan,
  sold,
}: {
  bought: number;
  money: Money;
  plan: Ready;
  sold: number;
}) {
  const leftOut = [...plan.leftOut].sort((a, b) => b.value - a.value);
  return (
    <div className={`mt-3 space-y-2 text-[11.5px] ${MUTED}`}>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <span>{`Buys ${money(bought)} · Sells ${money(sold)} · New money ${money(plan.amount)}`}</span>
        {scaleNotes(plan.totals).map((n) => (
          <span key={n}>{n}</span>
        ))}
        {plan.rates.map((r) => (
          <span key={r.currency}>{rateNote(r)}</span>
        ))}
      </div>
      {leftOut.length > 0 && (
        <div>
          <div className="text-[var(--text-secondary)]">Left out</div>
          <ul aria-label="Left out" className="mt-0.5 max-w-[560px]">
            {leftOut.map((i) => (
              <li
                key={`${i.accountId}-${i.securityId}-${i.reason}`}
                className="flex items-baseline justify-between gap-3"
              >
                <span className="flex min-w-0 flex-wrap gap-x-2">
                  <span className="text-[var(--text-secondary)]">{i.label}</span>
                  <span>{leftOutText(i.reason)}</span>
                </span>
                <span className={MONO}>{money(i.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
