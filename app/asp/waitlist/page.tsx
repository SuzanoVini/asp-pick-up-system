import { YearSwitch } from '@/asp/_components/layout/YearSwitch';
import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadWaitlist } from './page/page-data';
import { WaitlistList } from './page/WaitlistList';

interface PageProps {
  searchParams: Promise<{ year?: string }>;
}

export default async function WaitlistPage({ searchParams }: PageProps) {
  const data = await loadWaitlist((await searchParams).year);

  return (
    <div>
      <PageTitle title="Waitlist" scope="waitlist" />
      <YearSwitch choice={data.choice} path="/asp/waitlist" />
      <WaitlistList key={data.year} {...data} />
    </div>
  );
}
