/** Room above the notes for their small "Notes" label. */
export const NOTES_LABEL_HEIGHT = 9;

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StaffBlock {
  rows: { label: string; name: string; labelArea: Area; nameArea: Area }[];
  notes: Area;
  height: number;
}

interface StaffBlockInput {
  header: string[];
  widths: number[];
  /** HELPER and DRIVER rows: the role first, then the name somewhere after it. */
  rows: string[][];
  notes: string;
  /** The height text needs at a given width. */
  measure: (text: string, width: number) => number;
  minRowHeight: number;
  padding: number;
}

function span(widths: number[], from: number, to: number): number {
  return widths.slice(from, to + 1).reduce((sum, width) => sum + width, 0);
}

/**
 * Where the helper and driver rows go, measured from the block's top left. Each name is centred
 * across every column from the second through the booster and child columns, whatever their order.
 * The columns after that become one notes space beside both rows; with too little room there, the
 * notes go in a full-width box underneath. Rows grow to fit a long name or long notes.
 */
export function layoutStaffBlock(input: StaffBlockInput): StaffBlock {
  const { header, widths, padding, measure } = input;
  const last = widths.length - 1;
  const nameEnd = Math.min(Math.max(header.indexOf('Child'), header.indexOf('Booster'), 1), last);
  const labelWidth = widths[0] ?? 0;
  const nameWidth = span(widths, 1, nameEnd);
  const fullWidth = span(widths, 0, last);
  // Too narrow a space beside the names would make the notes taller than a page.
  const besideWidth = span(widths, nameEnd + 1, last);
  const sideWidth = besideWidth >= fullWidth / 3 ? besideWidth : 0;

  const names = input.rows.map((cells) => cells.slice(1).find(Boolean) ?? '');
  const heights = input.rows.map((cells, index) =>
    Math.max(
      input.minRowHeight,
      measure(names[index] ?? '', nameWidth - 2 * padding) + 2 * padding,
      measure(cells[0] ?? '', labelWidth - 2 * padding) + 2 * padding
    )
  );
  const notesWidth = sideWidth > 0 ? sideWidth : fullWidth;
  const notesHeight =
    measure(input.notes, notesWidth - 2 * padding) + NOTES_LABEL_HEIGHT + 2 * padding;
  const rowsHeight = heights.reduce((sum, height) => sum + height, 0);
  // Beside the rows, the rows stretch to fit the notes.
  const stretch =
    sideWidth > 0 && rowsHeight < notesHeight ? (notesHeight - rowsHeight) / heights.length : 0;

  let y = 0;
  const rows = input.rows.map((cells, index) => {
    const height = (heights[index] ?? 0) + stretch;
    const row = {
      label: cells[0] ?? '',
      name: names[index] ?? '',
      labelArea: { x: 0, y, width: labelWidth, height },
      nameArea: { x: labelWidth, y, width: nameWidth, height },
    };
    y += height;
    return row;
  });
  const notes =
    sideWidth > 0
      ? { x: labelWidth + nameWidth, y: 0, width: sideWidth, height: y }
      : { x: 0, y, width: fullWidth, height: notesHeight };
  return { rows, notes, height: notes.y + notes.height };
}
