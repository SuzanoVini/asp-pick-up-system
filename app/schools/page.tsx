import { loadSchools } from './page/page-data';
import { SchoolList } from './page/SchoolList';

export default async function SchoolsPage() {
  const schools = await loadSchools();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Schools</h1>
      <SchoolList schools={schools} />
    </div>
  );
}
