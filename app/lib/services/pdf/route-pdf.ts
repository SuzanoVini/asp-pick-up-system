import PDFDocument from 'pdfkit';
import type { RouteStop } from '@/lib/routes/types';

interface RoutePdfInput {
  vehicleName: string;
  plateNumber?: string | null;
  runNumber?: number;
  driverName: string | null;
  helperName: string | null;
  date: string;
  dayOfWeek: string;
  stops: RouteStop[];
  totalDistanceKm: number | null;
}

function getRunSuffix(runNumber?: number): string {
  if (runNumber === undefined || runNumber === 1) {
    return '';
  }
  if (!Number.isSafeInteger(runNumber) || runNumber <= 0) {
    throw new Error('Run number must be a positive safe integer');
  }
  return ` - Run ${runNumber}`;
}

export function buildRoutePdfFilename(input: {
  driverName: string | null;
  vehicleName: string;
  date: string;
  dayOfWeek: string;
  runNumber?: number;
}): string {
  const driver = input.driverName ?? 'Unassigned';
  const run = getRunSuffix(input.runNumber);
  return `Route (${driver}) - ${input.vehicleName} - ${input.date} - ${input.dayOfWeek}${run}.pdf`;
}

interface PdfColumn {
  label: string;
  x: number;
  width: number;
  value: (stop: RouteStop) => string;
}

type PdfDoc = InstanceType<typeof PDFDocument>;

const START_X = 50;
const TABLE_WIDTH = 512;
const MAX_ROW_HEIGHT = 120;

const COLUMNS: PdfColumn[] = [
  { label: '#', x: 50, width: 26, value: (stop) => String(stop.orderIndex) },
  { label: 'Student', x: 76, width: 90, value: (stop) => stop.studentNameSnapshot },
  { label: 'School', x: 166, width: 78, value: (stop) => stop.schoolNameSnapshot },
  { label: 'Address', x: 244, width: 105, value: (stop) => stop.schoolAddressSnapshot ?? '' },
  { label: 'Time', x: 349, width: 48, value: (stop) => stop.dismissalTimeSnapshot ?? '' },
  { label: 'Boost', x: 397, width: 38, value: (stop) => (stop.needsBooster ? 'Yes' : '') },
  {
    label: 'Dist',
    x: 435,
    width: 55,
    value: (stop) => (stop.distanceFromPrevKm === null ? '' : `${stop.distanceFromPrevKm} km`),
  },
  {
    label: 'Responsible',
    x: 490,
    width: 72,
    value: (stop) => stop.responsibleStaffNameSnapshot ?? '',
  },
];

function renderTitle(doc: PdfDoc, input: RoutePdfInput, run: string) {
  const plate = input.plateNumber ? ` (${input.plateNumber})` : '';
  doc.fontSize(16).font('Helvetica-Bold');
  doc.text(`Route - ${input.vehicleName}${plate}${run}`, { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(10).font('Helvetica');
  doc.text(`${input.dayOfWeek}, ${input.date}`, { align: 'center' });
  doc.moveDown(0.3);
  const driver = input.driverName ?? 'Unassigned';
  const helper = input.helperName ?? 'None';
  doc.text(`Driver: ${driver}  |  Helper: ${helper}`, { align: 'center' });
  doc.moveDown(1);
}

function renderTableHeader(doc: PdfDoc, headerY: number): number {
  doc.fontSize(8).font('Helvetica-Bold');
  for (const column of COLUMNS) {
    doc.text(column.label, column.x, headerY, { width: column.width });
  }
  const lineY = headerY + 15;
  doc
    .moveTo(START_X, lineY)
    .lineTo(START_X + TABLE_WIDTH, lineY)
    .stroke();
  doc.font('Helvetica').fontSize(8);
  return lineY + 5;
}

/** Starts a new page with the table header when the next row would not fit. */
function fitRow(doc: PdfDoc, y: number, height: number): number {
  if (y + height <= doc.page.height - doc.page.margins.bottom) {
    return y;
  }
  doc.addPage();
  return renderTableHeader(doc, doc.page.margins.top);
}

function renderStop(doc: PdfDoc, stop: RouteStop, startY: number): number {
  const heights = COLUMNS.map((column) =>
    doc.heightOfString(column.value(stop), { width: column.width })
  );
  const height = Math.min(Math.max(...heights) + 4, MAX_ROW_HEIGHT);
  const y = fitRow(doc, startY, height);
  for (const column of COLUMNS) {
    doc.text(column.value(stop), column.x, y, { width: column.width, height, ellipsis: true });
  }
  return y + height;
}

function renderTotal(doc: PdfDoc, totalKm: number, startY: number) {
  const text = `Total Distance: ${totalKm} km`;
  doc.font('Helvetica-Bold').fontSize(9);
  let y = startY + 10;
  if (
    y + doc.heightOfString(text, { width: TABLE_WIDTH }) >
    doc.page.height - doc.page.margins.bottom
  ) {
    doc.addPage();
    y = renderTableHeader(doc, doc.page.margins.top) + 10;
    doc.font('Helvetica-Bold').fontSize(9);
  }
  doc.text(text, START_X, y, { width: TABLE_WIDTH });
}

export async function buildRoutePdf(input: RoutePdfInput): Promise<Buffer> {
  const run = getRunSuffix(input.runNumber);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 50 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    renderTitle(doc, input, run);
    let y = renderTableHeader(doc, doc.y);
    for (const stop of input.stops) {
      y = renderStop(doc, stop, y);
    }
    if (input.totalDistanceKm !== null) {
      renderTotal(doc, input.totalDistanceKm, y);
    }
    doc.end();
  });
}
