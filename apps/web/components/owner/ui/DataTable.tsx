'use client';

import { useMemo, useState, type ReactNode } from 'react';

export const OWNER_TABLE_PAGE_SIZE = 25;

export interface DataColumn<Row> {
  key: string;
  header: string;
  /** The cell: the main text, and at most one line of small grey text under it. */
  render: (row: Row) => ReactNode;
  /** What the column sorts by. Without it the column does not sort. */
  sortValue?: (row: Row) => number | string;
  /** Numbers are right-aligned with tabular figures. */
  numeric?: boolean;
}

/**
 * The owner table (docs/DESIGN.md section 5.13): at most 7 columns, sortable headers, 25 rows a
 * page, and a row that opens its details. Rows are focusable and answer Enter and Space.
 */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  onRowClick,
  rowLabel,
  emptyText,
  initialSort,
  rowClassName,
}: {
  caption: string;
  columns: DataColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  onRowClick?: (row: Row) => void;
  /** The row's accessible name when it opens details, such as "Open deal AB12CD". */
  rowLabel?: (row: Row) => string;
  emptyText: string;
  initialSort?: { key: string; direction: 'asc' | 'desc' };
  /** An extra class for a row, such as a greyed-out hidden deal. */
  rowClassName?: (row: Row) => string | undefined;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const column = columns.find((c) => c.key === sort?.key);
    if (!column?.sortValue || !sort) return rows;
    const value = column.sortValue;
    const sign = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x === y) return 0;
      return (x < y ? -1 : 1) * sign;
    });
  }, [columns, rows, sort]);

  if (rows.length === 0) return <p className="owner-table-empty">{emptyText}</p>;

  const pages = Math.max(1, Math.ceil(sorted.length / OWNER_TABLE_PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = sorted.slice(
    current * OWNER_TABLE_PAGE_SIZE,
    (current + 1) * OWNER_TABLE_PAGE_SIZE,
  );

  function toggle(key: string) {
    setPage(0);
    setSort((now) =>
      now?.key === key
        ? { key, direction: now.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    );
  }

  return (
    <div className="owner-dtable">
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const active = sort?.key === column.key ? sort.direction : null;
              return (
                <th
                  key={column.key}
                  scope="col"
                  className={column.numeric ? 'owner-num' : undefined}
                  aria-sort={active ? (active === 'asc' ? 'ascending' : 'descending') : undefined}
                >
                  {column.sortValue ? (
                    <button type="button" onClick={() => toggle(column.key)}>
                      {column.header}
                      <span aria-hidden="true">
                        {active ? (active === 'asc' ? ' ↑' : ' ↓') : ''}
                      </span>
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr
              key={rowKey(row)}
              className={
                [onRowClick ? 'owner-dtable-click' : '', rowClassName?.(row) ?? '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              tabIndex={onRowClick ? 0 : undefined}
              aria-label={onRowClick ? rowLabel?.(row) : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={
                onRowClick
                  ? (event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={column.numeric ? 'owner-num' : undefined}
                  data-label={column.header}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {pages > 1 ? (
        <div className="owner-dtable-pager">
          <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
            Previous
          </button>
          <span>
            Page {current + 1} of {pages}
          </span>
          <button
            type="button"
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}
