import PDFDocument from 'pdfkit';
import type { RouteDocument } from '@/lib/routes/route-document';

type PdfDoc = InstanceType<typeof PDFDocument>;

// As on the sheet: 0.75 inch at the top and bottom, 0.7 inch at the sides.
const MARGINS = { top: 54, bottom: 54, left: 50.4, right: 50.4 };
const PADDING = 3;
const FONT_SIZE = 9;
const BOOSTER_SIZE = 12;

export const COLOURS = {
  heading: '#ececec',
  columnTitles: '#c8c8c8',
  staff: '#ede6d8',
  unusualTime: '#fff1a6',
};

// Relative widths, so the table always fits the page.
const WEIGHTS: Record<string, number> = {
  Seat: 1.1,
  Booster: 1.3,
  Child: 2,
  School: 1.7,
  Order: 1.1,
  Responsible: 1.9,
  'Pickup time': 1.1,
  Address: 2.2,
};

interface Row {
  cells: string[];
  widths: number[];
  /** Each cell's background, or none. */
  fills: (string | null)[];
  bold?: boolean;
  /** Draws a booster seat in this column instead of its text. */
  boosterColumn?: number;
}

function widthsFor(doc: PdfDoc, header: string[]): number[] {
  const space = doc.page.width - MARGINS.left - MARGINS.right;
  const weights = header.map((column) => WEIGHTS[column] ?? 1);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => (space * weight) / total);
}

// A backless booster seat with raised armrests, seen from the front, on a 32 by 20 grid.
const BOOSTER_PARTS: [string, string][] = [
  [
    '#3a3a3a',
    'M3 11 Q3 9 5.5 9 L26.5 9 Q29 9 29 11 L28.4 16.2 Q28.1 18 25.8 18 L6.2 18 Q3.9 18 3.6 16.2 Z',
  ],
  ['#242424', 'M3 13 L3 6.2 Q3 3.6 5.6 3.6 L8.4 3.6 Q11 3.6 11 6.2 L11 10.2 Q11 12 9.2 12.4 Z'],
  [
    '#242424',
    'M29 13 L29 6.2 Q29 3.6 26.4 3.6 L23.6 3.6 Q21 3.6 21 6.2 L21 10.2 Q21 12 22.8 12.4 Z',
  ],
  ['#5c5c5c', 'M4 5.8 Q4.2 4.4 5.7 4.4 L8.3 4.4 Q9.8 4.4 10 5.8 Q7 5.2 4 5.8 Z'],
  ['#5c5c5c', 'M28 5.8 Q27.8 4.4 26.3 4.4 L23.7 4.4 Q22.2 4.4 22 5.8 Q25 5.2 28 5.8 Z'],
  ['#666666', 'M11 10.4 Q16 12.6 21 10.4 L21 12.4 Q16 14.8 11 12.4 Z'],
  ['#7a7a7a', 'M6 15.6 Q16 16.6 26 15.6 L26 16.1 Q16 17.1 6 16.1 Z'],
];

/** A small booster seat, as on the sheet. */
function drawBooster(doc: PdfDoc, x: number, y: number) {
  const scale = BOOSTER_SIZE / 20;
  doc.save().translate(x, y).scale(scale);
  for (const [colour, path] of BOOSTER_PARTS) {
    doc.path(path).fill(colour);
  }
  doc.restore();
}

function drawCell(
  doc: PdfDoc,
  row: Row,
  index: number,
  box: { x: number; y: number; height: number }
) {
  const width = row.widths[index] ?? 0;
  const fill = row.fills[index];
  if (fill) {
    doc.save().rect(box.x, box.y, width, box.height).fill(fill).restore();
  }
  doc.rect(box.x, box.y, width, box.height).stroke();
  const text = row.cells[index] ?? '';
  if (index === row.boosterColumn && text) {
    const scale = BOOSTER_SIZE / 20;
    const left = box.x + (width - 32 * scale) / 2;
    drawBooster(doc, left, box.y + (box.height - BOOSTER_SIZE) / 2);
  } else {
    doc.text(text, box.x + PADDING, box.y + PADDING, { width: width - 2 * PADDING });
  }
}

