import { layoutStaffBlock, NOTES_LABEL_HEIGHT } from '../staff-block';

// One line of text is 10 high; each 20 characters wider than the space adds a line.
const measure = (text: string, width: number) => 10 * Math.max(1, Math.ceil(text.length / width));
const rows = [
  ['HELPER', '', 'Staff Beta'],
  ['DRIVER', '', 'Staff Alpha'],
];

function layout(header: string[], notes = '', staff = rows) {
  const widths = header.map(() => 20);
  return layoutStaffBlock({
    header,
    widths,
    rows: staff,
    notes,
    measure,
    minRowHeight: 16,
    padding: 2,
  });
}

describe('layoutStaffBlock', () => {
  it('centres each name over booster and child, and puts notes beside both rows', () => {
    const block = layout(['Seat', 'Booster', 'Child', 'School', 'Order']);
    expect(
      block.rows.map((row) => [row.label, row.name, row.nameArea.x, row.nameArea.width])
    ).toEqual([
      ['HELPER', 'Staff Beta', 20, 40],
      ['DRIVER', 'Staff Alpha', 20, 40],
    ]);
    expect(block.notes).toMatchObject({ x: 60, y: 0, width: 40, height: block.height });
  });

  it('covers both columns whatever their order', () => {
    const block = layout(['Seat', 'Child', 'Order', 'Booster', 'School', 'Address', 'Pickup time']);
    expect(block.rows[0]?.nameArea.width).toBe(60);
    expect(block.notes).toMatchObject({ x: 80, width: 60 });
  });

  it('puts the notes underneath when the space beside the names is narrow', () => {
    const block = layout([
      'Seat',
      'Booster',
      'Child',
      'School',
      'Order',
      'Address',
      'Pickup time',
      'Responsible',
      'X',
      'Y',
      'Z',
    ]);
    expect(block.notes.width).toBe(160);
    const narrow = layout(
      [
        'Seat',
        'Booster',
        'Child',
        'Order',
        'Address',
        'Pickup time',
        'Responsible',
        'School',
        'X',
        'Y',
        'Z',
      ].slice(0, 4)
    );
    expect(narrow.notes).toMatchObject({ x: 0, width: 80 });
  });

  it('puts the notes underneath when no columns are left beside the names', () => {
    const block = layout(['Seat', 'Booster', 'Child'], 'Gate B');
    expect(block.notes).toMatchObject({ x: 0, y: 32, width: 60 });
    expect(block.height).toBe(32 + 10 + NOTES_LABEL_HEIGHT + 4);
  });

  it('grows a row for a long name, and both rows for long notes', () => {
    const long = layout(['Seat', 'Booster', 'Child', 'School'], '', [
      ['DRIVER', '', 'x'.repeat(100)],
    ]);
    expect(long.rows[0]?.labelArea.height).toBeGreaterThan(16);
    const notes = layout(['Seat', 'Booster', 'Child', 'School'], 'y'.repeat(200));
    expect(notes.height).toBeGreaterThan(32);
    expect(notes.rows[0]?.nameArea.height).toBe(notes.rows[1]?.nameArea.height);
  });
});
