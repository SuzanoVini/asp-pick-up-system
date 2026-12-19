import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadWaitlist } from './page/page-data';
import { WaitlistList } from './page/WaitlistList';

export default async function WaitlistPage() {
  const data = await loadWaitlist();

  return (
    <div>
      <PageTitle title="Waitlist" scope="waitlist" />
      <WaitlistList {...data} />
    </div>
  );
}
