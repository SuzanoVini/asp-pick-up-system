import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

export type Weekday = (typeof WEEKDAYS)[number];

interface Van {
  kids_seats: number;
  is_active: boolean;
  is_automatic: boolean;
  is_walking: boolean;
}

interface Rider {
  student_id: string;
  start_date: string;
  end_date: string | null;
  contract_days: string[];
  drop_off_days: string[];
}

/**
 * Free seats each weekday: the seats of the vans every day starts with, less the children whose
 * schedule today has them picked up that weekday.
 * ponytail: an estimate — one trip per van, no calendar rules, no booster seats. Count trips from
 * recent route plans if it needs to be exact.
 */
export function freeSeats(vans: Van[], riders: Rider[], today: string): Record<Weekday, number> {
  const seats = vans
    .filter((van) => van.is_active && van.is_automatic && !van.is_walking)
    .reduce((sum, van) => sum + van.kids_seats, 0);
  const current = riders.filter(
    (rider) => rider.start_date <= today && (!rider.end_date || rider.end_date >= today)
  );
  const free = (day: Weekday) => {
    const riding = current.filter(
      (rider) => rider.contract_days.includes(day) && !rider.drop_off_days.includes(day)
    );
    // A child with two overlapping schedules still takes one seat.
    return seats - new Set(riding.map((rider) => rider.student_id)).size;
  };
  return Object.fromEntries(WEEKDAYS.map((day) => [day, free(day)])) as Record<Weekday, number>;
}
