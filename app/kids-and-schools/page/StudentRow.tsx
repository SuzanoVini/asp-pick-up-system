import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatTime } from '@/lib/utils/times';
import type { DailyStudent } from './categorize';

interface TagProps {
  label: string;
  color: string;
}

function Tag({ label, color }: TagProps) {
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${color}`}>{label}</span>;
}

export function StudentRow({ student }: { student: DailyStudent }) {
  return (
    <div
      className={`flex items-center justify-between rounded-md border px-3 py-2 ${
        student.isOnRoute ? 'border-blue-200 bg-blue-50' : 'border-gray-100 bg-white'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-gray-900">{student.studentName}</span>
        {student.needsBooster && <Tag label="Booster" color="bg-orange-100 text-orange-700" />}
        {student.usesHomeDropOff && <Tag label="Home drop-off" color="bg-gray-100 text-gray-700" />}
        {student.isOnRoute && <Tag label="On Route" color="bg-blue-100 text-blue-700" />}
      </div>
      <div className="flex items-center gap-3">
        <span
          className={`text-sm ${
            student.isUnusualTime ? 'rounded bg-yellow-200 px-1 font-medium' : 'text-gray-500'
          }`}
        >
          {formatTime(student.dismissalTime) || '-'}
        </span>
        <StatusBadge status={student.status} type="attendance" />
      </div>
    </div>
  );
}
