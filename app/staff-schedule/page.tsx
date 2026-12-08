import { loadStaffSchedule } from './page/page-data';
import { StaffScheduleGrid } from './page/StaffScheduleGrid';

export default async function StaffSchedulePage() {
  const data = await loadStaffSchedule();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Staff Schedule</h1>
      <StaffScheduleGrid {...data} />
    </div>
  );
}
