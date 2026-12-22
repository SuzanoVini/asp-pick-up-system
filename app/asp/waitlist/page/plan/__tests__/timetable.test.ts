import { checkVanDay, type Drive, GYM, type Margins, type Trip } from '../timetable';

const margins: Margins = {
  classStart: 945, // 3:45 pm
  readyMinutes: 5,
  loadMinutesPerStop: 3,
  turnaroundMinutes: 5,
  maxWaitMinutes: 15,
};
const minutes: Record<string, number> = { 'gym>a': 10, 'a>b': 6, 'b>gym': 12, 'a>gym': 10 };
const drive: Drive = (from, to) => minutes[`${from}>${to}`] ?? null;
const visit = (place: string, ready: number) => ({
  place,
  ready,
  earliest: ready,
  children: 2,
  boosters: 0,
});
const trip = (run: number, visits: Trip['visits']): Trip => ({
  id: `t${run}`,
  vehicleId: 'van',
  run,
  seats: 8,
  boosterSeats: 2,
  visits,
});

describe('checkVanDay', () => {
  it('times a trip from the first dismissal back to the gym', () => {
    // 3:00 at a, load 3, 6 to b (3:09, b out at 3:05), load 3, 12 back: 3:24.
    expect(checkVanDay([trip(1, [visit('a', 900), visit('b', 905)])], drive, margins)).toEqual({
      ok: true,
      trips: [{ id: 't1', depart: 890, back: 924 }],
    });
  });

  it('fails a trip back too late to get ready for class', () => {
    // b let out at 3:30: back at 3:45, but they must be in by 3:40 to get ready.
    const late = checkVanDay([trip(1, [visit('a', 900), visit('b', 930)])], drive, margins);
    expect(late).toEqual({ ok: false, reason: 'late', by: 5, atLeast: false });
  });

  it('fails a child waiting too long after dismissal', () => {
    // b is let out at 2:45 but the van, starting at a at 3:00, only gets there at 3:09.
    const wait = checkVanDay([trip(1, [visit('a', 900), visit('b', 885)])], drive, margins);
    expect(wait).toEqual({ ok: false, reason: 'wait', by: 9, atLeast: false });
  });

  it('starts a second trip after the first is back plus the turnaround', () => {
    // First trip back at 3:13, out again 3:18, at a 3:28, back 3:41: too late for 3:40.
    const second = checkVanDay(
      [trip(2, [visit('a', 925)]), trip(1, [visit('a', 900)])],
      drive,
      margins
    );
    expect(second).toEqual({ ok: false, reason: 'late', by: 1, atLeast: false });
  });

  it('says which drive times are missing instead of guessing', () => {
    expect(checkVanDay([trip(1, [visit('c', 900)])], drive, margins)).toEqual({
      ok: false,
      reason: 'unknown',
      missing: [
        [GYM, 'c'],
        ['c', GYM],
      ],
    });
  });

  it('needs no lookup when the day fails even with nothing to drive', () => {
    // Let out at 3:41: past the 3:40 limit however close the school is.
    expect(checkVanDay([trip(1, [visit('c', 941)])], drive, margins)).toEqual({
      ok: false,
      reason: 'late',
      by: 4,
      atLeast: true,
    });
  });
});
