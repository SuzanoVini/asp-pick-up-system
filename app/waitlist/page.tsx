import { loadWaitlist } from './page/page-data';
import { WaitlistList } from './page/WaitlistList';

export default async function WaitlistPage() {
  const entries = await loadWaitlist();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Waitlist</h1>
      <WaitlistList entries={entries} />
    </div>
  );
}
