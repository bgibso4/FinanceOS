import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DateChips } from '@/components/date-chips';

const setup = (preset: Parameters<typeof DateChips>[0]['preset'] = 'last-3-months') => {
  const onPick = vi.fn();
  const onCustom = vi.fn();
  render(
    <DateChips
      endDate="2026-02-01"
      preset={preset}
      startDate="2026-01-01"
      onCustom={onCustom}
      onPick={onPick}
    />
  );
  return { onPick, onCustom };
};

describe('DateChips', () => {
  it('shows the seven chips in order', () => {
    setup();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'This Month',
      'Last Month',
      'Last 3 Months',
      'Year to Date',
      'Last 12 Months',
      'All Time',
      'Custom Range',
    ]);
  });

  it('picking All Time calls onPick with all-time', () => {
    const { onPick } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }));
    expect(onPick).toHaveBeenCalledWith('all-time');
  });

  it('Custom shows From and To', () => {
    const { onCustom } = setup('custom');
    expect(screen.getByText('From:')).toBeTruthy();
    expect(screen.getByText('To:')).toBeTruthy();
    const [from, to] = Array.from(
      document.querySelectorAll('input[type="date"]')
    ) as HTMLInputElement[];
    expect(from.value).toBe('2026-01-01');
    fireEvent.change(to, { target: { value: '2026-03-01' } });
    expect(onCustom).toHaveBeenCalledWith('2026-01-01', '2026-03-01');
  });

  it('stripClassName styles the chip strip', () => {
    render(
      <DateChips
        endDate=""
        preset="ytd"
        startDate=""
        stripClassName="justify-center"
        onCustom={vi.fn()}
        onPick={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'All Time' }).parentElement).toHaveClass(
      'justify-center'
    );
  });
});
