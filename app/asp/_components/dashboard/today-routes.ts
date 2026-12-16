interface Seat {
  student_id: string;
  seat_number: number;
  student_name_snapshot: string;
  school_name_snapshot: string;
  dismissal_time_snapshot: string | null;
  asp_routes: {
    id: string;
    run_number: number;
    vehicle_name_snapshot: string | null;
    trip_label: string | null;
    driver_name_snapshot: string | null;
    helper_name_snapshot: string | null;
  };
}

export interface TripSummary {
  id: string;
  name: string;
  driver: string | null;
  helper: string | null;
  /** Schools in the order the trip reaches them, each with its children and time. */
  stops: {
    school: string;
    time: string | null;
    children: string[];
    /** Seated but should not be on the route, with why. */
    notComing: { name: string; reason: string }[];
  }[];
}

/** Each trip of the day, its staff, and the schools it collects from, in seat order. */
export function summarizeTrips(
  seats: readonly Seat[],
  notComing: ReadonlyMap<string, string> = new Map()
): TripSummary[] {
  const trips = new Map<string, TripSummary & { run: number }>();
  const sorted = [...seats].sort((a, b) => a.seat_number - b.seat_number);
  for (const seat of sorted) {
    const route = seat.asp_routes;
    let trip = trips.get(route.id);
    if (!trip) {
      trip = {
        id: route.id,
        run: route.run_number,
        name: [route.vehicle_name_snapshot ?? 'No vehicle', route.trip_label]
          .filter(Boolean)
          .join(' '),
        driver: route.driver_name_snapshot,
        helper: route.helper_name_snapshot,
        stops: [],
      };
      trips.set(route.id, trip);
    }
    const time = seat.dismissal_time_snapshot;
    let stop = trip.stops.find((s) => s.school === seat.school_name_snapshot && s.time === time);
    if (!stop) {
      stop = { school: seat.school_name_snapshot, time, children: [], notComing: [] };
      trip.stops.push(stop);
    }
    const reason = notComing.get(seat.student_id);
    if (reason) {
      stop.notComing.push({ name: seat.student_name_snapshot, reason });
    } else {
      stop.children.push(seat.student_name_snapshot);
    }
  }
  return [...trips.values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.run - b.run)
    .map(({ run: _run, ...trip }) => trip);
}
