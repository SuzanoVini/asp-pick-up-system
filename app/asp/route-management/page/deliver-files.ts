import type { ExportFile } from '@/asp/_actions/route-export';

function toFile({ filename, base64 }: ExportFile): File {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new File([bytes], filename, { type: 'application/pdf' });
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Little-endian fields, as [byte offset, value, bytes]. */
function record(length: number, fields: [number, number, 2 | 4][]): Uint8Array {
  const view = new DataView(new ArrayBuffer(length));
  for (const [at, value, size] of fields) {
    if (size === 2) {
      view.setUint16(at, value, true);
    } else {
      view.setUint32(at, value, true);
    }
  }
  return new Uint8Array(view.buffer);
}

const UTF8_NAMES = 0x800;

/**
 * Packs the files into one zip, stored without compression (PDFs barely shrink). One download,
 * because browsers block a page from saving several files at once.
 */
export async function zipFiles(files: File[], name: string): Promise<File> {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const data = new Uint8Array(await file.arrayBuffer());
    const fileName = new TextEncoder().encode(file.name);
    const crc = crc32(data);
    const sizes: [number, number, 2 | 4][] = [
      [0, crc, 4],
      [4, data.length, 4],
      [8, data.length, 4],
      [12, fileName.length, 2],
    ];
    const at = (start: number) =>
      sizes.map(([o, v, n]) => [o + start, v, n] as [number, number, 2 | 4]);
    const local = record(30, [[0, 0x04034b50, 4], [4, 20, 2], [6, UTF8_NAMES, 2], ...at(14)]);
    const central = record(46, [
      [0, 0x02014b50, 4],
      [4, 20, 2],
      [6, 20, 2],
      [8, UTF8_NAMES, 2],
      ...at(16),
      [42, offset, 4],
    ]);
    parts.push(local, fileName, data);
    directory.push(central, fileName);
    offset += local.length + fileName.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = record(22, [
    [0, 0x06054b50, 4],
    [8, files.length, 2],
    [10, files.length, 2],
    [12, size, 4],
    [16, offset, 4],
  ]);
  return new File([...parts, ...directory, end] as BlobPart[], name, { type: 'application/zip' });
}

async function download(files: File[]) {
  const [only] = files;
  const file = files.length === 1 && only ? only : await zipFiles(files, 'Routes.zip');
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // Freed later: freeing it at once can cancel the download before it starts.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** One line per trip, each tagging its driver. */
export function whatsAppMessage(exported: ExportFile[]): string {
  return exported.map((file) => file.caption ?? file.filename).join('\n');
}

/** Downloads the PDF, or one zip holding every PDF. */
export function downloadFiles(exported: ExportFile[]) {
  return download(exported.map(toFile));
}

/**
 * Shares every PDF with a message tagging each driver. Call it straight from a tap: browsers only
 * allow sharing then. A phone opens its share sheet with all the files. Where files cannot be shared,
 * they download and WhatsApp opens with the message, to attach them to.
 */
export async function shareOnWhatsApp(exported: ExportFile[]) {
  const files = exported.map(toFile);
  const text = whatsAppMessage(exported);
  if (navigator.canShare?.({ files, text })) {
    // Closing the share sheet without sharing is not an error.
    await navigator.share({ files, text }).catch(() => undefined);
    return;
  }
  await download(files);
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
