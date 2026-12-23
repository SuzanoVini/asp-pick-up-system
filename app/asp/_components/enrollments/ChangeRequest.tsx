'use client';

import { type FormEvent, useState } from 'react';
import { requestChangeAction } from '@/asp/_actions/renewals';
import { Modal } from '@/asp/_components/ui/Modal';
import {
  CheckboxList,
  nameOptions,
  SelectField,
  TextAreaField,
} from '@/asp/_components/ui/RecordForm/fields';
import type { DayOfWeek } from '@/asp/_lib/engine/types';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

interface ChangeRequestProps {
  child: { id: string; name: string; school_id: string; days: string[] };
  schools: { id: string; name: string }[];
  /** Their yes for next year is recorded with it. */
  coming: boolean;
  onClose: () => void;
}

/** Other days, or another school, for a child who has a seat. */
export function ChangeRequest({ child, schools, coming, onClose }: ChangeRequestProps) {
  const [days, setDays] = useState(child.days);
  const [school, setSchool] = useState(child.school_id);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const extra = days.filter((day) => school !== child.school_id || !child.days.includes(day));
  const same = extra.length === 0 && days.length === child.days.length;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const form = { days: days as DayOfWeek[], school_id: school, notes };
    const result = await requestChangeAction(child.id, form, coming).catch(() => ({
      error: 'Could not save. Try again.',
    }));
    setSaving(false);
    if (result.error) {
      setError(result.error);
    } else {
      onClose();
    }
  };

  return (
    <Modal title={`What ${child.name} asks for`} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <CheckboxList
          label="Days"
          items={WEEKDAYS}
          selected={days}
          onToggle={(day) =>
            setDays(
              WEEKDAYS.filter((item) => (item === day ? !days.includes(day) : days.includes(item)))
            )
          }
        />
        <SelectField
          label="School"
          value={school}
          onChange={setSchool}
          error={undefined}
          options={nameOptions(schools)}
        />
        <TextAreaField label="Notes" value={notes} onChange={setNotes} error={undefined} />
        <p aria-live="polite" className="text-sm text-[var(--muted)]">
          {extra.length > 0
            ? `${extra.join(', ')} ${extra.length === 1 ? 'goes' : 'go'} on the waitlist, ahead of new families. The seat they have is held until you accept it.`
            : same
              ? 'Nothing changes yet.'
              : 'Fewer days: saved right away.'}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving || same} className="btn btn-primary">
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
