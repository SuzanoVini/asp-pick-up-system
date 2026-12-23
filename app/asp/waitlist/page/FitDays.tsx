import { format, parseISO } from 'date-fns';
import { clock, problemText } from './plan/fit-text';
import type { ChildFit } from './plan/fits';
import type { FitLevel } from './plan/order';
import { daysWithSeat, type Later } from './plan/outlook';

export const FIT_LABELS: Record<FitLevel, { label: string; style: string }> = {
  all: { label: 'Fits every day', style: 'text-green-800' },
  some: { label: 'Fits some days', style: 'text-amber-800' },
  extra: { label: 'Needs an extra van', style: 'text-amber-800' },
  taken: { label: 'Fits, but seats go to families ahead', style: 'text-amber-800' },
  starts: { label: 'Fits once the school starts', style: 'text-[var(--navy)]' },
  unknown: { label: "Can't tell yet", style: 'text-[var(--muted)]' },
  none: { label: 'No room', style: 'text-red-800' },
};

/** What would make room, for a family short of a seat. */
export function laterText(later: Later): string {
  const days = daysWithSeat(later.fit);
  const which = days.length === later.fit.days.length ? '' : ` on ${days.join(', ')}`;
  switch (later.kind) {
    case 'opens':
      return `Seat opens${which} after ${format(parseISO(later.after), 'MMM d')}`;
    case 'swap':
      return `Fits${which} in exchange for the seat they have`;
    default:
      return `Fits${which} if someone doesn't renew`;
  }
}

/** One mark per day asked for: filled where there is a seat, outlined where there isn't. */
export function DayMarks({ fit, days }: { fit: ChildFit | null; days: string[] }) {
  const byDay = new Map(fit?.days.map((day) => [day.day as string, day]));
  return (
    <span className="flex gap-1">
      {(fit ? fit.days.map((day) => day.day) : days).map((day) => {
        const seat = byDay.get(day)?.seat;
        const style = seat
          ? fit?.waitsForSchool
            ? 'border-[var(--navy-100)] bg-[var(--navy-50)] text-[var(--navy-ink)]'
            : 'border-green-200 bg-green-50 text-green-800'
          : 'border-[var(--control-border)] text-[var(--muted)]';
        return (
          <span key={day} className={`rounded border px-1.5 text-xs ${style}`}>
            {day}
            <span className="sr-only">{seat ? ': seat found' : ': no seat'}</span>
          </span>
        );
      })}
    </span>
  );
}

interface FitTableProps {
  fit: ChildFit;
  trips: Record<string, string>;
  /** The latest a van may be back, minutes after midnight. */
  deadline: number;
  schoolName: (key: string) => string;
}

/** Day by day: the van and trip with a seat for the child, with its numbers, or why none has. */
export function FitTable({ fit, trips, deadline, schoolName }: FitTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="text-sm">
        <thead>
          <tr>
            {['Day', 'Van and stops', 'Extra time out', 'Back at the gym', 'Seats left after'].map(
              (label) => (
                <th key={label} className="py-2 pr-4">
                  {label}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody>
          {fit.days
            .map((day) => ({ ...day, ride: day.seat ?? day.alone }))
            .map((day) => (
              <tr key={day.day} className="align-top">
                <td className="py-2 pr-4 font-medium">{day.day}</td>
                {day.ride ? (
                  <>
                    <td className="py-2 pr-4">
                      {trips[day.ride.trip] ?? 'Trip'}
                      <p className="text-xs text-[var(--muted)]">
                        {day.ride.stops.map(schoolName).join(', then ')}
                      </p>
                      {!day.seat && <p className="text-xs text-amber-800">{problemText(day)}</p>}
                    </td>
                    <td className="py-2 pr-4">
                      {day.ride.extra > 0 ? `${Math.ceil(day.ride.extra)} min` : 'None'}
                    </td>
                    <td className="py-2 pr-4">
                      {clock(day.ride.back)}
                      <p className="text-xs text-[var(--muted)]">
                        Limit {clock(deadline)}
                        {day.ride.back > deadline && ' (already later today)'}
                      </p>
                    </td>
                    <td className="py-2 pr-4">{day.ride.seatsLeft}</td>
                  </>
                ) : (
                  <td colSpan={4} className="py-2 pr-4 text-[var(--muted)]">
                    {problemText(day)}
                  </td>
                )}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
