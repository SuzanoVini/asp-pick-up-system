'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useState } from 'react';
import { PAGE_SIZES } from './page-sizes';

interface PaginationBarProps {
  total: number;
  page: number;
  perPage: number;
  onPage: (page: number) => void;
  onPerPage: (perPage: number) => void;
}

const navButton =
  'flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-50 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-25';

/** Copied from the gym app's PaginationBar so both apps page their tables the same way. */
export function PaginationBar({ total, page, perPage, onPage, onPerPage }: PaginationBarProps) {
  if (total <= PAGE_SIZES[0]) {
    return null;
  }
  const pages = Math.max(1, Math.ceil(total / perPage));
  const start = (page - 1) * perPage;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
        Show
        <select
          value={perPage}
          onChange={(event) => onPerPage(Number(event.target.value))}
          className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700"
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
      <span className="text-xs font-medium tabular-nums text-[var(--muted)]">
        {start + 1}–{Math.min(start + perPage, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPage(1)}
          disabled={page === 1}
          className={navButton}
          aria-label="First page"
        >
          <ChevronsLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page === 1}
          className={navButton}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <div className="flex h-8 min-w-[56px] items-center justify-center rounded-lg bg-gray-900 px-3 text-xs font-semibold tabular-nums text-white">
          {page} / {pages}
        </div>
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page === pages}
          className={navButton}
          aria-label="Next page"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onPage(pages)}
          disabled={page === pages}
          className={navButton}
          aria-label="Last page"
        >
          <ChevronsRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

/** One page of a list already in the browser, and the props for its PaginationBar. */
export function usePage<T>(items: T[]) {
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<number>(PAGE_SIZES[0]);
  // A shorter list (search, filter) clamps to its last page instead of showing an empty one.
  const current = Math.min(page, Math.max(1, Math.ceil(items.length / perPage)));
  return {
    rows: items.slice((current - 1) * perPage, current * perPage),
    bar: {
      total: items.length,
      page: current,
      perPage,
      onPage: setPage,
      onPerPage: (size: number) => {
        setPerPage(size);
        setPage(1);
      },
    },
  };
}
