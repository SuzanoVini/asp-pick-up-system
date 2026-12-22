import type { WaitlistData, WaitlistRow } from './page-data';

type Names = Pick<WaitlistData, 'schoolNames' | 'prospects'>;

/** The name behind a school's key: one in the list, or `prospect:<id>` for one not served yet. */
export function schoolNameOf({ schoolNames, prospects }: Names, key: string): string {
  return (
    schoolNames[key] ??
    prospects.find((school) => `prospect:${school.id}` === key)?.name ??
    'School'
  );
}

/** An entry's school, saying so when it isn't served yet or has to be linked first. */
export function entrySchool(names: Names, row: WaitlistRow): { name: string; note: string | null } {
  if (row.school_id) {
    return { name: schoolNameOf(names, row.school_id), note: null };
  }
  if (row.prospect_id) {
    return { name: schoolNameOf(names, `prospect:${row.prospect_id}`), note: 'Not served yet' };
  }
  return { name: row.school_name ?? '-', note: row.school_name ? 'Edit to link a school' : null };
}
