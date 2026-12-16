import { createHash } from 'node:crypto';
import type { ExportColumn, Settings } from '@/asp/_lib/settings/definitions';
import { formatTime } from '@/asp/_lib/utils/times';
import type { Seat } from './seat-template';

/** What one trip's PDF shows. Saved with each export, so it can be printed again unchanged. */
export interface RouteDocument {
  version: number;
  paperSize: Settings['paperSize'];
  /** The usual pickup time as printed. Any other is highlighted. */
  plainTime: string;
  title: string;
  vehicleRow: string[];
  header: string[];
  rows: string[][];
  /** Printed in the space beside the helper and driver. */
  notes: string;
}

export interface TripToPrint {
  date: string;
  vehicle: string | null;
  plate: string | null;
  isWalking: boolean;
  label: string | null;
  tripCount: number;
  driverName: string | null;
  helperName: string | null;
  notes?: string | null;
  boosterSeats: number;
  seats: Seat[];
}

type ExportSettings = Pick<
  Settings,
  | 'exportTitle'
  | 'exportFileName'
  | 'exportColumns'
  | 'exportEmptySeats'
  | 'paperSize'
  | 'plainTime'
>;

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });

/** Replaces {name} in a pattern with its value. */
function fill(pattern: string, values: Record<string, string>): string {
  return pattern
    .replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match)
    .replace(/\s+/g, ' ')
    .trim();
}

function placeholders(trip: TripToPrint) {
  const weekday = WEEKDAY.format(new Date(`${trip.date}T00:00:00Z`));
  return {
    trip: trip.label ?? '',
    vehicle: trip.vehicle ?? 'Unknown',
    driver: trip.driverName ?? 'Unknown',
    date: trip.date,
    weekday,
    WEEKDAY: weekday.toUpperCase(),
  };
}

const EMPTY_SEAT: NonNullable<Seat['occupant']> = {
  stopId: '',
  studentId: '',
  name: '',
  schoolName: '',
  schoolAddress: null,
  needsBooster: false,
  stopOrder: '',
  responsibleId: null,
  responsibleName: null,
  dismissalTime: null,
  notComing: null,
};

function cell(column: ExportColumn, seat: Seat): string {
  const child = seat.occupant ?? EMPTY_SEAT;
  const values: Record<ExportColumn, string> = {
    Seat: String(seat.seatNumber),
    Booster: child.needsBooster ? 'Yes' : '',
    Child: child.notComing ? `${child.name} - NOT ON THIS TRIP (${child.notComing})` : child.name,
    School: child.schoolName,
    Order: child.stopOrder,
    Responsible: child.responsibleName ?? '',
    'Pickup time': formatTime(child.dismissalTime),
    Address: child.schoolAddress ?? '',
  };
  return values[column];
}

/** A helper or driver row: the role first, and the name where children's names go. */
function staffRow(columns: readonly ExportColumn[], role: string, name: string | null) {
  const nameAt = Math.max(columns.indexOf('Child'), 1);
  return columns.map((_, index) => {
    if (index === 0) {
      return role;
    }
    return index === nameAt ? (name ?? '') : '';
  });
}

/**
 * The trip's notes, led by anyone seated who should not be on the route: the notes always print,
 * whichever columns the owner chose.
 */
function withNotComing(trip: TripToPrint): string {
  const flagged = trip.seats.flatMap((seat) =>
    seat.occupant?.notComing ? [`${seat.occupant.name} (${seat.occupant.notComing})`] : []
  );
  const warning = flagged.length ? `NOT ON THIS TRIP, do not pick up: ${flagged.join(', ')}` : '';
  return [warning, trip.notes ?? ''].filter(Boolean).join('\n');
}

export function buildRouteDocument(trip: TripToPrint, settings: ExportSettings): RouteDocument {
  const columns = settings.exportColumns;
  const seats = trip.seats.filter((seat) => settings.exportEmptySeats === 'yes' || seat.occupant);
  const boosters = trip.seats.filter((seat) => seat.occupant?.needsBooster).length;
  const values = placeholders(trip);
  const vehicleRow = trip.isWalking
    ? [values.vehicle]
    : [
        `Boosters required: ${boosters}`,
        values.vehicle,
        trip.plate ?? '',
        `Boosters in vehicle: ${trip.boosterSeats}`,
      ];
  return {
    version: 0,
    paperSize: settings.paperSize,
    plainTime: formatTime(settings.plainTime),
    title: fill(settings.exportTitle, values),
    vehicleRow,
    header: [...columns],
    notes: withNotComing(trip),
    rows: [
      ...seats.map((seat) => columns.map((column) => cell(column, seat))),
      staffRow(columns, 'HELPER', trip.helperName),
      staffRow(columns, 'DRIVER', trip.driverName),
    ],
  };
}

/** The file name, with the trip's name only when its vehicle makes several trips. */
export function buildFileName(trip: TripToPrint, pattern: string): string {
  const values = placeholders(trip);
  const trips = trip.tripCount > 1 && trip.label ? ` - ${trip.label}` : '';
  return `${fill(pattern, values)}${trips}`.replace(/[\\/:*?"<>|]/g, '-').concat('.pdf');
}

/** Identifies what a document shows, whatever its version. */
export function fingerprint(document: RouteDocument): string {
  const { version: _version, ...content } = document;
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}
