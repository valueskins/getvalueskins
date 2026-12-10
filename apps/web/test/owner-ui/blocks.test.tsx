import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AllClear } from '@/components/owner/ui/AllClear';
import { Change, changePercent } from '@/components/owner/ui/Change';
import { ChartCard } from '@/components/owner/ui/ChartCard';
import { DataTable, type DataColumn } from '@/components/owner/ui/DataTable';
import { DetailsDrawer } from '@/components/owner/ui/DetailsDrawer';
import { HeadlineCard } from '@/components/owner/ui/HeadlineCard';
import { InfoTip } from '@/components/owner/ui/InfoTip';

describe('Change', () => {
  it('shows an up arrow in the good colour', () => {
    const { container } = render(<Change current={112.5} previous={100} />);
    expect(screen.getByText('Up 12.5%')).toBeInTheDocument();
    expect(container.querySelector('.owner-change-good')).not.toBeNull();
  });

  it('keeps the arrow and the sign, so colour is never the only signal', () => {
    const { container, rerender } = render(<Change current={112.5} previous={100} />);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('↑ +12.5%');
    rerender(<Change current={92} previous={100} />);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('↓ -8%');
    expect(screen.getByText('Down 8%')).toBeInTheDocument();
    expect(container.querySelector('.owner-change-bad')).not.toBeNull();
    expect(container.querySelector('.owner-change')?.hasAttribute('aria-label')).toBe(false);
  });
  it('shows a fall as bad, unless lower is better', () => {
    const { container, rerender } = render(<Change current={50} previous={100} />);
    expect(container.querySelector('.owner-change-bad')).not.toBeNull();
    rerender(<Change current={50} previous={100} lowerIsBetter />);
    expect(container.querySelector('.owner-change-good')).not.toBeNull();
  });
  it('says there is no earlier data without a previous value or with a zero one', () => {
    const { rerender } = render(<Change current={5} previous={null} />);
    expect(screen.getByText('No earlier data')).toBeInTheDocument();
    rerender(<Change current={5} previous={0} />);
    expect(screen.getByText('No earlier data')).toBeInTheDocument();
    expect(changePercent(5, undefined)).toBeNull();
  });
  it('says no change when the numbers match', () => {
    render(<Change current={5} previous={5} />);
    expect(screen.getByText('No change')).toBeInTheDocument();
  });
});

