import type { WaitlistData, WaitlistRow } from './page-data';

type Names = Pick<WaitlistData, 'schoolNames' | 'prospects'>;
type Plan = Pick<WaitlistData, 'plan'>;

/** The name behind a school's key: one in the list, or `prospect:<id>` for one not served yet. */
export function schoolNameOf({ schoolNames, prospects }: Names, key: string): string {
  return (
    schoolNames[key] ??
    prospects.find((school) => `prospect:${school.id}` === key)?.name ??
    'School'
  );
}

const NOT_SERVED = 'Not served yet';

/** An entry's school, saying so when it isn't on the current routes or has to be linked first. */
export function entrySchool(
  names: Names & Plan,
  row: WaitlistRow
): { name: string; note: string | null } {
  if (row.school_id) {
    const served = names.plan.served.includes(row.school_id);
    return { name: schoolNameOf(names, row.school_id), note: served ? null : NOT_SERVED };
  }
  if (row.prospect_id) {
    return { name: schoolNameOf(names, `prospect:${row.prospect_id}`), note: NOT_SERVED };
  }
  return { name: row.school_name ?? '-', note: row.school_name ? 'Edit to link a school' : null };
}
