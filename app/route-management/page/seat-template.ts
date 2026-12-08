export interface SeatTemplateStop {
  id: string;
  seat_number: number;
  student_name_snapshot: string;
  school_name_snapshot: string;
  needs_booster: boolean;
  order_index: number;
  responsible_staff_id: string | null;
  responsible_staff_name_snapshot: string | null;
  dismissal_time_snapshot: string | null;
  school_address_snapshot: string | null;
}

export interface SeatTemplateVehicle {
  id: string;
  kids_seats: number;
  booster_seats: number;
  license_plate: string | null;
  name: string;
}

export interface StudentSeatRow {
  kind: 'student';
  seatNumber: number;
  stopId: string | null;
  occupantName: string | null;
  schoolName: string | null;
  needsBooster: boolean;
  orderIndex: number | null;
  responsibleStaffId: string | null;
  responsibleStaffName: string | null;
  dismissalTime: string | null;
  schoolAddress: string | null;
}

export interface StaffSeatRow {
  kind: 'helper' | 'driver';
  seatNumber: null;
  occupantStaffName: string | null;
}

export type SeatRow = StudentSeatRow | StaffSeatRow;

const EMPTY_SEAT = {
  stopId: null,
  occupantName: null,
  schoolName: null,
  needsBooster: false,
  orderIndex: null,
  responsibleStaffId: null,
  responsibleStaffName: null,
  dismissalTime: null,
  schoolAddress: null,
};

function toStudentRow(seatNumber: number, stop: SeatTemplateStop | undefined): StudentSeatRow {
  if (!stop) {
    return { kind: 'student', seatNumber, ...EMPTY_SEAT };
  }
  return {
    kind: 'student',
    seatNumber,
    stopId: stop.id,
    occupantName: stop.student_name_snapshot,
    schoolName: stop.school_name_snapshot,
    needsBooster: stop.needs_booster,
    orderIndex: stop.order_index,
    responsibleStaffId: stop.responsible_staff_id,
    responsibleStaffName: stop.responsible_staff_name_snapshot,
    dismissalTime: stop.dismissal_time_snapshot,
    schoolAddress: stop.school_address_snapshot,
  };
}

/**
 * Builds a lane's fixed row layout: one row per kid seat on the vehicle, then
 * the helper and driver rows. Seats are stable slots, so an unoccupied seat
 * renders as an empty row rather than being skipped.
 */
export function buildSeatTemplate(params: {
  vehicle: SeatTemplateVehicle;
  stops: SeatTemplateStop[];
  driverStaffName: string | null;
  helperStaffName: string | null;
}): SeatRow[] {
  const { vehicle, stops, driverStaffName, helperStaffName } = params;
  const stopsBySeat = new Map(stops.map((stop) => [stop.seat_number, stop]));

  const studentRows = Array.from({ length: vehicle.kids_seats }, (_, index) =>
    toStudentRow(index + 1, stopsBySeat.get(index + 1))
  );

  return [
    ...studentRows,
    { kind: 'helper', seatNumber: null, occupantStaffName: helperStaffName },
    { kind: 'driver', seatNumber: null, occupantStaffName: driverStaffName },
  ];
}
