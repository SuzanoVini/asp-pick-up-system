'use client';

import { useState } from 'react';
import { markAskedAction, undoStartYearAction } from '@/asp/_actions/renewals';
import { ChangeRequest } from '@/asp/_components/enrollments/ChangeRequest';
import { DataTable } from '@/asp/_components/ui/DataTable';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import type { RenewalRow, RenewalsData } from './page-data';
import { type ListRow, renewalColumns } from './RenewalColumns';
import { ToConfirm } from './ToConfirm';
import { useChange } from './useChange';

const TABS = ['all', 'overdue', 'waiting', 'coming', 'not_coming'] as const;
type Tab = (typeof TABS)[number];
const NAMES: Record<Tab, string> = {
  all: 'All',
  overdue: 'Overdue',
  waiting: 'No answer yet',
  coming: 'Coming',
  not_coming: 'Not coming',
};

/** Copies the unanswered families' emails; marking them asked is a second step, once sent. */
function Emails({
  emails,
  emailed,
  missing,
}: {
  emails: string[];
  emailed: string[];
  missing: number;
}) {
  const [copied, setCopied] = useState(false);
  const { error, busy, run } = useChange();
  if (emailed.length + missing === 0) {
    return null;
  }
  const copy = () =>
    navigator.clipboard.writeText(emails.join(', ')).then(
      () => setCopied(true),
      () => setCopied(false)
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={emails.length === 0}
        onClick={() => void copy()}
        className="btn btn-secondary"
      >
        Copy {emails.length} unanswered {emails.length === 1 ? 'email' : 'emails'}
      </button>
      {copied && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(markAskedAction(emailed), () => setCopied(false))}
          className="btn btn-primary"
        >
          Sent: mark them asked today
        </button>
      )}
      <span role="status" className="text-sm text-[var(--muted)]">
        {error ||
          (copied ? 'Copied. Paste them in Bcc.' : '') ||
          (missing > 0 ? `${missing} without an email on file` : '')}
      </span>
    </div>
  );
}

type Props = Omit<RenewalsData, 'choice' | 'toAsk'> & { isPast: boolean };

export function RenewalList(props: Props) {
  const { rows, emails, emailed, schools, year, today, isPast } = props;
  const [tab, setTab] = useState<Tab>('all');
  const [changing, setChanging] = useState<RenewalRow | null>(null);
  const { error, busy, run } = useChange();
  const count = (which: Tab) =>
    which === 'all' ? rows.length : rows.filter((row) => row.answer === which).length;
  const unanswered = count('overdue') + count('waiting');
  const shown = tab === 'all' ? rows : rows.filter((row) => row.answer === tab);

  return (
    <div>
      <ToConfirm {...props} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <FilterTabs
            options={TABS}
            value={tab}
            onChange={setTab}
            labels={Object.fromEntries(TABS.map((key) => [key, `${NAMES[key]} ${count(key)}`]))}
          />
        </div>
        {!isPast && (
          <Emails emails={emails} emailed={emailed} missing={unanswered - emailed.length} />
        )}
      </div>
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <DataTable
        data={shown as ListRow[]}
        columns={renewalColumns({ today, busy, readOnly: isPast, run, change: setChanging })}
        searchable
        searchKeys={['name', 'school']}
      />
      {changing && (
        <ChangeRequest
          child={changing}
          schools={schools}
          coming
          onClose={() => setChanging(null)}
        />
      )}
      {!isPast && year.renewals_opened_on && year.starts_on > today && (
        <p className="mt-6 text-sm text-[var(--muted)]">
          Started by mistake?{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() => run(undoStartYearAction(year.id))}
            className="underline"
          >
            Take {year.name} back
          </button>
          . Only while nobody was asked and nothing was recorded.
        </p>
      )}
    </div>
  );
}
