'use client';

import { useState, useTransition } from 'react';
import type { EditResult } from '@/asp/_lib/routes/edit-route';

/** Runs server edits, keeping the last one's error. */
export function useEdit() {
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function run(edit: () => Promise<EditResult>) {
    startTransition(async () => {
      try {
        setError((await edit()).error ?? '');
      } catch {
        setError('That could not be saved. Please try again.');
      }
    });
  }

  return { run, pending, error };
}

export type RunEdit = ReturnType<typeof useEdit>['run'];
