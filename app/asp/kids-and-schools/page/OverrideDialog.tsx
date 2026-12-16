'use client';

import { useState } from 'react';
import { clearManualOverrideAction, saveManualOverrideAction } from '@/asp/_actions/attendance';
import { Modal } from '@/asp/_components/ui/Modal';
import { ATTENDANCE_LABELS } from '@/asp/_components/ui/StatusBadge';
import { allowedStatuses } from '@/asp/_lib/engine/compute-attendance';
import type { AttendanceStatus } from '@/asp/_lib/engine/types';

const PICKED_UP = ['P', 'E', 'ED'];

interface OverrideDialogProps {
  studentId: string;
  studentName: string;
  currentStatus: string;
  scheduledStatus: AttendanceStatus;
  isManual: boolean;
  date: string;
  onClose: () => void;
}

const buttonClass =
  'rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';

export function OverrideDialog(props: OverrideDialogProps) {
  const { studentId, date, onClose } = props;
  const options = allowedStatuses(props.scheduledStatus);
  // Start on a choice the day allows (an early dismissal on an extra day shows ED, not offered).
  const [status, setStatus] = useState<string>(
    options.find((option) => option === props.currentStatus) ?? options[0] ?? 'N'
  );
  const [dismissalTime, setDismissalTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  /** Closes only once the change is saved. */
  async function run(work: Promise<{ error?: string }>) {
    setSaving(true);
    const result = await work.catch(() => ({ error: 'Could not save. Please try again.' }));
    setSaving(false);
    if (result.error) {
      setError(result.error);
    } else {
      onClose();
    }
  }

  function save() {
    const time = PICKED_UP.includes(status) ? dismissalTime || null : null;
    return run(
      saveManualOverrideAction({
        student_id: studentId,
        date,
        status,
        effective_dismissal_time: time,
      })
    );
  }

  return (
    <Modal title="Change attendance" onClose={onClose}>
      <p className="text-sm text-gray-600">
        {props.studentName}, {date}
      </p>
      {options.length === 0 && (
        <p className="mt-4 text-sm text-gray-700">
          This day was switched to another day, so it follows the schedule.
        </p>
      )}
      <label
        className={`mt-4 block text-sm font-medium text-gray-700 ${options.length === 0 ? 'hidden' : ''}`}
      >
        Status
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          {options.map((value) => (
            <option key={value} value={value}>
              {ATTENDANCE_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      {PICKED_UP.includes(status) && (
        <label className="mt-3 block text-sm font-medium text-gray-700">
          Pickup time (leave empty for the usual one)
          <input
            type="time"
            value={dismissalTime}
            onChange={(event) => setDismissalTime(event.target.value)}
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-3">
        {props.isManual && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void run(clearManualOverrideAction({ student_id: studentId, date }))}
            className={`${buttonClass} mr-auto`}
          >
            Back to automatic
          </button>
        )}
        <button type="button" onClick={onClose} className={buttonClass}>
          Cancel
        </button>
        {options.length > 0 && (
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        )}
      </div>
    </Modal>
  );
}
