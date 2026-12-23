import { YearSwitch } from '@/asp/_components/layout/YearSwitch';
import { EnrollmentList } from './page/EnrollmentList';
import { loadEnrollments } from './page/page-data';

interface PageProps {
  searchParams: Promise<{ year?: string }>;
}

export default async function EnrollmentsPage({ searchParams }: PageProps) {
  const { choice, ...data } = await loadEnrollments((await searchParams).year);

  return (
    <div>
      <h1 className="mb-6 page-title">Enrollments</h1>
      <YearSwitch choice={choice} path="/asp/enrollments" />
      <EnrollmentList key={choice.year.id} {...data} />
    </div>
  );
}
