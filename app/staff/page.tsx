import { loadStaff } from './page/page-data';
import { StaffList } from './page/StaffList';

export default async function StaffPage() {
  const staff = await loadStaff();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Staff</h1>
      <StaffList staffMembers={staff} />
    </div>
  );
}
