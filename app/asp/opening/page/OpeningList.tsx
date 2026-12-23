'use client';

import { Check, Circle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  noDaysOffAction,
  saveServiceAction,
  saveYearStartAction,
} from '@/asp/_actions/school-years';
import { useChange } from '@/asp/renewals/page/useChange';
import type { Item } from './checklist';
import type { OpeningData } from './page-data';

type Save = ReturnType<typeof useChange>;

function ItemRow({ item }: { item: Item }) {
  const Icon = item.done ? Check : Circle;
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon
        size={18}
        aria-hidden="true"
        className={`mt-0.5 shrink-0 ${item.done ? 'text-green-700' : 'text-[var(--muted)]'}`}
      />
      <div className="min-w-0 text-sm">
        <p className="font-medium">
          {item.title}
          <span className="sr-only">{item.done ? ': done' : ': still open'}</span>
        </p>
        {(!item.done || item.id === 'vans') && <p className="text-[var(--muted)]">{item.detail}</p>}
      </div>
      {!item.done && item.link && (
        <Link
          href={item.link.href}
          className="ml-auto shrink-0 text-sm font-medium text-[var(--accent)] hover:underline"
        >
          {item.link.label}
        </Link>
      )}
    </li>
  );
}

/** The week to copy the first routes from, and the time classes start that year. */
function FirstWeek({ data, change }: { data: OpeningData; change: Save }) {
  const { year } = data.choice;
  const [week, setWeek] = useState(year.base_week ?? '');
  const [start, setStart] = useState(year.class_start?.slice(0, 5) ?? '');
  return (
    <form
      className="flex flex-wrap items-end gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        change.run(saveYearStartAction(year.id, { base_week: week, class_start: start }));
      }}
    >
      <label className="text-sm font-medium">
        Copy routes from the week of
        <input
          type="date"
          value={week}
          max={year.starts_on}
          onChange={(event) => setWeek(event.target.value)}
          className="form-input mt-1"
        />
      </label>
      <label className="text-sm font-medium">
        Classes start at (empty: {data.classStart})
        <input
          type="time"
          value={start}
          onChange={(event) => setStart(event.target.value)}
          className="form-input mt-1"
        />
      </label>
      <button type="submit" disabled={change.busy} className="btn btn-secondary">
        Save
      </button>
    </form>
  );
}

const SERVICES = [
  ['automatic', 'While children ride from it'],
  ['keep', 'Keep going, even with nobody yet'],
  ['stop', 'Stop going'],
] as const;

function Schools({ data, change }: { data: OpeningData; change: Save }) {
  const yearId = data.choice.year.id;
  return (
    <ul className="divide-y divide-[var(--border)] text-sm">
      {data.schools.map((school) => (
        <li key={school.id} className="flex flex-wrap items-center gap-3 py-2">
          <span className="min-w-48 font-medium">{school.name}</span>
          <span className="w-24 text-[var(--muted)]">
            {school.children} {school.children === 1 ? 'child' : 'children'}
          </span>
          <select
            aria-label={`Going to ${school.name}`}
            value={school.service}
            disabled={change.busy}
            onChange={(event) =>
              change.run(saveServiceAction(yearId, school.id, event.target.value))
            }
            className="form-input w-auto"
          >
            {SERVICES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {data.daysOffMissing.some(({ id }) => id === school.id) && (
            <button
              type="button"
              disabled={change.busy}
              onClick={() => change.run(noDaysOffAction(yearId, school.id))}
              className="rounded bg-gray-50 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
            >
              No days off of its own
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** What is left to do before a school year's first pickup. */
export function OpeningList(data: OpeningData) {
  const change = useChange();
  const open = data.items.filter((item) => !item.done).length;
  const home = data.homeByVan.filter(({ children }) => children > 0);
  return (
    <div className="mb-6 space-y-6">
      <section className="card px-5 py-4">
        <h2 className="text-base">
          {open === 0 ? 'Everything is ready' : `${open} of ${data.items.length} still open`}
        </h2>
        <ul className="divide-y divide-[var(--border)]">
          {data.items.map((item) => (
            <ItemRow key={item.id} item={item} />
          ))}
        </ul>
        {home.length > 0 && (
          <p className="border-t border-[var(--border)] pt-3 text-sm text-[var(--muted)]">
            Children going home by van:{' '}
            {home.map(({ day, children }) => `${day} ${children}`).join(', ')}. The app doesn&apos;t
            check those seats.
          </p>
        )}
      </section>
      {change.error && (
        <p role="alert" className="text-sm text-red-700">
          {change.error}
        </p>
      )}
      <section className="card space-y-3 px-5 py-4">
        <h2 className="text-base">First week</h2>
        <FirstWeek data={data} change={change} />
      </section>
      {data.schools.length > 0 && (
        <section className="card px-5 py-4">
          <h2 className="mb-2 text-base">Schools</h2>
          <Schools data={data} change={change} />
        </section>
      )}
    </div>
  );
}
