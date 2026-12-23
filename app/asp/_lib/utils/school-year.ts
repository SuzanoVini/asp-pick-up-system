interface Year {
  id: string;
  starts_on: string;
  ends_on: string;
}

/** The year a date falls in; none in July and August. */
export const yearOn = <Y extends { starts_on: string; ends_on: string }>(
  years: readonly Y[],
  date: string
) => years.find((year) => year.starts_on <= date && date <= year.ends_on);

/** 2026-27. */
export const yearName = ({ starts_on, ends_on }: Pick<Year, 'starts_on' | 'ends_on'>) =>
  `${starts_on.slice(0, 4)}-${ends_on.slice(2, 4)}`;

/**
 * The year a planning screen is about: the one in the page's address, else the one being worked in,
 * which is today's, or in the summer the one about to start.
 */
export function chooseYear<Y extends Year>(years: readonly Y[], today: string, asked?: string) {
  const current = years.find((year) => year.ends_on >= today) ?? years.at(-1);
  const year = years.find((item) => item.starts_on.slice(0, 4) === asked) ?? current;
  if (!(year && current)) {
    throw new Error('No school year has been set up');
  }
  return {
    year,
    current,
    next: years.find((item) => item.starts_on > current.ends_on) ?? null,
    /** The year running today; none in the summer. */
    running: yearOn(years, today) ?? null,
    isPast: year.ends_on < today,
  };
}
