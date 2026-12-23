import { YearDates } from '@/asp/_components/layout/YearDates';
import { YearSwitch } from '@/asp/_components/layout/YearSwitch';
import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadStudents } from './page/page-data';
import { StudentList } from './page/StudentList';

interface PageProps {
  /** The school year, and a child to open for editing. */
  searchParams: Promise<{ child?: string; year?: string }>;
}

export default async function StudentsPage({ searchParams }: PageProps) {
  const { child, year } = await searchParams;
  const { choice, ...data } = await loadStudents(year);

  return (
    <div>
      <PageTitle title="Students" scope="students">
        <YearDates choice={choice} />
      </PageTitle>
      <YearSwitch choice={choice} path="/asp/students" />
      <StudentList key={choice.year.id} {...data} openChild={child} />
    </div>
  );
}
