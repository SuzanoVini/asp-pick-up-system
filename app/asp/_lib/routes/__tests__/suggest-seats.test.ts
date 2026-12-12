import { suggestSeats } from '../suggest-seats';

const trip = (id: string, schools: string[], freeSeats: number[], boosters = 1) => ({
  id,
  vehicleName: `Van ${id}`,
  isEditable: true,
  boosterSeats: boosters,
  boosterRequiredCount: 0,
  stops: schools.map((schoolId) => ({ schoolId })),
  seats: [
    ...schools.map((_, index) => ({ seatNumber: index + 1, occupant: {} })),
    ...freeSeats.map((seatNumber) => ({ seatNumber, occupant: null })),
  ],
});

const child = (id: string, schoolId: string, needsBooster = false) => ({
  id,
  name: `Student ${id}`,
  schoolId,
  needsBooster,
});

describe('suggestSeats', () => {
  it('offers a free seat on the trip going to the most of that school', () => {
    const trips = [trip('A', ['one'], [3]), trip('B', ['one', 'one'], [4, 5])];
    expect(suggestSeats(trips, [child('x', 'one')])).toEqual([
      { studentId: 'x', name: 'Student x', routeId: 'B', tripName: 'Van B', seatNumber: 4 },
    ]);
  });

  it('offers each seat and booster once, and nothing where no trip goes', () => {
    const trips = [trip('A', ['one'], [2, 3], 1)];
    const children = [child('x', 'one', true), child('y', 'one', true), child('z', 'two')];
    expect(suggestSeats(trips, children).map((s) => [s.studentId, s.seatNumber])).toEqual([
      ['x', 2],
    ]);
  });

  it('leaves trips that cannot be edited alone', () => {
    const locked = { ...trip('A', ['one'], [2]), isEditable: false };
    expect(suggestSeats([locked], [child('x', 'one')])).toEqual([]);
  });
});
