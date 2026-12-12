import { redirect } from 'next/navigation';
import { currentUserRole } from '@/asp/_lib/security/authorization';
import { AspFrame, nonOwnerHref } from '@/asp-host';

/** The pick-up section is for owners. The database enforces this too; this keeps others out of the screens. */
export default async function AspLayout({ children }: { children: React.ReactNode }) {
  const role = await currentUserRole();
  if (!role) {
    redirect('/login');
  }
  if (role !== 'owner') {
    redirect(nonOwnerHref);
  }
  return <AspFrame>{children}</AspFrame>;
}
