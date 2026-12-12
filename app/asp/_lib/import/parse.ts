/** Rows of cells from text copied out of the sheet (tab-separated) or saved as CSV. */
export function parseTable(text: string): string[][] {
  const source = text.replace(/\r\n?/g, '\n');
  const delimiter = source.split('\n', 1)[0]?.includes('\t') ? '\t' : ',';
  // A quoted cell, which may hold delimiters and line breaks, or a plain one; then what ends it.
  const cellPattern = new RegExp(`("(?:[^"]|"")*"|[^${delimiter}\n]*)(${delimiter}|\n|$)`, 'g');
  const rows: string[][] = [];
  let row: string[] = [];
  for (const [, raw = '', end] of source.matchAll(cellPattern)) {
    const quoted = raw.startsWith('"') && raw.endsWith('"') && raw.length > 1;
    row.push((quoted ? raw.slice(1, -1).replace(/""/g, '"') : raw).trim());
    if (end !== delimiter) {
      rows.push(row);
      row = [];
    }
    if (!end) {
      break;
    }
  }
  return rows.filter((cells) => cells.some(Boolean));
}

/** Names compared as the sheet does: ignoring case and extra spaces. */
export function sameName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 3:00 PM, 3 PM or 15:00 as 15:00. Null when blank or unreadable. */
export function parseTime(text: string): string | null {
  const match = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap]\.?m\.?)?$/i.exec(text.trim());
  if (!match) {
    return null;
  }
  const [, hours = '', minutes = '00', half] = match;
  const hour = (Number(hours) % 12) + (half?.toLowerCase().startsWith('p') ? 12 : 0);
  const value = half ? hour : Number(hours);
  return value < 24 && Number(minutes) < 60 ? `${String(value).padStart(2, '0')}:${minutes}` : null;
}

/** 2026-09-02 or 9/2/2026 (month first, as the sheet shows dates) as 2026-09-02. */
export function parseDate(text: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : [];
  if (!year || !month || !day) {
    return null;
  }
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return parsed.toISOString().slice(0, 10) === date ? date : null;
}

export function isTicked(text: string): boolean {
  return ['true', 'yes', 'x', '1'].includes(text.trim().toLowerCase());
}
