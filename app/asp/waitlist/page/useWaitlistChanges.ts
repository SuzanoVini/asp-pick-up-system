'use client';

import { useState, useTransition } from 'react';
import { moveWaitlistAction } from '@/asp/_actions/waitlist';
import { lookUpDriveTimesAction } from '@/asp/_actions/waitlist-check';
import { measuredText } from './RouteStatus';

/** Changes made from the list itself: moving families and looking up drive times. */
export function useWaitlistChanges(year: string) {
  const [error, setError] = useState('');
  const [measured, setMeasured] = useState('');
  const [moving, startMoving] = useTransition();
  const [looking, startLooking] = useTransition();

  const run = async (action: Promise<{ error?: { _form?: string[] } }>) =>
    setError((await action).error?._form?.[0] ?? '');
  const move = (row: { id: string }, position: number | null) =>
    startMoving(() =>
      run(moveWaitlistAction(row.id, position)).catch(() =>
        setError('The move could not be saved. Please try again.')
      )
    );
  const lookUp = () =>
    startLooking(async () => {
      setMeasured('');
      setMeasured(
        await lookUpDriveTimesAction(year).then(
          measuredText,
          () => 'The lookup did not finish. Try again.'
        )
      );
    });
  return { error, setError, run, move, moving, looking, measured, lookUp };
}
