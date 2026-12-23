import { YearSwitch } from '@/asp/_components/layout/YearSwitch';
import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadSchools } from './page/page-data';
import { SchoolList } from './page/SchoolList';
import { SchoolTimes } from './page/SchoolTimes';

interface PageProps {
  searchParams: Promise<{ year?: string }>;
}

export default async function SchoolsPage({ searchParams }: PageProps) {
  const { choice, settings, schools } = await loadSchools((await searchParams).year);
  // The year whose times are edited; none for the schools' own, the current year's.
  const yearId = choice.year.id === choice.current.id ? undefined : choice.year.id;

  return (
    <div>
      <PageTitle title="Schools" scope="schools">
        {!choice.isPast && <SchoolTimes schools={schools} yearId={yearId} />}
      </PageTitle>
      <YearSwitch choice={choice} path="/asp/schools" />
      <SchoolList
        key={choice.year.id}
        schools={schools}
        yearId={yearId}
        readOnly={choice.isPast}
        defaultTimes={{
          standard_dismissal_time: settings.defaultDismissalTime,
          early_dismissal_time: settings.defaultEarlyDismissalTime,
        }}
      />
    </div>
  );
}
