import type { ExportFile } from '@/asp/_actions/route-export';

function toFile({ filename, base64 }: ExportFile): File {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new File([bytes], filename, { type: 'application/pdf' });
}

function download(files: File[]) {
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(url);
  }
}

/** One line per trip, each tagging its driver. */
export function whatsAppMessage(exported: ExportFile[]): string {
  return exported.map((file) => file.caption ?? file.filename).join('\n');
}

/** Downloads each PDF. */
export function downloadFiles(exported: ExportFile[]) {
  download(exported.map(toFile));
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
  download(files);
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
