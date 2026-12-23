import type { ChildFit } from '../fits';
import { asRequests } from '../load-plan';
import { outlook, whoseSeat } from '../outlook';
import { brokenPromises } from '../promises';
import { ridersOf } from '../riders';

jest.mock('@/asp/_lib/supabase/enrollments', () => ({}));

const before = {
  id: 'y1',
  starts_on: '2026-09-01',
  ends_on: '2027-06-30',
  renewals_opened_on: null,
};
const year = { id: 'y2', starts_on: '2027-09-01', ends_on: '2028-06-30', renewals_opened_on: null };
const row = (student: string, more: object = {}) => ({
  id: `${student}-row`,
  student_id: student,
  name: student.toUpperCase(),
  school_year_id: 'y1',
  school_id: 'riv',
  status: 'active',
  start_date: '2026-09-01',
  end_date: '2027-06-30',
  contract_days: ['Mon'],
  drop_off_days: [],
  date_of_birth: '2018-01-01',
  dismissal_time: null,
  closed_reason: null,
  ...more,
});

describe('who holds a seat in a coming year', () => {
  it('counts everyone finishing this one as unanswered until the year is started', () => {
    const rows = [
      row('a'),
      row('left', { end_date: '2027-01-15' }),
      row('no', { closed_reason: 'not_returning' }),
      row('b'),
      row('b', { school_year_id: 'y2', end_date: '2028-06-30' }),
    ];
    expect(ridersOf(rows, year, before).map((r) => [r.student_id, r.status, r.end_date])).toEqual([
      ['b', 'active', '2028-06-30'],
      ['a', 'pending', '2028-06-30'],
    ]);
    const started = { ...year, renewals_opened_on: '2027-04-01' };
    expect(ridersOf(rows, started, before).map((r) => r.student_id)).toEqual(['b']);
  });
});

const entry = (id: string, more: object = {}) => ({
  id,
  child_name: id,
  status: 'waiting',
  student_id: null as string | null,
  wanted_days: null as string[] | null,
  school_id: 'riv',
  prospect_id: null,
  intended_days: ['Mon'],
  waitlisted_on: '2027-03-01',
  created_at: '',
  date_of_birth: null,
  offered_on: null,
  manual_position: null,
  ...more,
});

describe('an entry for a child who has a seat', () => {
  it('asks only for what goes beyond it, and never counts one seat twice', () => {
    const riders = [row('a'), row('b', { contract_days: ['Mon', 'Thu'] })];
    const { entries, enrolled } = asRequests(
      [
        entry('more', { student_id: 'a', intended_days: ['Mon', 'Tue'] }),
        entry('same', { student_id: 'b' }),
      ],
      riders
    );
    expect(entries[0]).toMatchObject({ intended_days: ['Tue'], wanted_days: ['Mon', 'Tue'] });
    expect(entries[1]).toMatchObject({ intended_days: ['Mon'], wanted_days: ['Mon'] });
    // Thursday stays held: they asked about Monday only.
    expect(enrolled.map((r) => r.contract_days)).toEqual([['Mon'], ['Thu']]);
  });
});

/** One van with `seats` for everyone, and one family asking for Monday. */
const planWith = (seats: number) => (enrolled: readonly unknown[]) => ({
  fits: {
    e: {
      child: 'e',
      waitsForSchool: false,
      days: [{ day: 'Mon', seat: enrolled.length < seats ? {} : null }],
    } as unknown as ChildFit,
  },
});

describe('what would make room', () => {
  const look = (enrolled: ReturnType<typeof row>[], asked = entry('e'), seats = 2) => {
    const plan = planWith(seats);
    const inputs = { entries: [asked], enrolled, year: before } as never;
    const { e } = outlook(inputs, plan(enrolled), plan as never);
    return e && [e.kind, ...(e.kind === 'opens' ? [e.after] : [])];
  };

  it('names the first last day that frees a seat, else a family who has not answered', () => {
    const ending = [row('a', { end_date: '2027-01-15' }), row('b', { end_date: '2027-03-10' })];
    expect(look([row('c'), ...ending])).toEqual(['opens', '2027-03-10']);
    expect(look([row('a', { status: 'pending' }), row('b')])).toEqual(['renew']);
    expect(look([row('a'), row('b')])).toBeUndefined();
    expect(look([row('a')])).toBeUndefined();
  });

  it("tries a new school with the child's own old seat given up", () => {
    const moving = entry('e', { student_id: 'a', school_id: 'new', wanted_days: ['Mon'] });
    expect(look([row('a'), row('b')], moving)).toEqual(['swap']);
  });

  it('names each family whose seat is enough by itself', () => {
    const enrolled = [row('a', { status: 'pending' }), row('b'), row('c', { status: 'pending' })];
    expect(whoseSeat('e', enrolled as never, planWith(3) as never)).toEqual(['A', 'C']);
    expect(whoseSeat('e', enrolled as never, planWith(2) as never)).toEqual([]);
  });
});

describe('promises', () => {
  it('names offers without a seat and trips over full', () => {
    const { fits } = planWith(1)([1, 2]);
    const plan = { fits, over: [{ day: 'Tue' as const, trip: 't', by: 1 }], trips: { t: 'Van 1' } };
    expect(brokenPromises([entry('e', { status: 'offered', child_name: 'Kid' })], plan)).toEqual([
      'Kid was offered Mon: no seat now.',
      'Tue, Van 1: 1 more enrolled child than seats.',
    ]);
    expect(brokenPromises([entry('e')], { ...plan, over: [] })).toEqual([]);

    // Not known yet is not the same as no seat.
    const days = fits.e?.days.map((day) => ({ ...day, problem: { reason: 'unknown' as const } }));
    const unknown = { fits: { e: { ...fits.e, days } }, over: [], trips: {} } as never;
    expect(brokenPromises([entry('e', { status: 'offered' })], unknown)).toEqual([]);
  });
});
