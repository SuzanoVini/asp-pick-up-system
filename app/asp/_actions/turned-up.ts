'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { logger } from '@/asp/_lib/logger';
import { loadBoard } from '@/asp/_lib/routes/load-board';
import { openPlan, recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { suggestSeats } from '@/asp/_lib/routes/suggest-seats';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import type { Db } from '@/asp/_lib/supabase/db';
import { refusable } from '@/asp/_lib/supabase/errors';
import { answerRenewal, getEnrolledStudent } from '@/asp/_lib/supabase/renewals';
import { assignRouteStudent } from '@/asp/_lib/supabase/route-stops';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';

/** Puts a child in the seat the board suggests that day. Null when no trip to their school has one. */
async function seatOn(supabase: Db, date: string, studentId: string) {
  const plan = await openPlan(supabase, date);
  if (!plan) {
    return null;
  }
  const { view } = await loadBoard(supabase, plan, await getSystemSettings(supabase));
  const [seat] = suggestSeats(
    view.trips,
    view.unroutedStudents.filter((child) => child.id === studentId)
  );
  if (seat) {
    const { routeId, seatNumber } = seat;
    await assignRouteStudent(supabase, {
      routeId,
      studentId,
      seatNumber,
      responsibleStaffId: null,
    });
  }
  return seat ?? null;
}

/** A child nobody answered for is at school: records them as coming and seats them for the day. */
export async function turnedUpAction(enrollmentId: string, date: string) {
  const id = z.guid().parse(enrollmentId);
  const day = isoDateSchema.parse(date);
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const student = await getEnrolledStudent(supabase, id);
  const saved = await refusable(() =>
    answerRenewal(supabase, id, { answer: 'coming', reason: null })
  );
  if ('error' in saved) {
    return { error: saved.error?._form?.[0] ?? 'Could not save' };
  }
  await recalculatePlans(supabase);
  // The answer is saved: without a seat they are listed on the board, first of all, to be seated.
  const seat = await seatOn(supabase, day, student.id).catch((error: unknown) => {
    logger.error('Could not seat a child who turned up', error);
    return null;
  });
  revalidatePath('/asp', 'layout');
  return {
    message: seat
      ? `${student.name} is coming: ${seat.tripName}, seat ${seat.seatNumber}.`
      : `${student.name} is coming, but no trip has a seat for them: seat them in Route Management.`,
  };
}
