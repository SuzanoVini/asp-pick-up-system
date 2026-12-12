import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadSettings } from '@/asp/_lib/settings/load';
import { loadSchools } from './page/page-data';
import { SchoolList } from './page/SchoolList';
import { SchoolTimes } from './page/SchoolTimes';

export default async function SchoolsPage() {
  const [schools, settings] = await Promise.all([loadSchools(), loadSettings()]);

  return (
    <div>
      <PageTitle title="Schools" scope="schools">
        <SchoolTimes schools={schools} />
      </PageTitle>
      <SchoolList
        schools={schools}
        defaultTimes={{
          standard_dismissal_time: settings.defaultDismissalTime,
          early_dismissal_time: settings.defaultEarlyDismissalTime,
        }}
      />
    </div>
  );
}
