import { YearSwitch } from '@/asp/_components/layout/YearSwitch';
import { loadRenewals } from './page/page-data';
import { RenewalList } from './page/RenewalList';
import { StartYear } from './page/StartYear';

interface PageProps {
  searchParams: Promise<{ year?: string }>;
}

export default async function RenewalsPage({ searchParams }: PageProps) {
  const { choice, ...data } = await loadRenewals((await searchParams).year);
  const { year, isPast } = choice;
  return (
    <div>
      <h1 className="mb-6 page-title">Renewals</h1>
      <YearSwitch choice={choice} path="/asp/renewals" />
      {!(year.renewals_opened_on || isPast) && year.starts_on > data.today && (
        <StartYear year={data.year} toAsk={data.toAsk} today={data.today} />
      )}
      {(year.renewals_opened_on || data.rows.length > 0) && (
        <RenewalList key={year.id} {...data} isPast={isPast} />
      )}
      {!year.renewals_opened_on && year.starts_on <= data.today && data.rows.length === 0 && (
        <p className="text-sm text-[var(--muted)]">Nobody was asked about {data.year.name}.</p>
      )}
    </div>
  );
}
