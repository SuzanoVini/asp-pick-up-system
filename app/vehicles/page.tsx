import { loadVehicles } from './page/page-data';
import { VehicleList } from './page/VehicleList';

export default async function VehiclesPage() {
  const vehicles = await loadVehicles();

  return (
    <div>
      <h1 className="mb-6 page-title">Vehicles</h1>
      <VehicleList vehicles={vehicles} />
    </div>
  );
}
