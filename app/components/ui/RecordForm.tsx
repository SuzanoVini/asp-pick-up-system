import type { FormEvent, ReactNode } from 'react';

interface RecordFormProps {
  title: string;
  submitLabel: string;
  saving: boolean;
  formError?: string | undefined;
  onSubmit: (event: FormEvent) => Promise<void>;
  onCancel: () => void;
  children: ReactNode;
}

/** Card, error banner and buttons shared by every create and edit form. */
export function RecordForm(props: RecordFormProps) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6">
      <h3 className="mb-4 text-lg font-semibold">{props.title}</h3>
      {props.formError && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {props.formError}
        </div>
      )}
      <form onSubmit={(event) => void props.onSubmit(event)}>
        {props.children}
        <div className="mt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={props.onCancel}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={props.saving}
            className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {props.saving ? 'Saving...' : props.submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
