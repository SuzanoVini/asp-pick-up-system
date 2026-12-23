import { openingIsNear, seasonMessages } from '@/asp/_components/dashboard/season';
import { getEnrolledChildren, getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { createClient } from '@/asp/_lib/supabase/server';
import { getWaitlist } from '@/asp/_lib/supabase/waitlist';
import { weekdayOf } from '@/asp/_lib/utils/dates';
import { yearOn } from '@/asp/_lib/utils/school-year';
import { openingOf } from '@/asp/opening/page/page-data';
import { loadYear } from './school-year';

/**
 * What the coming school year needs, or the one that has just begun; and whether the date shown is
 * in a school year at all.
 */
export async function loadSeason(date: string) {
  const supabase = await createClient();
  const { years, today } = await loadYear(supabase);
  const year =
    years.find((item) => item.starts_on <= today && openingIsNear(today, item)) ??
    years.find((item) => item.starts_on > today);
  const inSeason = yearOn(years, date) !== undefined;
  if (!year) {
    return { inSeason, messages: [] };
  }
  const [enrolled, waitlist, opening] = await Promise.all([
    getEnrollments(supabase),
    getWaitlist(supabase),
    openingIsNear(today, year) ? openingOf(supabase, year.starts_on.slice(0, 4)) : null,
  ]);
  const messages = seasonMessages(
    {
      today,
      year,
      before: years.filter((item) => item.ends_on < year.starts_on).at(-1),
      answers: enrolled.filter((row) => row.school_year_id === year.id),
      waiting: waitlist.filter(
        (entry) => entry.school_year_id === year.id && ['waiting', 'offered'].includes(entry.status)
      ).length,
    },
    opening ? opening.items.filter((item) => !item.done).length : null
  );
  return { inSeason, messages };
}

/** Children who may be waiting at school on a date, though nobody recorded an answer for them. */
export async function loadUnanswered(date: string) {
  const day = weekdayOf(date);
  const supabase = await createClient();
  const { years } = await loadYear(supabase);
  const year = yearOn(years, date);
  if (!(year && day)) {
    return [];
  }
  const enrolled = await getEnrolledChildren(supabase, [year.id]);
  return enrolled
    .filter((row) => row.status === 'pending' && row.start_date <= date && date <= row.end_date)
    .filter((row) => row.contract_days.includes(day))
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
