interface TripRow {
  id: string;
  vehicle_id: string | null;
  vehicle_name_snapshot: string | null;
  run_number: number;
  trip_label: string | null;
}

/** A day's trips with each vehicle's together, named, and labelled when a vehicle makes several. */
export function nameTrips<T extends TripRow>(trips: readonly T[], defaultLabels: string) {
  const labels = defaultLabels.split(',').map((label) => label.trim());
  const byVehicle = new Map<string, T[]>();
  for (const trip of [...trips].sort((a, b) => a.run_number - b.run_number)) {
    const key = trip.vehicle_id ?? trip.id;
    byVehicle.set(key, [...(byVehicle.get(key) ?? []), trip]);
  }
  return [...byVehicle.values()].flatMap((group) =>
    group.map((trip, index) => {
      const automatic = group.length > 1 ? labels[index] || `Trip ${index + 1}` : null;
      const label = trip.trip_label ?? automatic;
      const vehicle = (trip.vehicle_id && trip.vehicle_name_snapshot) || 'No vehicle';
      return {
        ...trip,
        label,
        tripCount: group.length,
        name: label ? `${vehicle} (${label})` : vehicle,
      };
    })
  );
}
