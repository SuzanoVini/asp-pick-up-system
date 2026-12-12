import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadStaffSchedule } from './page/page-data';
import { StaffScheduleGrid } from './page/StaffScheduleGrid';
import { WeekControls } from './page/WeekControls';

interface PageProps {
  searchParams: Promise<{ week?: string }>;
}

export default async function StaffSchedulePage({ searchParams }: PageProps) {
  const { monday, dates, staff } = await loadStaffSchedule((await searchParams).week);

  return (
    <div>
      <PageTitle title="Staff Schedule" scope="staff" />
      <WeekControls monday={monday} dates={dates} staffIds={staff.map((member) => member.id)} />
      <StaffScheduleGrid dates={dates} staff={staff} />
    </div>
  );
}
