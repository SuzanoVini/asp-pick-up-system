import { assignStudent } from '@/asp/_actions/route-seats';
import type { SeatSuggestion } from '@/asp/_lib/routes/suggest-seats';
import type { RunEdit } from '../useEdit';

interface SuggestionsProps {
  suggestions: SeatSuggestion[];
  run: RunEdit;
}

const buttonClass = 'rounded border border-gray-300 bg-white px-2 py-0.5 text-xs hover:bg-gray-50';

/** Free seats on trips already going to a child's school. Nothing is seated until accepted. */
export function Suggestions({ suggestions, run }: SuggestionsProps) {
  if (suggestions.length === 0) {
    return null;
  }
  const seat = ({ routeId, studentId, seatNumber }: SeatSuggestion) =>
    assignStudent({ routeId, studentId, seatNumber });
  const seatAll = async () => {
    for (const suggestion of suggestions) {
      const result = await seat(suggestion);
      if (result.error) {
        return result;
      }
    }
    return {};
  };

  return (
    <div className="space-y-1 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-blue-900">Suggested seats</p>
        <button type="button" className={buttonClass} onClick={() => run(seatAll)}>
          Accept all
        </button>
      </div>
      {suggestions.map((suggestion) => (
        <div key={suggestion.studentId} className="flex items-center gap-2">
          <span>
            {suggestion.name} to {suggestion.tripName}, seat {suggestion.seatNumber}
          </span>
          <button type="button" className={buttonClass} onClick={() => run(() => seat(suggestion))}>
            Accept
          </button>
        </div>
      ))}
    </div>
  );
}
