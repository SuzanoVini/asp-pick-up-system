// The mocks must load before the actions they replace.
// biome-ignore-start assist/source/organizeImports: see above.
import {
  assignRouteSchoolGroup,
  assignRouteStudent,
  createClient,
  createRouteLane,
  deleteRouteLane,
  getAuthorizedUser,
  getAvailabilityForDate,
  getPlanById,
  getPlanStudents,
  getRouteWithPlan,
  getStaffById,
  getStopById,
  getStopsForPlan,
  getStopsForRoute,
  getSystemSettings,
  getVehicleById,
  moveRouteStop,
  refreshRouteDistances,
  removeAssignmentForVehicleDateRole,
  removeRouteStop,
  reorderRouteStopsRpc,
  repositionRouteStopSeatRpc,
  requireOwner,
  setRouteStopResponsibleStaff,
  setRouteVehicleRpc,
  upsertAssignmentForVehicleDate,
} from './helpers/routeActionMocks';

// biome-ignore-end assist/source/organizeImports: see above.
import { revalidatePath } from 'next/cache';
import {
  addRouteTable,
  assignSchoolGroup,
  assignStudent,
  moveStudentStop,
  removeRouteTable,
  removeStudentStop,
  reorderRouteStops,
  repositionRouteStopSeatAction,
  setRouteStaff,
  setRouteVehicle,
  updateStopResponsibleStaff,
} from '../route-management';
import {
  client,
  date,
  editableRoute,
  planId,
  routableStudent,
  routeId,
  schoolId,
  staffId,
  stopId,
  studentId,
  targetRouteId,
  vehicleId,
} from './helpers/routeFixtures';

