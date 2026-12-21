import type { Db } from '@/asp/_lib/supabase/db';
import { findSchoolNamed } from '../waitlist-plan';

// Just enough of the client for the two reads findSchoolNamed makes.
function fake(schools: object[], prospects: object[]) {
  const done = (data: object[]) => Promise.resolve({ data, error: null });
  return {
    from: (table: string) => ({
      select: () =>
        table === 'asp_schools' ? done(schools) : { is: () => ({ order: () => done(prospects) }) },
    }),
  } as unknown as Db;
}

describe('findSchoolNamed', () => {
  const schools = [
    { id: 'off', name: 'School One', status: 'inactive' },
    { id: 'on', name: 'school one', status: 'active' },
  ];
  const prospects = [{ id: 'p1', name: 'School  Two', lat: null }];

  it('finds a listed school ignoring case and spaces, a served one first', async () => {
    await expect(findSchoolNamed(fake(schools, prospects), '  SCHOOL one ')).resolves.toEqual({
      school_id: 'on',
      prospect_id: null,
    });
  });

  it('finds a switched-off school when no served one has the name', async () => {
    await expect(findSchoolNamed(fake(schools.slice(0, 1), []), 'school one')).resolves.toEqual({
      school_id: 'off',
      prospect_id: null,
    });
  });

  it('else a school not served yet, else nothing', async () => {
    await expect(findSchoolNamed(fake(schools, prospects), 'school two')).resolves.toEqual({
      school_id: null,
      prospect_id: 'p1',
      unplaced: true,
    });
    await expect(findSchoolNamed(fake(schools, prospects), 'School Three')).resolves.toBeNull();
  });
});
