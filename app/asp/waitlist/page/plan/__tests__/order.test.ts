import type { EntryRow } from '../build';
import type { ChildFit, DayFit } from '../fits';
import { automaticOrder, fitLevel, withMoved } from '../order';

const seat = {
  child: '',
  day: 'Mon' as const,
  trip: 't',
  extra: 0,
  extraVan: false,
  back: 0,
  seatsLeft: 0,
  stops: [],
};
const yes: DayFit = { day: 'Mon', seat, alone: null, problem: null };
const extra: DayFit = { ...yes, seat: { ...seat, extraVan: true } };
const taken: DayFit = { day: 'Mon', seat: null, alone: seat, problem: { reason: 'seats' } };
const no = (reason: 'seats' | 'unknown'): DayFit => ({
  day: 'Tue',
  seat: null,
  alone: null,
  problem: { reason },
});
const childFit = (child: string, days: DayFit[], waitsForSchool = false): ChildFit => ({
  child,
  days,
  waitsForSchool,
});
const entry = (id: string, more: Partial<EntryRow> = {}): EntryRow => ({
  id,
  status: 'waiting',
  waitlisted_on: '2026-11-01',
  created_at: '2026-11-01T00:00:00Z',
  school_id: 's1',
  prospect_id: null,
  date_of_birth: null,
  intended_days: null,
  offered_on: null,
  manual_position: null,
  ...more,
});
const ids = (entries: EntryRow[]) => entries.map((e) => e.id);

describe('the order of the waitlist', () => {
  const fits = [
    childFit('none', [no('seats')]),
    childFit('unknown', [no('unknown')]),
    childFit('starts', [yes], true),
    childFit('taken', [taken]),
    childFit('extra', [extra]),
    childFit('some', [yes, no('seats')]),
    childFit('all', [yes]),
  ];
  const standing = (more: ChildFit[] = [], priority: string[] = []) => ({
    fits: new Map([...fits, ...more].map((f) => [f.child, f])),
    priority: new Set(priority),
  });

  it('names how well each child fits', () => {
    expect(fits.map(fitLevel)).toEqual([
      'none',
      'unknown',
      'starts',
      'taken',
      'extra',
      'some',
      'all',
    ]);
    // One day on a van that runs, one on an extra van: fits some days.
    expect(fitLevel(childFit('mixed', [yes, extra]))).toBe('some');
    // No school linked yet: not measured, rather than no room.
    expect(fitLevel(undefined)).toBe('unknown');
  });

  it('puts the best fit first, whoever was added first', () => {
    const entries = ['none', 'unknown', 'starts', 'taken', 'extra', 'some', 'all'].map((id, i) =>
      entry(id, { waitlisted_on: `2026-11-0${i + 1}` })
    );
    expect(ids(automaticOrder(entries, standing()))).toEqual([
      'all',
      'some',
      'extra',
      'taken',
      'starts',
      'unknown',
      'none',
    ]);
  });

  it('breaks ties by the fullest school, then siblings, then the oldest lead', () => {
    const entries = [
      entry('small', { school_id: 's2', waitlisted_on: '2026-01-01' }),
      entry('late', { waitlisted_on: '2026-12-01' }),
      entry('early', { waitlisted_on: '2026-10-01' }),
    ];
    const all = entries.map((e) => childFit(e.id, [yes]));
    expect(ids(automaticOrder(entries, standing(all)))).toEqual(['early', 'late', 'small']);
    expect(ids(automaticOrder(entries, standing(all, ['late'])))).toEqual([
      'late',
      'early',
      'small',
    ]);
  });

  it('holds moved families at their numbers and leaves out those not waiting', () => {
    const entries = [
      entry('a'),
      entry('b', { manual_position: 1 }),
      entry('c'),
      entry('d', { manual_position: 99 }),
      entry('e'),
      entry('gone', { status: 'offered' }),
    ];
    expect(ids(withMoved(automaticOrder(entries, standing())))).toEqual(['b', 'a', 'c', 'e', 'd']);
  });
});