describe('guarded manual route editing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getAuthorizedUser).mockResolvedValue({ id: 'owner-1', role: 'owner' });
    jest.mocked(requireOwner).mockImplementation(() => undefined);
    jest.mocked(getRouteWithPlan).mockResolvedValue(editableRoute);
    jest.mocked(getPlanById).mockResolvedValue({ id: planId, plan_date: date, status: 'draft' });
    jest.mocked(getStopById).mockResolvedValue({ id: stopId, route_id: routeId });
    jest.mocked(getStopsForRoute).mockResolvedValue([]);
    jest.mocked(getStopsForPlan).mockResolvedValue([]);
    jest.mocked(getPlanStudents).mockResolvedValue([routableStudent]);
    jest.mocked(getSystemSettings).mockResolvedValue({
      routeOriginLat: 49.1,
      routeOriginLng: -123.1,
    });
    jest.mocked(refreshRouteDistances).mockResolvedValue(undefined);
    jest.mocked(getVehicleById).mockResolvedValue({ id: vehicleId, is_active: true });
    jest.mocked(getStaffById).mockResolvedValue({
      id: staffId,
      is_active: true,
      capabilities: ['driver', 'helper'],
    });
    jest.mocked(getAvailabilityForDate).mockResolvedValue([{ staff_id: staffId }]);
  });

  it('adds a lane only to an owner draft plan', async () => {
    jest.mocked(createRouteLane).mockResolvedValue({ id: routeId, date });

    await expect(addRouteTable({ planId })).resolves.toMatchObject({ id: routeId });

    expect(requireOwner).toHaveBeenCalledWith({ id: 'owner-1', role: 'owner' });
    expect(createRouteLane).toHaveBeenCalledWith(client, planId);
    expect(revalidatePath).toHaveBeenCalledWith('/route-management');
    expect(revalidatePath).toHaveBeenCalledWith(`/route-management?date=${date}`);
  });

  it.each([
    [{ ...editableRoute, asp_route_plans: { id: planId, status: 'finalized' } }, 'finalized'],
    [{ ...editableRoute, status: 'completed' }, 'completed'],
  ])('rejects %s routes before mutation', async (route, _label) => {
    jest.mocked(getRouteWithPlan).mockResolvedValue(route);

    await expect(setRouteVehicle({ routeId, vehicleId: null })).rejects.toThrow();
    expect(setRouteVehicleRpc).not.toHaveBeenCalled();
  });

  it('accepts an array-shaped draft plan relation in the shared editable guard', async () => {
    jest.mocked(getRouteWithPlan).mockResolvedValue({
      ...editableRoute,
      asp_route_plans: [{ id: planId, status: 'draft' }],
    });

    await setRouteVehicle({ routeId, vehicleId: null });
    expect(setRouteVehicleRpc).toHaveBeenCalledWith(client, routeId, null);
  });

  it('requires confirmation before deleting a non-empty route', async () => {
    jest.mocked(getStopsForRoute).mockResolvedValue([{ id: stopId }]);

    await expect(removeRouteTable({ routeId })).rejects.toThrow('confirmation');
    expect(deleteRouteLane).not.toHaveBeenCalled();

    await removeRouteTable({ routeId, confirmNonEmpty: true });
    expect(deleteRouteLane).toHaveBeenCalledWith(client, routeId, true);
  });

  it('validates active vehicles while allowing vehicle clearing', async () => {
    jest.mocked(getVehicleById).mockResolvedValueOnce({ id: vehicleId, is_active: false });
    await expect(setRouteVehicle({ routeId, vehicleId })).rejects.toThrow('active');
    expect(setRouteVehicleRpc).not.toHaveBeenCalled();

    await setRouteVehicle({ routeId, vehicleId: null });
    expect(setRouteVehicleRpc).toHaveBeenCalledWith(client, routeId, null);
  });

  it.each([
    [{ is_active: false, capabilities: ['driver'] }, [{ staff_id: staffId }], 'active'],
    [{ is_active: true, capabilities: ['helper'] }, [{ staff_id: staffId }], 'capable'],
    [{ is_active: true, capabilities: ['driver'] }, [], 'available'],
  ])('rejects invalid staff selections', async (staff, availability, message) => {
    jest.mocked(getStaffById).mockResolvedValue({ id: staffId, ...staff });
    jest.mocked(getAvailabilityForDate).mockResolvedValue(availability);

    await expect(setRouteStaff({ routeId, role: 'driver', staffId })).rejects.toThrow(message);
    expect(upsertAssignmentForVehicleDate).not.toHaveBeenCalled();
  });

  it('requires a vehicle and supports clearing a staff role', async () => {
    jest.mocked(getRouteWithPlan).mockResolvedValueOnce({ ...editableRoute, vehicle_id: null });
    await expect(setRouteStaff({ routeId, role: 'driver', staffId: null })).rejects.toThrow(
      'vehicle'
    );

    await setRouteStaff({ routeId, role: 'helper', staffId: null });
    expect(removeAssignmentForVehicleDateRole).toHaveBeenCalledWith(
      client,
      date,
      vehicleId,
      'helper'
    );
  });

  it.each([
    [{ ...routableStudent, attendance_status: 'A' }, [], 'routable'],
    [{ ...routableStudent, school_id: null }, [], 'school'],
    [routableStudent, [{ student_id: studentId }], 'assigned'],
  ])('rejects invalid student assignments', async (student, stops, message) => {
    jest.mocked(getPlanStudents).mockResolvedValue([student]);
    jest.mocked(getStopsForPlan).mockResolvedValue(stops);

    await expect(assignStudent({ routeId, studentId, responsibleStaffId: null })).rejects.toThrow(
      message
    );
    expect(assignRouteStudent).not.toHaveBeenCalled();
  });

  it('assigns a routable student without applying capacity rejection', async () => {
    await assignStudent({ routeId, studentId, responsibleStaffId: staffId });

    expect(assignRouteStudent).toHaveBeenCalledWith(client, {
      routeId,
      studentId,
      responsibleStaffId: staffId,
      seatNumber: undefined,
    });
    expect(refreshRouteDistances).toHaveBeenCalledWith(client, routeId, {
      lat: 49.1,
      lng: -123.1,
    });
  });

  it('passes an explicit seat number through to assign_route_student', async () => {
    await assignStudent({ routeId, studentId, responsibleStaffId: staffId, seatNumber: 3 });

    expect(assignRouteStudent).toHaveBeenCalledWith(client, {
      routeId,
      studentId,
      responsibleStaffId: staffId,
      seatNumber: 3,
    });
  });

  it('assigns an available school group with one RPC', async () => {
    await assignSchoolGroup({ routeId, schoolId });

    expect(assignRouteSchoolGroup).toHaveBeenCalledTimes(1);
    expect(assignRouteSchoolGroup).toHaveBeenCalledWith(client, routeId, schoolId);
    expect(assignRouteStudent).not.toHaveBeenCalled();
    expect(refreshRouteDistances).toHaveBeenCalledWith(client, routeId, {
      lat: 49.1,
      lng: -123.1,
    });
  });

  it('guards a stop source before removing it', async () => {
    await removeStudentStop({ stopId });

    expect(getStopById).toHaveBeenCalledWith(client, stopId);
    expect(getRouteWithPlan).toHaveBeenCalledWith(client, routeId);
    expect(removeRouteStop).toHaveBeenCalledWith(client, stopId);
    expect(refreshRouteDistances).toHaveBeenCalledWith(client, routeId, {
      lat: 49.1,
      lng: -123.1,
    });
  });

  it.each([
    ['remove', () => removeStudentStop({ stopId })],
    ['move', () => moveStudentStop({ stopId, targetRouteId })],
    ['responsible staff', () => updateStopResponsibleStaff({ stopId, staffId: null })],
  ])('denies %s before looking up the stop', async (_label, mutate) => {
    jest.mocked(requireOwner).mockImplementation(() => {
      throw new Error('Owner access required');
    });

    await expect(mutate()).rejects.toThrow('Owner access required');
    expect(getStopById).not.toHaveBeenCalled();
    expect(removeRouteStop).not.toHaveBeenCalled();
    expect(moveRouteStop).not.toHaveBeenCalled();
    expect(setRouteStopResponsibleStaff).not.toHaveBeenCalled();
  });

  it('moves a stop only between routes in the same plan', async () => {
    jest
      .mocked(getRouteWithPlan)
      .mockResolvedValueOnce(editableRoute)
      .mockResolvedValueOnce({ ...editableRoute, id: targetRouteId, plan_id: 'different-plan' });
    await expect(moveStudentStop({ stopId, targetRouteId })).rejects.toThrow('same plan');
    expect(moveRouteStop).not.toHaveBeenCalled();

    jest.mocked(getAuthorizedUser).mockClear();
    jest.mocked(requireOwner).mockClear();
    jest
      .mocked(getRouteWithPlan)
      .mockResolvedValueOnce(editableRoute)
      .mockResolvedValueOnce({ ...editableRoute, id: targetRouteId });
    await moveStudentStop({ stopId, targetRouteId });
    expect(getAuthorizedUser).toHaveBeenCalledTimes(1);
    expect(requireOwner).toHaveBeenCalledTimes(1);
    expect(moveRouteStop).toHaveBeenCalledWith(client, stopId, targetRouteId, undefined);
    expect(refreshRouteDistances).toHaveBeenCalledWith(client, routeId, {
      lat: 49.1,
      lng: -123.1,
    });
    expect(refreshRouteDistances).toHaveBeenCalledWith(client, targetRouteId, {
      lat: 49.1,
      lng: -123.1,
    });
  });

  it('passes an explicit seat number through to move_route_stop', async () => {
    jest
      .mocked(getRouteWithPlan)
      .mockResolvedValueOnce(editableRoute)
      .mockResolvedValueOnce({ ...editableRoute, id: targetRouteId });

    await moveStudentStop({ stopId, targetRouteId, seatNumber: 5 });

    expect(moveRouteStop).toHaveBeenCalledWith(client, stopId, targetRouteId, 5);
  });

  it("repositions a stop's seat within its own lane", async () => {
    await repositionRouteStopSeatAction({ stopId, seatNumber: 2 });

    expect(getStopById).toHaveBeenCalledWith(client, stopId);
    expect(getRouteWithPlan).toHaveBeenCalledWith(client, routeId);
    expect(repositionRouteStopSeatRpc).toHaveBeenCalledWith(client, stopId, 2);
    expect(revalidatePath).toHaveBeenCalledWith(`/route-management?date=${date}`);
  });

  it('delegates a full unique reorder to one RPC', async () => {
    const orderedStopIds = [stopId, '33333333-3333-4333-8333-333333333333'];
    jest.mocked(getStopsForRoute).mockResolvedValue(orderedStopIds.map((id) => ({ id })));
    await reorderRouteStops({ routeId, orderedStopIds });

    expect(reorderRouteStopsRpc).toHaveBeenCalledWith(client, routeId, orderedStopIds);
    expect(refreshRouteDistances).toHaveBeenCalledWith(client, routeId, {
      lat: 49.1,
      lng: -123.1,
    });
  });

  it('rejects a partial stop reorder before RPC delegation', async () => {
    jest
      .mocked(getStopsForRoute)
      .mockResolvedValue([{ id: stopId }, { id: '33333333-3333-4333-8333-333333333333' }]);

    await expect(reorderRouteStops({ routeId, orderedStopIds: [stopId] })).rejects.toThrow(
      'every current route stop'
    );
    expect(reorderRouteStopsRpc).not.toHaveBeenCalled();
  });

  it('rejects a reorder containing a foreign stop before RPC delegation', async () => {
    jest.mocked(getStopsForRoute).mockResolvedValue([{ id: stopId }]);

    await expect(
      reorderRouteStops({
        routeId,
        orderedStopIds: ['33333333-3333-4333-8333-333333333333'],
      })
    ).rejects.toThrow('every current route stop');
    expect(reorderRouteStopsRpc).not.toHaveBeenCalled();
  });

  it('validates responsible staff and supports clearing it', async () => {
    jest.mocked(getStaffById).mockResolvedValueOnce({
      id: staffId,
      is_active: false,
      capabilities: [],
    });
    await expect(updateStopResponsibleStaff({ stopId, staffId })).rejects.toThrow('active');
    expect(setRouteStopResponsibleStaff).not.toHaveBeenCalled();

    await updateStopResponsibleStaff({ stopId, staffId: null });
    expect(setRouteStopResponsibleStaff).toHaveBeenCalledWith(client, stopId, null);
  });

  it('does not revalidate when an audited RPC fails', async () => {
    const rpcError = new Error('RPC failed');
    jest.mocked(setRouteVehicleRpc).mockRejectedValue(rpcError);

    await expect(setRouteVehicle({ routeId, vehicleId: null })).rejects.toBe(rpcError);
    expect(refreshRouteDistances).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
