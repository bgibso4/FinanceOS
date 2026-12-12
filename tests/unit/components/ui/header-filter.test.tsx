import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HeaderFilter } from '@/components/ui/header-filter';

const OPTIONS = [
  { value: 'a', label: 'Groceries', count: 12 },
  { value: 'b', label: 'Rent', count: 3 },
];

describe('HeaderFilter', () => {
  it("takes its header's casing rather than forcing uppercase", () => {
    render(
      <HeaderFilter label="Category" options={OPTIONS} selected={new Set()} onChange={vi.fn()} />
    );
    const button = screen.getByRole('button', { name: 'Filter Category' });
    expect(button).not.toHaveClass('uppercase');
    // Preflight resets a button's text-transform, so it must inherit explicitly.
    expect(button).toHaveClass('[text-transform:inherit]');
  });

  it('lists options with counts and ticks them', async () => {
    const onChange = vi.fn();
    render(
      <HeaderFilter label="Category" options={OPTIONS} selected={new Set()} onChange={onChange} />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Filter Category' }));
    expect(screen.getByText('Groceries')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /Rent/ }));
    expect(onChange).toHaveBeenCalledWith(new Set(['b']));
  });

  it('shows custom menu content in place of options', async () => {
    render(
      <HeaderFilter
        searchable
        label="Category"
        menu={<div>Custom picker</div>}
        options={OPTIONS}
        selected={new Set(['a'])}
        onChange={vi.fn()}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /Filter Category/ }));
    expect(screen.getByText('Custom picker')).toBeInTheDocument();
    expect(screen.queryByText('Groceries')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Find a/)).not.toBeInTheDocument();
    expect(screen.getByText('1 selected')).toBeInTheDocument();
  });

  it('Clear empties the selection', async () => {
    const onChange = vi.fn();
    render(
      <HeaderFilter
        label="Category"
        menu={<div>x</div>}
        selected={new Set(['a'])}
        onChange={onChange}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /Filter Category/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenCalledWith(new Set());
  });
  it('count overrides the badge and footer when picks are not one value each', async () => {
    render(
      <HeaderFilter
        count={1}
        label="Category"
        menu={<div>x</div>}
        selected={new Set(['g', 'c1', 'c2'])}
        onChange={vi.fn()}
      />
    );
    const header = screen.getByRole('button', { name: /Filter Category/ });
    expect(header).toHaveTextContent(/^Category1$/);
    await userEvent.click(header);
    expect(screen.getByText('1 selected')).toBeInTheDocument();
  });
});
