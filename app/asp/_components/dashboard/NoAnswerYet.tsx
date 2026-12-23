'use client';

import { useState, useTransition } from 'react';
import { turnedUpAction } from '@/asp/_actions/turned-up';

interface NoAnswerYetProps {
  date: string;
  kids: { id: string; name: string }[];
}

/** Children without an answer for this year, who aren't on the routes: one click puts them there. */
export function NoAnswerYet({ date, kids }: NoAnswerYetProps) {
  const [message, setMessage] = useState('');
  const [busy, startChange] = useTransition();
  if (kids.length === 0 && !message) {
    return null;
  }
  const coming = (id: string) =>
    startChange(async () => {
      const result = await turnedUpAction(id, date).catch(() => ({
        error: 'Could not save. Try again.',
      }));
      setMessage('error' in result ? (result.error ?? '') : result.message);
    });
  return (
    <section className="mb-6 rounded-md bg-amber-50 px-4 py-3 text-sm" aria-label="No answer yet">
      {kids.length > 0 && (
        <>
          <h2 className="mb-2 text-sm font-semibold">
            Not on the routes: their families never said whether they are coming
          </h2>
          <ul className="flex flex-wrap gap-2">
            {kids.map(({ id, name }) => (
              <li key={id} className="flex items-center gap-2 rounded bg-white px-2 py-1">
                {name}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => coming(id)}
                  aria-label={`${name} is coming`}
                  className="rounded bg-green-50 px-2 py-1 text-xs text-green-700 hover:bg-green-100"
                >
                  Coming
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p aria-live="polite" className={message ? 'mt-2' : ''}>
        {busy ? 'Finding a seat…' : message}
      </p>
    </section>
  );
}
