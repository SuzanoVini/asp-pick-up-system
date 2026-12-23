import Link from 'next/link';
import type { YearChoice } from '@/asp/_lib/services/school-year';
import { yearName } from '@/asp/_lib/utils/school-year';

interface YearSwitchProps {
  choice: YearChoice;
  /** The page it is on, such as /asp/students. */
  path: string;
}

/** Chooses the school year a planning screen shows. The day screens follow their date instead. */
export function YearSwitch({ choice, path }: YearSwitchProps) {
  const { years, year, current, today, isPast } = choice;
  return (
    <div className="mb-5">
      <nav aria-label="School year" className="flex flex-wrap gap-1.5">
        {years.map((item) => (
          <Link
            key={item.id}
            href={item.id === current.id ? path : `${path}?year=${item.starts_on.slice(0, 4)}`}
            aria-current={item.id === year.id ? 'page' : undefined}
            className={`num rounded-full border px-3 py-1 text-sm ${
              item.id === year.id
                ? 'border-[var(--navy)] bg-[var(--navy)] text-white'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--hover)]'
            }`}
          >
            {yearName(item)}
          </Link>
        ))}
      </nav>
      {year.starts_on > today && year.id !== current.id && (
        <p className="mt-3 rounded-md bg-[var(--navy-50)] px-3 py-2 text-sm text-[var(--navy-ink)]">
          You&apos;re planning {yearName(year)}. Today&apos;s routes don&apos;t change.
        </p>
      )}
      {isPast && (
        <p className="mt-3 rounded-md bg-[var(--hover)] px-3 py-2 text-sm">
          {yearName(year)} is over, so it can only be read.
        </p>
      )}
    </div>
  );
}
