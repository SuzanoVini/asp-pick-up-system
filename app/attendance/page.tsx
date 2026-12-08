import { PageTitle } from '@/components/settings/PageTitle';
import { loadAttendancePage } from '@/lib/services/attendance/loadAttendancePage';
import { AttendanceView } from './page/AttendanceView';

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function AttendancePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const day = await loadAttendancePage(params.date);
  const { date: dateStr, results } = day;

  const schoolMap = new Map(day.schools.map((s) => [s.id, s.name]));
  const studentMap = new Map(day.students.map((s) => [s.id, s]));
  const ruleNames: Record<string, string> = {};
  for (const r of day.rules) {
    ruleNames[r.id] =
      `${day.settings.ruleTypeNames[r.rule_type] ?? r.rule_type}${r.target_name ? ` (${r.target_name})` : ''}`;
  }

  const rows = results.map((r) => {
    const student = studentMap.get(r.studentId);
    return {
      studentId: r.studentId,
      studentName: student?.name ?? 'Unknown',
      schoolName: schoolMap.get(student?.school_id ?? '') ?? 'Unknown',
      status: r.status,
      dismissalTime: r.dismissalTime,
      reason: r.reason,
      needsBooster: r.needsBooster,
      appliedRules: r.appliedRules,
      warnings: r.warnings,
      isManualOverride: r.isManualOverride,
    };
  });

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Attendance" scope="attendance" />
        <form className="flex items-center gap-2">
          <label htmlFor="date" className="text-sm font-medium text-gray-700">
            Date:
          </label>
          <input
            type="date"
            id="date"
            name="date"
            defaultValue={dateStr}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
          >
            View
          </button>
        </form>
      </div>

      <div className="mb-4 flex gap-4 text-sm text-gray-600">
        <span>Total: {rows.length}</span>
        <span>Present: {rows.filter((r) => ['P', 'E', 'ED'].includes(r.status)).length}</span>
        <span>Absent: {rows.filter((r) => r.status === 'A').length}</span>
        <span>Drop-off: {rows.filter((r) => r.status === 'D').length}</span>
        <span>Warnings: {rows.filter((r) => r.warnings.length > 0).length}</span>
      </div>

      <AttendanceView rows={rows} date={dateStr} ruleNames={ruleNames} />
    </div>
  );
}
