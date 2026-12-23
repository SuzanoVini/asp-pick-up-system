// The sheet's colours: green present, red absent, yellow extra pick-up, blue non-attending day,
// light magenta early dismissal, grey drop-off only.
export const attendanceColors: Record<string, { bg: string; text: string }> = {
  P: { bg: 'bg-[#70ad47]', text: 'text-gray-950' },
  A: { bg: 'bg-[#dc2626]', text: 'text-white' },
  N: { bg: 'bg-[#4472c4]', text: 'text-white' },
  E: { bg: 'bg-[#ffc000]', text: 'text-gray-950' },
  ED: { bg: 'bg-[#c27ba0]', text: 'text-gray-950' },
  D: { bg: 'bg-[#a5a5a5]', text: 'text-gray-950' },
};

const entityColors: Record<string, { bg: string; text: string }> = {
  active: { bg: 'bg-green-100', text: 'text-green-800' },
  pending: { bg: 'bg-yellow-100', text: 'text-yellow-800' },
  former: { bg: 'bg-gray-100', text: 'text-gray-600' },
  inactive: { bg: 'bg-gray-100', text: 'text-gray-600' },
  cancelled: { bg: 'bg-red-100', text: 'text-red-800' },
  waiting: { bg: 'bg-blue-100', text: 'text-blue-800' },
  offered: { bg: 'bg-[var(--navy-50)]', text: 'text-[var(--navy-ink)]' },
  enrolled: { bg: 'bg-green-100', text: 'text-green-800' },
  declined: { bg: 'bg-gray-100', text: 'text-gray-600' },
};

export const ATTENDANCE_LABELS: Record<string, string> = {
  P: 'Present',
  A: 'Absent',
  N: 'Non-attending day',
  E: 'Extra pick-up',
  ED: 'Early dismissal',
  D: 'Drop-off only',
};

interface StatusBadgeProps {
  status: string;
  type?: 'attendance' | 'entity';
  /** Words to show instead of the status itself. */
  labels?: Record<string, string>;
}

export function StatusBadge({ status, type = 'entity', labels }: StatusBadgeProps) {
  const colors = type === 'attendance' ? attendanceColors : entityColors;
  const style = colors[status] ?? { bg: 'bg-gray-100', text: 'text-gray-800' };
  const label =
    type === 'attendance' ? (ATTENDANCE_LABELS[status] ?? status) : (labels?.[status] ?? status);

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${type === 'entity' && !labels ? 'capitalize' : ''} ${style.bg} ${style.text}`}
    >
      {label}
    </span>
  );
}
