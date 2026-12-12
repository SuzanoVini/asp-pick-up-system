import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadSettings } from '@/asp/_lib/settings/load';
import { loadStaff } from './page/page-data';
import { StaffList } from './page/StaffList';

export default async function StaffPage() {
  const [staff, settings] = await Promise.all([loadStaff(), loadSettings()]);
  const otherRoles = settings.otherStaffRoles.split(',').map((role) => role.trim().toLowerCase());

  return (
    <div>
      <PageTitle title="Staff" scope="staff" />
      <StaffList staffMembers={staff} roles={['driver', 'helper', ...otherRoles.filter(Boolean)]} />
    </div>
  );
}
