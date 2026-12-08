import { FormerStudentList } from './page/FormerStudentList';
import { loadFormerStudents } from './page/page-data';

export default async function FormerStudentsPage() {
  const data = await loadFormerStudents();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Former Students</h1>
      <FormerStudentList {...data} />
    </div>
  );
}
