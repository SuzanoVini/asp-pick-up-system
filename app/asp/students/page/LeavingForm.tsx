'use client';

import { type FormEvent, useState } from 'react';
import { leaveProgramAction } from '@/asp/_actions/renewals';
import { Modal } from '@/asp/_components/ui/Modal';
import { Checkbox, SelectField, TextField } from '@/asp/_components/ui/RecordForm/fields';

const GYM = [
  { value: 'asp_ended', label: 'Keeps regular classes at the gym' },
  { value: 'left', label: 'Leaves the gym too' },
];

interface LeavingFormProps {
  child: { id: string; name: string };
  nextYear: string | null;
  onClose: () => void;
}

/** A child's last day, recorded here and in the gym app at once. */
export function LeavingForm({ child, nextYear, onClose }: LeavingFormProps) {
  const [lastDay, setLastDay] = useState('');
  const [gym, setGym] = useState('asp_ended');
  const [back, setBack] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [linked, setLinked] = useState<boolean | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const result: { data?: boolean; error?: string } = await leaveProgramAction(child.id, {
      last_day: lastDay,
      gym: gym as 'left',
      next_year: back,
      reason,
    }).catch(() => ({ error: 'Could not save. Try again.' }));
    setSaving(false);
    setError(result.error ?? '');
    if (!result.error) {
      setLinked(result.data ?? false);
    }
  };

  if (linked !== null) {
    return (
      <Modal title={`${child.name} is leaving`} onClose={onClose}>
        <div className="space-y-3 text-sm">
          <p>
            {linked
              ? 'Saved here and in the gym app.'
              : "Saved here. They aren't linked to a gym member, so nothing was added in the gym app."}
          </p>
          <p className="font-medium">
            Stop the membership in Zen Planner too. Neither app can do that.
          </p>
          <button type="button" onClick={onClose} className="btn btn-primary">
            Done
          </button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`${child.name} is leaving`} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <TextField
          label="Last day picked up"
          type="date"
          required
          value={lastDay}
          onChange={setLastDay}
          error={undefined}
        />
        <SelectField
          label="At the gym"
          value={gym}
          onChange={setGym}
          error={undefined}
          options={GYM}
        />
        <TextField label="Reason" value={reason} onChange={setReason} error={undefined} />
        {nextYear && (
          <Checkbox checked={back} onChange={setBack}>
            Wants to come back in {nextYear}: hold a seat
          </Checkbox>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving || !lastDay} className="btn btn-primary">
            {saving ? 'Saving...' : 'Save last day'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
