'use client';

import { useState, useTransition } from 'react';
import { markAbsentAction } from '@/asp/_actions/calendar-rules';
import { Modal } from '@/asp/_components/ui/Modal';
import { Checkbox } from '@/asp/_components/ui/RecordForm/fields';

interface AbsenceButtonProps {
  date: string;
  student: { id: string; name: string };
  siblings: { id: string; name: string }[];
}

/** Marks a child absent in two taps, with an optional last day and their siblings. */
export function AbsenceButton({ date, student, siblings }: AbsenceButtonProps) {
  const [open, setOpen] = useState(false);
  const [endDate, setEndDate] = useState(date);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const studentIds = [student.id, ...chosen];
      const result = await markAbsentAction({ studentIds, startDate: date, endDate });
      setError(result.error ?? '');
      if (!result.error) {
        setOpen(false);
      }
    });
  const toggle = (id: string) =>
    setChosen((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Mark ${student.name} absent`}
        className="min-h-8 rounded border border-gray-300 px-3 text-xs hover:bg-gray-50"
      >
        Absent
      </button>
      {open && (
        <Modal title={`${student.name} is absent`} onClose={() => setOpen(false)}>
          <div className="space-y-3 text-sm">
            <label className="block">
              Absent until (inclusive)
              <input
                type="date"
                min={date}
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="mt-1 block rounded-md border border-gray-300 px-2 py-1"
              />
            </label>
            {siblings.map((sibling) => (
              <div key={sibling.id}>
                <Checkbox checked={chosen.includes(sibling.id)} onChange={() => toggle(sibling.id)}>
                  {sibling.name} too
                </Checkbox>
              </div>
            ))}
            {error && <p className="text-red-700">{error}</p>}
            <button
              type="button"
              disabled={pending}
              onClick={save}
              className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 font-medium text-white disabled:opacity-60"
            >
              {pending ? 'Saving…' : 'Mark absent'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
