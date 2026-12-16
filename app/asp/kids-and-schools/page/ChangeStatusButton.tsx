'use client';

import { PenLine } from 'lucide-react';
import { useState } from 'react';
import type { DailyStudent } from './categorize';
import { OverrideDialog } from './OverrideDialog';

/** Opens the dialog to set a child's status and time for the day by hand. */
export function ChangeStatusButton({ student, date }: { student: DailyStudent; date: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
        aria-label={`Change status for ${student.studentName}`}
        title="Change status"
      >
        <PenLine size={15} />
      </button>
      {open && (
        <OverrideDialog
          studentId={student.studentId}
          studentName={student.studentName}
          currentStatus={student.status}
          scheduledStatus={student.scheduledStatus}
          isManual={student.isManualOverride}
          date={date}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
