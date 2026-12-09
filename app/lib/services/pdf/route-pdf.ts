import PDFDocument from 'pdfkit';
import type { RouteDocument } from '@/lib/routes/route-document';

type PdfDoc = InstanceType<typeof PDFDocument>;

// As on the sheet: 0.75 inch at the top and bottom, 0.7 inch at the sides.
const MARGINS = { top: 54, bottom: 54, left: 50.4, right: 50.4 };
const PADDING = 3;
const FONT_SIZE = 9;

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

function widthsFor(doc: PdfDoc, header: string[]): number[] {
  const space = doc.page.width - MARGINS.left - MARGINS.right;
  const weights = header.map((column) => WEIGHTS[column] ?? 1);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => (space * weight) / total);
}

/** Draws one row of bordered cells in the current font, and returns where the next starts. */
function drawRow(doc: PdfDoc, cells: string[], widths: number[], y: number) {
  const heights = cells.map((text, index) =>
    doc.heightOfString(text, { width: (widths[index] ?? 0) - 2 * PADDING })
  );
  const height = Math.max(FONT_SIZE, ...heights) + 2 * PADDING;
  let top = y;
  if (top + height > doc.page.height - MARGINS.bottom) {
    doc.addPage();
    top = MARGINS.top;
  }
  let x = MARGINS.left;
  cells.forEach((text, index) => {
    const width = widths[index] ?? 0;
    doc.rect(x, top, width, height).stroke();
    doc.text(text, x + PADDING, top + PADDING, { width: width - 2 * PADDING });
    x += width;
  });
  return top + height;
}

/** The title, vehicle and header rows, then a row per seat and for the helper and driver. */
function drawDocument(doc: PdfDoc, route: RouteDocument) {
  const full = [doc.page.width - MARGINS.left - MARGINS.right];
  const vehicle = widthsFor(
    doc,
    route.vehicleRow.map(() => '')
  );
  const widths = widthsFor(doc, route.header);
  const bold = () => doc.font('Helvetica-Bold').fontSize(FONT_SIZE);
  const plain = () => doc.font('Helvetica').fontSize(FONT_SIZE);
  bold();
  let y = drawRow(doc, [route.title], full, MARGINS.top);
  plain();
  y = drawRow(doc, route.vehicleRow, vehicle, y);
  bold();
  const header = route.header.map((column) => column.toUpperCase());
  y = drawRow(doc, header, widths, y);
  plain();
  for (const row of route.rows) {
    y = drawRow(doc, row, widths, y);
  }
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
