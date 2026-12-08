import { EnrollmentList } from './page/EnrollmentList';
import { loadEnrollments } from './page/page-data';

export default async function EnrollmentsPage() {
  const data = await loadEnrollments();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Enrollments</h1>
      <EnrollmentList {...data} />
    </div>
  );
}
