interface EmptySeatProps {
  editable: boolean;
  onSearch: ((query: string) => void) | undefined;
}

export function EmptySeat({ editable, onSearch }: EmptySeatProps) {
  if (!editable) {
    return <span className="flex-1 text-[var(--color-muted)]">—</span>;
  }
  return (
    <input
      className="flex-1 border-none bg-transparent text-xs outline-none"
      placeholder="Drop, click, or type to assign…"
      // stopPropagation: clicking into the field to type must not be
      // swallowed by the row's click-to-assign handler.
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => onSearch?.(event.target.value)}
    />
  );
}

interface SeatSearchResultsProps {
  results: { id: string; name: string; subtitle?: string }[];
  onSelect: ((id: string) => void) | undefined;
}

export function SeatSearchResults({ results, onSelect }: SeatSearchResultsProps) {
  return (
    <ul className="absolute top-full left-0 z-10 mt-1 rounded border bg-white shadow">
      {results.map((result) => (
        <li key={result.id}>
          <button type="button" onClick={() => onSelect?.(result.id)}>
            {result.name} {result.subtitle}
          </button>
        </li>
      ))}
    </ul>
  );
}
