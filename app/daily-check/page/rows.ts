import type { loadAttendancePage } from '@/lib/services/attendance/loadAttendancePage';

type Day = Awaited<ReturnType<typeof loadAttendancePage>>;

/** Each child not off that day, by school then name, with their seat if they have one. */
export function dailyCheckRows(day: Pick<Day, 'results' | 'students' | 'schools' | 'seats'>) {
  const students = new Map(day.students.map((student) => [student.id, student]));
  const schools = new Map(day.schools.map((school) => [school.id, school.name]));
  const seats = new Map(day.seats.map((seat) => [seat.student_id, seat]));
  return day.results
    .filter((result) => result.status !== 'N')
    .map((result) => {
      const student = students.get(result.studentId);
      const seat = seats.get(result.studentId);
      const route = seat?.asp_routes;
      return {
        id: result.studentId,
        name: student?.name ?? '',
        school: schools.get(student?.school_id ?? '') ?? '',
        status: result.status,
        time: result.dismissalTime,
        trip: route
          ? [route.vehicle_name_snapshot, route.trip_label].filter(Boolean).join(' ')
          : '',
        seat: seat?.seat_number ?? '',
        responsible: seat?.responsible_staff_name_snapshot ?? '',
      };
    })
    .sort((a, b) => a.school.localeCompare(b.school) || a.name.localeCompare(b.name));
}
