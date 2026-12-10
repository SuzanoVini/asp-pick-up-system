import { GuardianList } from './page/GuardianList';
import { loadGuardians } from './page/page-data';

export default async function GuardiansPage() {
  const data = await loadGuardians();

  return (
    <div>
      <h1 className="mb-6 page-title">Guardians</h1>
      <GuardianList {...data} />
    </div>
  );
}
