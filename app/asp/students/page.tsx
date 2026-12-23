import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadStudents } from './page/page-data';
import { StudentList } from './page/StudentList';

interface PageProps {
  /** A child to open for editing. */
  searchParams: Promise<{ child?: string }>;
}

export default async function StudentsPage({ searchParams }: PageProps) {
  const [data, { child }] = await Promise.all([loadStudents(), searchParams]);

  return (
    <div>
      <PageTitle title="Students" scope="students" />
      <StudentList {...data} openChild={child} />
    </div>
  );
}
