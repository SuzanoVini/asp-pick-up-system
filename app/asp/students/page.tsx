import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadStudents } from './page/page-data';
import { StudentList } from './page/StudentList';

export default async function StudentsPage() {
  const data = await loadStudents();

  return (
    <div>
      <PageTitle title="Students" scope="students" />
      <StudentList {...data} />
    </div>
  );
}
