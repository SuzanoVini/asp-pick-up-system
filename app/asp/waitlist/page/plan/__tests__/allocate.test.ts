import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { allocate } from '../allocate';
import type { Drive, Trip } from '../timetable';
import type { Child, Place, Setup } from '../trips';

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
    idle: false,
    visits: [{ place: 'riv', ready: 900, earliest: 900, children: 4, boosters: 0 }],
  },
  { id: 'van2', vehicleId: 'v2', run: 1, seats: 6, boosterSeats: 2, idle: true, visits: [] },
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
  enrolled: 0,
  ready: { Mon: ready, Wed: ready, Fri: ready },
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

  const oneVan = (more: Partial<Setup> = {}) =>
    setup({ days: { Mon: day().slice(0, 1) }, ...more });
  const fitOf = (result: ReturnType<typeof allocate>, id: string) =>
    result.fits.find((fit) => fit.child === id);

  it('gives the children who go ahead their seats before the rest', () => {
    // Two seats left on the only van, three children older than the one moved up.
    const children = ['a', 'b', 'c', 'up'].map((id) => child(id, 'riv', ['Mon']));
    const seats = allocate(children, [place('riv', true)], oneVan({ first: ['up'] })).seats;
    expect(seats.map((s) => s.child)).toEqual(['up', 'a']);
  });

  it('starts no new school below the minimum, even for a child who goes ahead', () => {
    const result = allocate([child('n1', 'new', ['Mon'])], [place('new', false, 905)], {
      ...setup(),
      first: ['n1'],
    });
    expect(result.seats).toEqual([]);
    // But it says the seat is there once the school starts.
    expect(fitOf(result, 'n1')).toMatchObject({
      waitsForSchool: true,
      days: [{ day: 'Mon', problem: null, seat: { stops: ['riv', 'new'] } }],
    });
  });

  it('shows the numbers behind a seat', () => {
    const result = allocate([child('n1', 'new', ['Mon'])], [place('new', true, 905)], oneVan());
    // 3:00 at riv, load 3, 5 to new (3:08), load 3, 12 back: 3:23. Without it: back at 3:13.
    expect(fitOf(result, 'n1')?.days[0]?.seat).toMatchObject({
      trip: 'van1',
      back: 923,
      extra: 10,
      seatsLeft: 1,
    });
  });

  it('says for each day why a child has no seat', () => {
    const riv = ['a', 'b', 'c'].map((id) => child(id, 'riv', ['Mon', 'Fri']));
    const noTime = { key: 'quiet', served: true, enrolled: 0, ready: {} };
    const result = allocate(
      [...riv, child('f', 'far', ['Mon']), child('q', 'quiet', ['Mon'])],
      [place('riv', true), place('far', true), noTime],
      setup({ days: { Mon: day().slice(0, 1) } })
    );
    const reasons = (id: string) => fitOf(result, id)?.days.map((d) => d.problem?.reason ?? null);
    expect(reasons('a')).toEqual([null, 'no-route']);
    expect(reasons('c')).toEqual(['seats', 'no-route']);
    expect(reasons('q')).toEqual(['no-time']);
    const alone = allocate(
      [child('f', 'far', ['Mon'])],
      [place('far', true)],
      setup({ days: { Mon: day().slice(1) } })
    );
    // The empty van: 3:00 at far, load 3, 40 back: 3:43, 3 minutes past the 3:40 limit.
    expect(alone.fits[0]?.days[0]?.problem).toEqual({ reason: 'late', by: 3, atLeast: false });
  });

  it('tells a missing birth date from a booster seat that is really gone', () => {
    const noBooster = day()
      .slice(0, 1)
      .map((trip) => ({ ...trip, boosterSeats: 0 }));
    const children = [
      child('known', 'riv', ['Mon'], true),
      { ...child('unsure', 'riv', ['Mon'], true), boosterUnknown: true },
    ];
    const result = allocate(children, [place('riv', true)], setup({ days: { Mon: noBooster } }));
    expect(fitOf(result, 'known')?.days[0]?.problem).toEqual({ reason: 'booster' });
    expect(fitOf(result, 'unsure')?.days[0]?.problem).toEqual({ reason: 'birth-date' });
  });

  it('signs up two families with a day each rather than one with both', () => {
    const one = day()
      .slice(0, 1)
      .map((trip) => ({ ...trip, seats: 5 }));
    const children = [
      child('both', 'riv', ['Mon', 'Wed']),
      child('mon', 'riv', ['Mon']),
      child('wed', 'riv', ['Wed']),
    ];
    const result = allocate(
      children,
      [place('riv', true)],
      setup({ days: { Mon: one, Wed: one.map((trip) => ({ ...trip, id: 'van1w' })) } })
    );
    expect(result.seats.map((seat) => seat.child).sort()).toEqual(['mon', 'wed']);
    // The other still learns there is room, if those two weren't ahead.
    expect(fitOf(result, 'both')?.days.map((d) => d.alone?.trip)).toEqual(['van1', 'van1w']);
  });

  it('fills the vans that run before sending out another', () => {
    const children = ['a', 'b', 'c'].map((id) => child(id, 'riv', ['Mon']));
    const { seats } = allocate(children, [place('riv', true)], setup({ days: { Mon: day() } }));
    expect(seats.map((seat) => [seat.child, seat.extraVan])).toEqual([
      ['a', false],
      ['b', false],
      ['c', true],
    ]);
  });
});
