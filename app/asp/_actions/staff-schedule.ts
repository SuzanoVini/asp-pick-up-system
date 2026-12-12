'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/asp/_lib/supabase/server';
import * as staffScheduleDb from '@/asp/_lib/supabase/staff-schedule';

export async function toggleAvailability(staffId: string, date: string, isAvailable: boolean) {
  const supabase = await createClient();
  await staffScheduleDb.setAvailability(supabase, [staffId], [date], isAvailable);
  revalidatePath('/asp/staff-schedule');
}

export async function bulkSetWeek(staffIds: string[], weekDates: string[], isAvailable: boolean) {
  const supabase = await createClient();
  await staffScheduleDb.setAvailability(supabase, staffIds, weekDates, isAvailable);
  revalidatePath('/asp/staff-schedule');
}
