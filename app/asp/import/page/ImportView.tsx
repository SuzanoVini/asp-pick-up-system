'use client';

import { useState, useTransition } from 'react';
import { checkImport, type ImportPlan, runImport } from '@/asp/_actions/import';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';

const HELP = {
  students:
    'From "Students x days": columns A to U, from the first child down. P and D become usual days. A, E, ED or a blank day is listed for you to check.',
  rules: 'From "Calendar Rules": columns A to I. Names are matched as the sheet matches them.',
};

function Summary({ plan }: { plan: ImportPlan }) {
  const ready =
    plan.kind === 'students'
      ? plan.children.map((child) => child.name)
      : plan.rules.map((rule) => `${rule.rule_type}: ${rule.target_name}`);
  const skipped = plan.skipped.map(
    (item) => `${'name' in item ? item.name : item.row}: ${item.reason}`
  );
  return (
    <div className="space-y-4 text-sm">
      {plan.kind === 'students' && plan.toCheck.length > 0 && (
        <section>
          <h2 className="font-semibold text-amber-800">
            Fix in the sheet first ({plan.toCheck.length})
          </h2>
          <ul className="mt-1 space-y-1">
            {plan.toCheck.map((child) => (
              <li key={child.name}>
                {child.name}
                {child.questions.map((question) => (
                  <p key={question} className="ml-4 text-amber-700">
                    {question}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {plan.kind === 'students' && plan.newSchools.length > 0 && (
        <p>New schools: {plan.newSchools.map((school) => school.name).join(', ')}</p>
      )}
      <section>
        <h2 className="font-semibold">Will be imported ({ready.length})</h2>
        <ul className="mt-1 space-y-1">
          {ready.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </section>
      {skipped.length > 0 && (
        <section>
          <h2 className="font-semibold">Left out ({skipped.length})</h2>
          <ul className="mt-1 list-disc pl-5 text-gray-600">
            {skipped.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Paste, check, then import. */
export function ImportView() {
  const [kind, setKind] = useState<'students' | 'rules'>('students');
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();

  const check = () =>
    startTransition(async () => {
      setMessage('');
      setPlan(await checkImport({ kind, text }));
    });
  const run = () =>
    startTransition(async () => {
      const result = await runImport({ kind, text });
      setMessage(result.error ?? `Imported ${result.imported}.`);
      setPlan(null);
    });

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <FilterTabs
          options={['students', 'rules'] as const}
          value={kind}
          onChange={(value) => {
            setKind(value);
            setPlan(null);
          }}
        />
      </div>
      <p className="text-xs text-gray-500">{HELP[kind]}</p>
      <textarea
        aria-label="Rows from the sheet"
        value={text}
        rows={10}
        onChange={(event) => {
          setText(event.target.value);
          setPlan(null);
        }}
        className="w-full rounded-md border border-gray-300 p-2 font-mono text-xs"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending || !text.trim()}
          onClick={check}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          Check
        </button>
        {plan && (
          <button
            type="button"
            disabled={pending}
            onClick={run}
            className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
          >
            Import
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {plan && <Summary plan={plan} />}
    </div>
  );
}
