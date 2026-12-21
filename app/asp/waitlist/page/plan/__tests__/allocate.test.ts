import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { allocate, type Child, type Place, type Setup } from '../allocate';
import type { Drive, Trip } from '../timetable';

const minutes: Record<string, number> = {
  'gym>riv': 10,
  'riv>gym': 10,
  'gym>new': 12,
  'new>gym': 12,
  'riv>new': 5,
  'new>riv': 5,
  'gym>far': 40,
  'far>gym': 40,
};
const drive: Drive = (from, to) => minutes[`${from}>${to}`] ?? null;
const margins = {
  classStart: 945,
  readyMinutes: 5,
  loadMinutesPerStop: 3,
  turnaroundMinutes: 5,
  maxWaitMinutes: 15,
};
const day = (): Trip[] => [
  {
    id: 'van1',
    vehicleId: 'v1',
    run: 1,
    seats: 6,
    boosterSeats: 1,
    visits: [{ place: 'riv', ready: 900, earliest: 900, children: 4, boosters: 0 }],
  },
  { id: 'van2', vehicleId: 'v2', run: 1, seats: 6, boosterSeats: 2, visits: [] },
];
const setup = (more: Partial<Setup> = {}): Setup => ({
  days: { Mon: day(), Wed: day() },
  drive,
  margins,
  minimum: 3,
  ...more,
});
const place = (key: string, served: boolean, ready = 900): Place => ({
  key,
  served,
  ready: { Mon: ready, Wed: ready },
});
let order = 0;
const child = (id: string, where: string, days: Weekday[], booster = false): Child => ({
  id,
  place: where,
  days,
  booster,
  order: order++,
});
const seatedAt = (result: ReturnType<typeof allocate>, where: string, children: Child[]) =>
  result.seats.filter((seat) => children.find((c) => c.id === seat.child)?.place === where);

describe('allocate', () => {
  it("seats a served school's child, starts a new school across days, and leaves one too far", () => {
    const children = [
      child('r1', 'riv', ['Mon']),
      child('n1', 'new', ['Mon']),
      child('n2', 'new', ['Mon']),
      child('n3', 'new', ['Wed']),
      child('f1', 'far', ['Mon']),
      child('f2', 'far', ['Mon']),
      child('f3', 'far', ['Mon']),
    ];
    const result = allocate(
      children,
      [place('riv', true), place('new', false, 905), place('far', false)],
      setup()
    );
    expect(seatedAt(result, 'riv', children).map((s) => s.child)).toEqual(['r1']);
    expect(
      seatedAt(result, 'new', children)
        .map((s) => `${s.child} ${s.day}`)
        .sort()
    ).toEqual(['n1 Mon', 'n2 Mon', 'n3 Wed']);
    // 40 minutes each way: back after class starts.
    expect(seatedAt(result, 'far', children)).toEqual([]);
  });

  it('does not start a new school below the minimum', () => {
    const children = [child('n1', 'new', ['Mon']), child('n2', 'new', ['Mon', 'Wed'])];
    expect(allocate(children, [place('new', false, 905)], setup()).seats).toEqual([]);
  });

  it('gives booster seats to children who need them, within both limits', () => {
    const children = [
      child('b1', 'riv', ['Mon'], true),
      child('b2', 'riv', ['Mon'], true),
      child('p1', 'riv', ['Mon']),
    ];
    const oneVan = setup({ days: { Mon: day().slice(0, 1) } });
    const seats = allocate(children, [place('riv', true)], oneVan).seats.map((s) => s.child);
    // Two seats are left on van1 and one booster seat: the older booster child and the plain seat.
    expect(seats.sort()).toEqual(['b1', 'p1']);
  });

  it('lists the drive times it is missing instead of guessing', () => {
    const children = [1, 2, 3].map((n) => child(`u${n}`, 'unmapped', ['Mon']));
    const result = allocate(children, [place('unmapped', false)], setup());
    expect(result.seats).toEqual([]);
    expect(result.unknown).toEqual(expect.arrayContaining([['gym', 'unmapped']]));
  });
});
