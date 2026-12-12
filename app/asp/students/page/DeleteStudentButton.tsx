'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deleteStudentAction } from '@/asp/_actions/students';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';

/** Deletes a child for good, once DELETE is typed. */
export function DeleteStudentButton({ student }: { student: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setError('');
          setOpen(true);
        }}
        className="rounded p-1 text-gray-400 hover:text-[var(--accent)]"
        aria-label={`Delete ${student.name}`}
        title={error || 'Delete'}
      >
        <Trash2 size={16} />
      </button>
      {error && (
        <span role="alert" className="text-xs text-[var(--accent-ink)]">
          {error}
        </span>
      )}
      <ConfirmDialog
        open={open}
        title="Delete child"
        message={`This deletes ${student.name} and everything about them: parents, schedule, attendance, and their seats on every route, past and future. Saved PDFs are kept. It cannot be undone. To keep their history, mark them as former instead.`}
        confirmLabel="Delete"
        destructive
        typeToConfirm="DELETE"
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          setOpen(false);
          const result = await deleteStudentAction(student.id);
          setError(result.error ?? '');
        }}
      />
    </>
  );
}
