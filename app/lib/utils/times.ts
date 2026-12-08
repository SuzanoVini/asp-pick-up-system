/** 15:00 or 15:00:00 as 3:00 PM. */
export function formatTime(time: string | null): string {
  const match = /^(\d{2}):(\d{2})/.exec(time ?? '');
  if (!match) {
    return '';
  }
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`;
}
