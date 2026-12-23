import { YearDates } from '@/asp/_components/layout/YearDates';
import { YearSwitch } from '@/asp/_components/layout/YearSwitch';
import { OpeningList } from './page/OpeningList';
import { loadOpening } from './page/page-data';

interface PageProps {
  searchParams: Promise<{ year?: string }>;
}

export default async function OpeningPage({ searchParams }: PageProps) {
  const data = await loadOpening((await searchParams).year);
  return (
    <div>
      <h1 className="mb-6 page-title">Year Opening</h1>
      <YearSwitch choice={data.choice} path="/asp/opening" />
      <OpeningList key={data.choice.year.id} {...data} />
      <YearDates choice={{ ...data.choice, years: [data.choice.year] }} />
    </div>
  );
}
