'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import {
  declineWaitlistAction,
  deleteWaitlistAction,
  enrollFromWaitlistAction,
} from '@/asp/_actions/waitlist';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';
import { type Column, DataTable } from '@/asp/_components/ui/DataTable';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import { AddChildForm } from '@/asp/students/page/AddChildForm';
import { type CheckedFamily, CheckSchool } from './CheckSchool';
import { OfferForm } from './OfferForm';
import { PositionDetail } from './PositionDetail';
import type { WaitlistData, WaitlistRow } from './page-data';
import { daysAsked } from './plan/build';
import { daysWithSeat } from './plan/outlook';
import { RouteStatus } from './RouteStatus';
import { SchoolsPlanView } from './SchoolsPlanView';
import { useWaitlistChanges } from './useWaitlistChanges';
import { waitlistColumns } from './WaitlistColumns';
import { WaitlistForm } from './WaitlistForm';

type Row = WaitlistRow & Record<string, unknown>;
type Mode =
  | { kind: 'list' }
  | { kind: 'edit'; entry?: WaitlistRow; checked?: CheckedFamily }
  | { kind: 'enroll'; entry: WaitlistRow };

const FILTERS = ['all', 'waiting', 'offered', 'enrolled', 'declined'] as const;

/** What the Add child form starts with when a family is enrolled from the list. */
function childFromEntry(entry: WaitlistRow, data: WaitlistData) {
  // Any school the entry points at is offered, switched-off ones too (enrolling switches it on).
  const active = Boolean(entry.school_id && data.schoolNames[entry.school_id]);
  return {
    name: entry.child_name,
    date_of_birth: entry.date_of_birth ?? '',
    school_id: active ? (entry.school_id ?? '') : '',
    contract_days: daysAsked(entry, data.newChild.contract_days) as string[],
    ...(entry.start_on && { start_date: entry.start_on }),
    parent1_name: entry.parent_name ?? '',
    parent1_email: entry.parent_email ?? '',
    parent1_phone: entry.parent_phone ?? '',
  };
}

interface EnrollFormProps {
  entry: WaitlistRow;
  data: WaitlistData;
  onClose: () => void;
}

function EnrollForm({ entry, data, onClose }: EnrollFormProps) {
  return (
    <AddChildForm
      // Every school, switched-off ones too: enrolling switches a picked one back on.
      schools={Object.entries(data.schoolNames).map(([id, name]) => ({ id, name }))}
      defaults={data.newChild}
      onClose={onClose}
      fromWaitlist={{
        values: childFromEntry(entry, data),
        newSchool: entry.prospect_id
          ? (data.prospects.find((p) => p.id === entry.prospect_id)?.name ?? null)
          : null,
        save: (input) => enrollFromWaitlistAction(entry.id, input, entry.stored),
      }}
    />
  );
}

const VIEWS = ['Families', 'By school'] as const;

function ViewSwitch(props: { bySchool: boolean; onChange: (bySchool: boolean) => void }) {
  return (
    <fieldset className="mb-4 flex gap-5 border-b border-[var(--border)]">
      <legend className="sr-only">View</legend>
      {VIEWS.map((view) => {
        const current = props.bySchool === (view === 'By school');
        return (
          <button
            key={view}
            type="button"
            aria-pressed={current}
            onClick={() => props.onChange(view === 'By school')}
            className={`-mb-px border-b-2 px-1 py-2 text-sm font-medium ${
              current
                ? 'border-[var(--navy)] text-[var(--navy)]'
                : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {view}
          </button>
        );
      })}
    </fieldset>
  );
}

/** Places already given that no longer hold: an owner decides, nothing is cancelled. */
function Broken({ promises }: { promises: string[] }) {
  if (promises.length === 0) {
    return null;
  }
  return (
    <section className="mb-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-900">
      <h2 className="mb-1 text-sm font-semibold">Promised, but no longer fits</h2>
      <ul className="space-y-1">
        {promises.map((promise) => (
          <li key={promise}>{promise}</li>
        ))}
      </ul>
    </section>
  );
}

export function WaitlistList(data: WaitlistData) {
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [deleting, setDeleting] = useState<WaitlistRow | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [bySchool, setBySchool] = useState(false);
  const [explained, setExplained] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [offering, setOffering] = useState<string | null>(null);
  const { error, setError, run, move, moving, looking, measured, lookUp } = useWaitlistChanges(
    data.year
  );
  const close = () => setMode({ kind: 'list' });

  const columns = waitlistColumns(data, {
    busy: moving,
    move,
    explain: (row) => {
      setError('');
      setExplained(row.id);
    },
    offer: (row) => {
      setError('');
      setOffering(row.id);
    },
    decline: (row) => void run(declineWaitlistAction(row.id)),
    enroll: (entry) => setMode({ kind: 'enroll', entry }),
    edit: (entry) => setMode({ kind: 'edit', entry }),
    remove: setDeleting,
  });

  if (mode.kind === 'edit') {
    return (
      <WaitlistForm
        entry={mode.entry}
        checked={mode.checked}
        schools={data.schools}
        prospects={data.prospects}
        known={Object.entries(data.schoolNames).map(([id, name]) => ({ id, name }))}
        lists={data.lists}
        list={data.yearId}
        // A new school or a change of days may need drive times: they are looked up right away.
        onSaved={lookUp}
        onClose={close}
      />
    );
  }
  if (mode.kind === 'enroll') {
    return <EnrollForm entry={mode.entry} data={data} onClose={close} />;
  }

  const detail = data.entries.find((entry) => entry.id === explained);
  const offered = data.entries.find((entry) => entry.id === offering);
  const shown = filter === 'all' ? data.entries : data.entries.filter((e) => e.status === filter);
  return (
    <div>
      <Broken promises={data.broken} />
      <RouteStatus data={data} looking={looking} message={measured} onLookUp={lookUp} />
      <ViewSwitch bySchool={bySchool} onChange={setBySchool} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {!bySchool && <FilterTabs options={FILTERS} value={filter} onChange={setFilter} />}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setChecking(true)} className="btn btn-secondary">
            Check a school
          </button>
          <button
            type="button"
            onClick={() => setMode({ kind: 'edit' })}
            className="btn btn-primary"
          >
            <Plus size={16} /> Add to Waitlist
          </button>
        </div>
      </div>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      {bySchool ? (
        <SchoolsPlanView data={data} />
      ) : (
        <DataTable
          data={shown as Row[]}
          columns={columns as Column<Row>[]}
          searchable
          searchKeys={['child_name', 'parent_name']}
        />
      )}
      {detail && (
        <PositionDetail
          row={detail}
          data={data}
          busy={moving}
          error={error}
          onMove={(position) => move(detail, position)}
          onClose={() => setExplained(null)}
        />
      )}
      {offered && (
        <OfferForm
          // Worked out again after a refused offer: the ticks start from the new answer.
          key={daysWithSeat(offered.fit).join()}
          row={offered}
          data={data}
          onClose={() => setOffering(null)}
        />
      )}
      {checking && (
        <CheckSchool
          data={data}
          onAdd={(checked) => {
            setChecking(false);
            setMode({ kind: 'edit', checked });
          }}
          onClose={() => setChecking(false)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Delete Waitlist Entry"
        message={`Remove "${deleting?.child_name}" from the waitlist?`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (deleting) {
            await deleteWaitlistAction(deleting.id);
          }
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
