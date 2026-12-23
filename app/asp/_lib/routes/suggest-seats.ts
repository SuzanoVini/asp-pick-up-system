interface Trip {
  id: string;
  vehicleId?: string;
  vehicleName: string;
  isEditable: boolean;
  boosterSeats: number;
  boosterRequiredCount: number;
  stops: { schoolId: string }[];
  seats: { seatNumber: number; occupant: unknown }[];
}

interface Child {
  id: string;
  name: string;
  schoolId: string;
  needsBooster: boolean;
  /** The van they last rode to this school: worth a seat even when it goes nowhere yet. */
  usualVehicle?: string | null;
}

export interface SeatSuggestion {
  studentId: string;
  name: string;
  routeId: string;
  tripName: string;
  seatNumber: number;
}

/**
 * For each child still to seat, a free seat on a trip already going to their school, with a booster
 * to spare if they need one. Each seat is offered once. The owner decides.
 */
export function suggestSeats(trips: readonly Trip[], children: readonly Child[]): SeatSuggestion[] {
  const free = new Map(
    trips.map((trip) => [
      trip.id,
      trip.seats.filter((seat) => !seat.occupant).map((seat) => seat.seatNumber),
    ])
  );
  const boosters = new Map(
    trips.map((trip) => [trip.id, trip.boosterSeats - trip.boosterRequiredCount])
  );
  const suggestions: SeatSuggestion[] = [];
  for (const child of children) {
    const trip = trips
      .filter((candidate) => candidate.isEditable && (free.get(candidate.id)?.length ?? 0) > 0)
      .filter((candidate) => !child.needsBooster || (boosters.get(candidate.id) ?? 0) > 0)
      .map((candidate) => ({
        candidate,
        sameSchool: candidate.stops.filter((stop) => stop.schoolId === child.schoolId).length,
      }))
      .filter(
        ({ candidate, sameSchool }) =>
          sameSchool > 0 || (child.usualVehicle && candidate.vehicleId === child.usualVehicle)
      )
      .sort((a, b) => b.sameSchool - a.sameSchool)[0]?.candidate;
    const seatNumber = trip ? free.get(trip.id)?.shift() : undefined;
    if (trip && seatNumber !== undefined) {
      if (child.needsBooster) {
        boosters.set(trip.id, (boosters.get(trip.id) ?? 0) - 1);
      }
      suggestions.push({
        studentId: child.id,
        name: child.name,
        routeId: trip.id,
        tripName: trip.vehicleName,
        seatNumber,
      });
    }
  }
  return suggestions;
}
