import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChangeIndicator, MetricCell, MetricStrip } from '@/components/ui/metric-strip';

const pct = (v: number) => `${v.toFixed(1)}%`;

describe('ChangeIndicator', () => {
  it('upIsGreen', () => {
    render(<ChangeIndicator format={pct} value={5} />);
    const el = screen.getByText('↑ 5.0%');
    expect(el.className).toContain('text-[var(--green)]');
  });

  it('invertedDownIsGreen', () => {
    render(<ChangeIndicator inverted format={pct} value={-5} />);
    const el = screen.getByText('↓ 5.0%');
    expect(el.className).toContain('text-[var(--green)]');
  });

  it('invertedUpIsRed', () => {
    render(<ChangeIndicator inverted format={pct} value={5} />);
    expect(screen.getByText('↑ 5.0%').className).toContain('text-[var(--red)]');
  });

  it('belowNeutralSaysNoChange', () => {
    render(<ChangeIndicator format={pct} neutralBelow={1} value={0.4} />);
    expect(screen.getByText('No change')).toBeTruthy();
  });

  it('formatsAbsoluteWithSuffix', () => {
    render(
      <ChangeIndicator format={(v) => `${v.toFixed(1)} pts`} suffix=" below target" value={-41.8} />
    );
    expect(screen.getByText('↓ 41.8 pts below target')).toBeTruthy();
  });
});

describe('MetricCell', () => {
  it('cellRendersLabelValueFootnoteAndChildren', () => {
    render(
      <MetricStrip>
        <MetricCell
          change={<span>chg</span>}
          footnote={<span>foot</span>}
          label="Income"
          value="$1,000"
        >
          <span>spark</span>
        </MetricCell>
      </MetricStrip>
    );
    for (const t of ['Income', '$1,000', 'chg', 'foot', 'spark']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
  });
});
