'use client';

import { useState, useTransition } from 'react';

/** Runs one save at a time and keeps what went wrong, for buttons that save right away. */
export function useChange() {
  const [error, setError] = useState('');
  const [busy, startChange] = useTransition();
  const run = (save: Promise<{ error?: string }>, done?: () => void) =>
    startChange(async () => {
      const { error: refused = '' } = await save.catch(() => ({
        error: 'Could not save. Try again.',
      }));
      setError(refused);
      if (!refused) {
        done?.();
      }
    });
  return { error, busy, run };
}
