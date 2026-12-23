'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { checkSchoolAction } from '@/asp/_actions/waitlist-check';
import { Modal } from '@/asp/_components/ui/Modal';
import { CheckboxList, TextField } from '@/asp/_components/ui/RecordForm/fields';
import type { DayOfWeek } from '@/asp/_lib/engine/types';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import { FIT_LABELS, FitTable } from './FitDays';
import type { WaitlistData } from './page-data';
import { fitLevel } from './plan/order';
import { measuredText } from './RouteStatus';
import { SchoolFields, type SchoolValues, schoolPayload } from './SchoolFields';

type Result = NonNullable<Awaited<ReturnType<typeof checkSchoolAction>>['result']>;

const DEFAULTS = { school: '', new_name: '', new_address: '', new_time: '', date_of_birth: '' };

/** What the add form starts with when the family decides to join the list. */
export type CheckedFamily = SchoolValues & {
  date_of_birth: string;
  intended_days: string[];
  newSchool: boolean;
};

function Answer({ result }: { result: Result }) {
  const level = fitLevel(result.fit ?? undefined);
  const missing = result.minimum - result.children;
  const unsure = result.fit?.days.some((day) => day.problem?.reason === 'unknown');
  return (
    <section aria-live="polite" className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
      <div>
        <p className={`text-xl font-semibold ${FIT_LABELS[level].style}`}>
          {FIT_LABELS[level].label}
        </p>
        {result.place && (
          <p className="text-sm">
            They would be number {result.place} of {result.waiting} on the waitlist.
          </p>
        )}
        {result.fit?.waitsForSchool && missing > 0 && (
          <p className="text-sm">
            This school isn't served yet. With this child it has {result.children} of the{' '}
            {result.minimum} children needed to start.
          </p>
        )}
      </div>
      {result.fit && (
        <FitTable
          fit={result.fit}
          trips={result.trips}
          deadline={result.deadline}
          schoolName={(key) => result.schoolNames[key] ?? 'School'}
        />
      )}
      {(unsure || !result.located) && (
        <p className="text-sm text-amber-800">
          This answer isn't complete. {measuredText(result.measured)}
        </p>
      )}
    </section>
  );
}

interface CheckSchoolProps {
  data: WaitlistData;
  onAdd: (family: CheckedFamily) => void;
  onClose: () => void;
}

/** Answers a family on the spot: would they fit, on which days, and where would they stand. */
export function CheckSchool({ data, onAdd, onClose }: CheckSchoolProps) {
  const [values, setValues] = useState(DEFAULTS);
  const [days, setDays] = useState<string[]>(data.newChild.contract_days);
  const [newSchool, setNewSchool] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [checking, startChecking] = useTransition();

  // An answer belongs to what was asked: any change clears it.
  const changed = () => {
    setResult(null);
    setError('');
  };
  const field = (key: keyof typeof DEFAULTS) => ({
    value: values[key],
    onChange: (value: string) => {
      setValues((current) => ({ ...current, [key]: value }));
      changed();
    },
    error: undefined,
  });
  const check = (event: FormEvent) => {
    event.preventDefault();
    changed();
    startChecking(async () => {
      const answer = await checkSchoolAction(
        {
          ...schoolPayload(values, newSchool),
          date_of_birth: values.date_of_birth,
          intended_days: days as DayOfWeek[] as never,
        },
        data.year
      ).catch(() => ({ error: 'The check did not finish. Please try again.' }));
      if ('result' in answer && answer.result) {
        setResult(answer.result);
      } else {
        setError(answer.error ?? 'The check did not finish. Please try again.');
      }
    });
  };

  return (
    <Modal title="Check a school" onClose={onClose}>
      <p className="mb-4 text-sm text-[var(--muted)]">
        See whether a family would fit on the routes and where they would stand. Nobody is added to
        the waitlist.
      </p>
      <form onSubmit={check}>
        {/* Fixed while checking, so the answer always matches what is on screen. */}
        <fieldset disabled={checking}>
          <SchoolFields
            field={field}
            newName={values.new_name}
            newSchool={newSchool}
            onNewSchool={(on) => {
              setNewSchool(on);
              changed();
            }}
            schools={data.schools}
            prospects={data.prospects}
            known={Object.entries(data.schoolNames).map(([id, name]) => ({ id, name }))}
          />
          <CheckboxList
            label="Days they want"
            items={WEEKDAYS}
            selected={days}
            onToggle={(day) => {
              setDays((current) =>
                current.includes(day) ? current.filter((d) => d !== day) : [...current, day]
              );
              changed();
            }}
          />
          <TextField
            label="Child's date of birth (tells whether they need a booster seat)"
            type="date"
            {...field('date_of_birth')}
          />
        </fieldset>
        {error && (
          <p role="alert" className="mb-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          {result && (
            <button
              type="button"
              onClick={() => onAdd({ ...values, intended_days: days, newSchool })}
              className="btn btn-secondary"
            >
              Add to waitlist
            </button>
          )}
          <button type="submit" disabled={checking} className="btn btn-primary">
            {checking ? 'Checking the routes…' : 'Check'}
          </button>
        </div>
      </form>
      {result && <Answer result={result} />}
    </Modal>
  );
}