/** Draws one row of bordered cells and returns where the next starts. */
function drawRow(doc: PdfDoc, row: Row, y: number) {
  doc.font(row.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(FONT_SIZE);
  const heights = row.cells.map((text, index) =>
    doc.heightOfString(text, { width: (row.widths[index] ?? 0) - 2 * PADDING })
  );
  const height = Math.max(FONT_SIZE, BOOSTER_SIZE, ...heights) + 2 * PADDING;
  const top = y + height > doc.page.height - MARGINS.bottom ? MARGINS.top : y;
  if (top !== y) {
    doc.addPage();
  }
  let x = MARGINS.left;
  row.cells.forEach((_, index) => {
    drawCell(doc, row, index, { x, y: top, height });
    x += row.widths[index] ?? 0;
  });
  return top + height;
}

/** A seat row, coloured as on the sheet. */
export function bodyRow(route: RouteDocument, cells: string[], widths: number[]): Row {
  const timeColumn = route.header.indexOf('Pickup time');
  const fills = cells.map((text, index) => {
    // The seat number is the row's title.
    if (index === 0) {
      return COLOURS.heading;
    }
    // A document saved before the usual time was recorded highlights nothing.
    if (index === timeColumn && route.plainTime && text && text !== route.plainTime) {
      return COLOURS.unusualTime;
    }
    return null;
  });
  return { cells, widths, fills, boosterColumn: route.header.indexOf('Booster') };
}

const STAFF_ROLES = ['HELPER', 'DRIVER'];

/**
 * Where the helper and driver rows split: the name spans from the second column through the child's
 * column, and the notes take the rest, across both rows.
 */
export function staffSpans(header: string[]) {
  const nameEnd = Math.max(header.indexOf('Child'), 1);
  return { nameEnd: Math.min(nameEnd, header.length - 1), notesStart: nameEnd + 1 };
}

function span(widths: number[], from: number, to: number): number {
  return widths.slice(from, to + 1).reduce((sum, width) => sum + width, 0);
}

function box(
  doc: PdfDoc,
  area: { x: number; y: number; width: number; height: number },
  fill: string
) {
  doc.save().rect(area.x, area.y, area.width, area.height).fill(fill).restore();
  doc.rect(area.x, area.y, area.width, area.height).stroke();
}

/** The helper and driver, each name centred across the booster and child cells, then a notes space. */
function drawStaffBlock(
  doc: PdfDoc,
  { route, widths, y }: { route: RouteDocument; widths: number[]; y: number },
  rows: string[][]
) {
  const { nameEnd, notesStart } = staffSpans(route.header);
  const rowHeight = FONT_SIZE + BOOSTER_SIZE / 2 + 2 * PADDING;
  const notesX = MARGINS.left + span(widths, 0, nameEnd);
  const notesWidth = span(widths, notesStart, widths.length - 1);
  doc.font('Helvetica').fontSize(FONT_SIZE);
  const notesHeight = doc.heightOfString(route.notes ?? '', { width: notesWidth - 2 * PADDING });
  const height = Math.max(rowHeight * rows.length, notesHeight + FONT_SIZE + 3 * PADDING);
  const top = y + height > doc.page.height - MARGINS.bottom ? MARGINS.top : y;
  if (top !== y) {
    doc.addPage();
  }
  const each = height / Math.max(rows.length, 1);
  rows.forEach((cells, index) => {
    const rowTop = top + index * each;
    const labelWidth = widths[0] ?? 0;
    const nameWidth = span(widths, 1, nameEnd);
    box(doc, { x: MARGINS.left, y: rowTop, width: labelWidth, height: each }, COLOURS.staff);
    box(
      doc,
      { x: MARGINS.left + labelWidth, y: rowTop, width: nameWidth, height: each },
      COLOURS.staff
    );
    const textTop = rowTop + (each - FONT_SIZE) / 2;
    doc.fillColor('black').text(cells[0] ?? '', MARGINS.left + PADDING, textTop, {
      width: labelWidth - 2 * PADDING,
    });
    const name = cells.slice(1).find(Boolean) ?? '';
    doc.text(name, MARGINS.left + labelWidth, textTop, { width: nameWidth, align: 'center' });
  });
  if (notesWidth > 0) {
    box(doc, { x: notesX, y: top, width: notesWidth, height }, '#ffffff');
    doc
      .fillColor('#777777')
      .fontSize(7)
      .text('Notes', notesX + PADDING, top + PADDING);
    doc.fillColor('black').fontSize(FONT_SIZE);
    doc.text(route.notes ?? '', notesX + PADDING, top + PADDING + 9, {
      width: notesWidth - 2 * PADDING,
    });
  }
  return top + height;
}

/** The title, vehicle and header rows, then a row per seat and for the helper and driver. */
function drawDocument(doc: PdfDoc, route: RouteDocument) {
  const full = [doc.page.width - MARGINS.left - MARGINS.right];
  const widths = widthsFor(doc, route.header);
  const heading = (cells: string[], rowWidths: number[], fill: string, bold = false): Row => ({
    cells,
    widths: rowWidths,
    fills: cells.map(() => fill),
    bold,
  });
  let y = drawRow(doc, heading([route.title], full, COLOURS.heading, true), MARGINS.top);
  const vehicle = widthsFor(
    doc,
    route.vehicleRow.map(() => '')
  );
  y = drawRow(doc, heading(route.vehicleRow, vehicle, COLOURS.heading), y);
  const titles = route.header.map((column) => column.toUpperCase());
  y = drawRow(doc, heading(titles, widths, COLOURS.columnTitles, true), y);
  const isStaff = (cells: string[]) => STAFF_ROLES.includes(cells[0] ?? '');
  for (const cells of route.rows.filter((row) => !isStaff(row))) {
    y = drawRow(doc, bodyRow(route, cells, widths), y);
  }
  y = drawStaffBlock(doc, { route, widths, y }, route.rows.filter(isStaff));
  doc
    .font('Helvetica')
    .fontSize(7)
    .text(`Version ${route.version}`, MARGINS.left, y + 6);
}

/** Lays out a saved route document as a PDF page. */
export function renderRoutePdf(route: RouteDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: route.paperSize, margins: MARGINS });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.lineWidth(0.5);
    drawDocument(doc, route);
    doc.end();
  });
}
