import type { ManagedStopRow } from './management-types';

export interface Seat {
  seatNumber: number;
  /** The child in it, or null when empty. */
  occupant: {
    stopId: string;
    studentId: string;
    name: string;
    schoolName: string;
    schoolAddress: string | null;
    needsBooster: boolean;
    stopOrder: string;
    responsibleId: string | null;
    responsibleName: string | null;
    dismissalTime: string | null;
    /** Why this child should not be on the route today, or null. */
    notComing: string | null;
  } | null;
}

type SeatedStop = Pick<
  ManagedStopRow,
  | 'id'
  | 'student_id'
  | 'seat_number'
  | 'student_name_snapshot'
  | 'school_name_snapshot'
  | 'school_address_snapshot'
  | 'needs_booster'
  | 'stop_order'
  | 'responsible_staff_id'
  | 'responsible_staff_name_snapshot'
  | 'dismissal_time_snapshot'
>;

function toOccupant(stop: SeatedStop, notComing: string | null): Seat['occupant'] {
  return {
    stopId: stop.id,
    studentId: stop.student_id,
    name: stop.student_name_snapshot,
    schoolName: stop.school_name_snapshot,
    schoolAddress: stop.school_address_snapshot,
    needsBooster: stop.needs_booster,
    stopOrder: stop.stop_order ?? '',
    responsibleId: stop.responsible_staff_id,
    responsibleName: stop.responsible_staff_name_snapshot,
    dismissalTime: stop.dismissal_time_snapshot,
    notComing,
  };
}

/** One row per seat, empty or not. Every seated child gets a row, even beyond the vehicle's seats. */
export function buildSeatTemplate(
  kidsSeats: number,
  stops: readonly SeatedStop[],
  notComing: ReadonlyMap<string, string> = new Map()
): Seat[] {
  const bySeat = new Map(stops.map((stop) => [stop.seat_number, stop]));
  const length = Math.max(kidsSeats, ...bySeat.keys());
  return Array.from({ length }, (_, index) => {
    const stop = bySeat.get(index + 1);
    const occupant = stop ? toOccupant(stop, notComing.get(stop.student_id) ?? null) : null;
    return { seatNumber: index + 1, occupant };
  });
}
