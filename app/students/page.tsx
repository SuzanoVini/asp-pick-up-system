import { loadStudents } from './page/page-data';
import { StudentList } from './page/StudentList';

export default async function StudentsPage() {
  const data = await loadStudents();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Students</h1>
      <StudentList {...data} />
    </div>
  );
}