describe('InfoTip', () => {
  it('opens on focus and hover, and closes on Escape', () => {
    render(<InfoTip label="Revenue">What ValueSkins earned.</InfoTip>);
    const button = screen.getByRole('button', { name: 'About Revenue' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent('What ValueSkins earned.');
    expect(button).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(button.parentElement!);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.mouseLeave(button.parentElement!);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('AllClear', () => {
  it('is one line with a tick that screen readers skip', () => {
    render(<AllClear>All clear: nothing to do.</AllClear>);
    expect(screen.getByText('All clear: nothing to do.')).toBeInTheDocument();
    expect(screen.getByText('✓')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('HeadlineCard', () => {
  it('shows the label, the value, the change and no description line', () => {
    render(
      <HeadlineCard
        label="Revenue"
        info="Fees, without GST."
        value="₹2K"
        current={2}
        previous={1}
      />,
    );
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('₹2K')).toBeInTheDocument();
    expect(screen.getByText('Up 100%')).toBeInTheDocument();
    expect(screen.queryByText('Fees, without GST.')).toBeNull();
  });
  it('shows a loading status and an error with Try again', () => {
    const retry = vi.fn();
    const { rerender } = render(<HeadlineCard label="Revenue" info="x" loading />);
    expect(screen.getByRole('status', { name: 'Loading Revenue' })).toBeInTheDocument();
    rerender(<HeadlineCard label="Revenue" info="x" error={new Error('no')} onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});

describe('ChartCard', () => {
  it('shows the number and the history line instead of a chart with fewer than 2 points', () => {
    render(
      <ChartCard title="Revenue" pointCount={1} fallbackValue="₹1.2L">
        <div />
      </ChartCard>,
    );
    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeInTheDocument();
    expect(screen.getByText('₹1.2L')).toBeInTheDocument();
    expect(screen.getByText('More history appears as deals come in.')).toBeInTheDocument();
  });
  it('does not show the history line when there are enough points', () => {
    render(
      <ChartCard title="Revenue" pointCount={2}>
        <div />
      </ChartCard>,
    );
    expect(screen.queryByText('More history appears as deals come in.')).toBeNull();
  });
});

interface Row {
  id: string;
  name: string;
  amount: number;
}
const COLUMNS: DataColumn<Row>[] = [
  { key: 'name', header: 'Name', render: (r) => r.name, sortValue: (r) => r.name },
  {
    key: 'amount',
    header: 'Amount',
    render: (r) => r.amount,
    sortValue: (r) => r.amount,
    numeric: true,
  },
];
const ROWS: Row[] = Array.from({ length: 30 }, (_, i) => ({
  id: String(i),
  name: `Row ${String(i).padStart(2, '0')}`,
  amount: i,
}));

describe('DataTable', () => {
  it('shows 25 rows a page and pages with Next and Previous', () => {
    render(
      <DataTable
        caption="Rows"
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        emptyText="None"
      />,
    );
    expect(screen.getAllByRole('row')).toHaveLength(26);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getAllByRole('row')).toHaveLength(6);
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });
  it('sorts by a header, and again to reverse', () => {
    render(
      <DataTable
        caption="Rows"
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        emptyText="None"
      />,
    );
    const first = () => within(screen.getAllByRole('row')[1]!).getAllByRole('cell')[0]!.textContent;
    fireEvent.click(screen.getByRole('button', { name: /Amount/ }));
    expect(first()).toBe('Row 00');
    fireEvent.click(screen.getByRole('button', { name: /Amount/ }));
    expect(first()).toBe('Row 29');
    expect(screen.getByRole('columnheader', { name: /Amount/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });
  it('leaves the order to the server when it is told the sort, and asks for a column', () => {
    const onSort = vi.fn();
    render(
      <DataTable
        caption="Rows"
        columns={COLUMNS}
        rows={ROWS.slice(0, 3)}
        rowKey={(r) => r.id}
        emptyText="None"
        sort={{ key: 'amount', direction: 'desc' }}
        onSort={onSort}
      />,
    );
    const first = () => within(screen.getAllByRole('row')[1]!).getAllByRole('cell')[0]!.textContent;
    // The rows stay in the order they came, and the header shows the server's order.
    expect(first()).toBe('Row 00');
    expect(screen.getByRole('columnheader', { name: /Amount/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    fireEvent.click(screen.getByRole('button', { name: /Amount/ }));
    expect(onSort).toHaveBeenCalledWith('amount');
    expect(first()).toBe('Row 00');
  });
  it('right-aligns numbers', () => {
    render(
      <DataTable
        caption="Rows"
        columns={COLUMNS}
        rows={ROWS.slice(0, 2)}
        rowKey={(r) => r.id}
        emptyText="None"
      />,
    );
    expect(screen.getByRole('columnheader', { name: /Amount/ })).toHaveClass('owner-num');
  });
  it('opens a row by click, Enter and Space, but not from a control inside it', () => {
    const open = vi.fn();
    render(
      <DataTable
        caption="Rows"
        columns={COLUMNS}
        rows={ROWS.slice(0, 2)}
        rowKey={(r) => r.id}
        emptyText="None"
        onRowClick={open}
        rowLabel={(r) => `Open ${r.name}`}
      />,
    );
    const row = screen.getByRole('row', { name: 'Open Row 00' });
    fireEvent.click(row);
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(open).toHaveBeenCalledTimes(3);
    fireEvent.keyDown(within(row).getAllByRole('cell')[0]!, { key: 'Enter' });
    expect(open).toHaveBeenCalledTimes(3);
  });
  it('shows the empty text', () => {
    render(
      <DataTable
        caption="Rows"
        columns={COLUMNS}
        rows={[]}
        rowKey={(r) => r.id}
        emptyText="No rows yet"
      />,
    );
    expect(screen.getByText('No rows yet')).toBeInTheDocument();
  });
});

function DrawerHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open row</button>
      {open ? (
        <DetailsDrawer title="Deal" onClose={() => setOpen(false)}>
          <a href="#one">One</a>
          <a href="#two">Two</a>
        </DetailsDrawer>
      ) : null}
    </>
  );
}

describe('DetailsDrawer', () => {
  it('takes focus, keeps it inside, closes on Escape and gives focus back', () => {
    render(<DrawerHarness />);
    const opener = screen.getByRole('button', { name: 'Open row' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Deal' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveFocus();
    const close = screen.getByRole('button', { name: 'Close' });
    const two = screen.getByRole('link', { name: 'Two' });
    two.focus();
    fireEvent.keyDown(two, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(two).toHaveFocus();
    fireEvent.keyDown(two, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });
  it('closes with the close button', () => {
    render(<DrawerHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Recharts in the blocks', () => {
  it('draws a sparkline and a real chart without error', async () => {
    const { BarChart, Bar } = await import('recharts');
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const { container } = render(
      <>
        <HeadlineCard label="Revenue" info="x" value="₹3K" series={[1, 2, 3]} />
        <ChartCard title="Revenue by month" pointCount={2}>
          <BarChart
            data={[
              { m: 'Oct', v: 1 },
              { m: 'Nov', v: 2 },
            ]}
          >
            <Bar dataKey="v" />
          </BarChart>
        </ChartCard>
      </>,
    );
    expect(container.querySelectorAll('.recharts-responsive-container').length).toBe(2);
  });
});
