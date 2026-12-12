import type { Row } from '@/asp/_lib/supabase/types';

export type RoutePlanRow = Row<'asp_route_plans'>;
export type RoutePlanStudentRow = Row<'asp_route_plan_students'>;
export type ManagedRouteRow = Row<'asp_routes'>;
export type ManagedStopRow = Row<'asp_route_stops'>;
export type ManagedVehicleRow = Row<'asp_vehicles'>;
export type PlanChange = Row<'asp_plan_changes'>;

export interface StaffOnDate {
  id: string;
  name: string;
  capabilities: string[];
  isWorking: boolean;
}
