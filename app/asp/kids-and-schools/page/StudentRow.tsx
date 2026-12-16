import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import { canMarkAbsent } from '@/asp/_lib/engine/compute-attendance';
import type { Settings } from '@/asp/_lib/settings/definitions';
import { formatTime } from '@/asp/_lib/utils/times';
import { AbsenceButton } from './AbsenceButton';
import { ChangeStatusButton } from './ChangeStatusButton';
import type { DailyStudent } from './categorize';

export type DailyListColumn = Settings['dailyListColumns'][number];

interface TagProps {
  label: string;
  color: string;
}

function Tag({ label, color }: TagProps) {
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${color}`}>{label}</span>;
}

export interface RowOptions {
  columns: DailyListColumn[];
  date: string;
  /** Each child's siblings, to mark absent with them. */
  siblings: Record<string, { id: string; name: string }[]>;
}

interface StudentRowProps {
  student: DailyStudent;
  options: RowOptions;
}

/** Responsible, address, time and status, as chosen in settings, and the absence button. */
function RowDetails({ student, options }: StudentRowProps) {
  const shows = (column: DailyListColumn) => options.columns.includes(column);
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 text-sm text-[var(--muted)]">
      {student.trip && <span className="font-medium text-[var(--text)]">{student.trip}</span>}
      {shows('Responsible') && <span>{student.responsible}</span>}
      {shows('Address') && <span>{student.schoolAddress}</span>}
      {shows('Pickup time') && (
        <span
          className={
            student.isUnusualTime ? 'rounded bg-yellow-200 px-1 font-medium text-gray-900' : ''
          }
        >
          {formatTime(student.dismissalTime) || '-'}
        </span>
      )}
      <StatusBadge status={student.status} type="attendance" />
      {student.isManualOverride && <span title="Status set by hand">✎</span>}
      {student.status !== 'A' && canMarkAbsent(student.scheduledStatus) && (
        <AbsenceButton
          date={options.date}
          student={{ id: student.studentId, name: student.studentName }}
          siblings={options.siblings[student.studentId] ?? []}
        />
      )}
      <ChangeStatusButton student={student} date={options.date} />
    </div>
  );
}

/** Red when a child who is picked up has no seat yet. Yellow time when it is not the usual one. */
export function StudentRow({ student, options }: StudentRowProps) {
  const { columns } = options;
  const shows = (column: DailyListColumn) => columns.includes(column);
  const isPickedUp = ['P', 'E', 'ED'].includes(student.status);
  const needsSeat = !student.isOnRoute && isPickedUp;
  // Not coming, yet still seated: the plan was sent before the change, so the trip needs fixing.
  const offRoute = student.isOnRoute && !isPickedUp;
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 ${
        needsSeat || offRoute
          ? 'border-[var(--accent-200)] bg-[var(--accent-50)]'
          : 'border-[var(--rule)] bg-white'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-[var(--text)]">{student.studentName}</span>
        {needsSeat && (
          <Tag label="No seat" color="bg-[var(--accent-100)] text-[var(--accent-ink)]" />
        )}
        {offRoute && <Tag label="Still on a route" color="bg-red-100 text-red-800" />}
        {shows('Booster') && student.needsBooster && (
          <Tag label="Booster" color="bg-orange-100 text-orange-700" />
        )}
        {shows('Home drop-off') && student.usesHomeDropOff && (
          <Tag label="Home drop-off" color="bg-gray-100 text-gray-700" />
        )}
      </div>
      <RowDetails student={student} options={options} />
    </div>
  );
}
