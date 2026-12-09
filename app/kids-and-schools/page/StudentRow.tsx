import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Settings } from '@/lib/settings/definitions';
import { formatTime } from '@/lib/utils/times';
import { AbsenceButton } from './AbsenceButton';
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
    <div className="flex items-center gap-3 text-sm text-gray-500">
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
      {student.status !== 'A' && student.status !== 'N' && (
        <AbsenceButton
          date={options.date}
          student={{ id: student.studentId, name: student.studentName }}
          siblings={options.siblings[student.studentId] ?? []}
        />
      )}
    </div>
  );
}

/** Blue once the child has a seat. Yellow time when it is not the usual one. */
export function StudentRow({ student, options }: StudentRowProps) {
  const { columns } = options;
  const shows = (column: DailyListColumn) => columns.includes(column);
  return (
    <div
      className={`flex items-center justify-between rounded-md border px-3 py-2 ${
        student.isOnRoute ? 'border-blue-200 bg-blue-50' : 'border-gray-100 bg-white'
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`text-sm font-medium ${student.isOnRoute ? 'text-blue-700' : 'text-gray-900'}`}
        >
          {student.studentName}
        </span>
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
