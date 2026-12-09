import type { ExportFile } from '@/actions/route-export';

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

/**
 * Shares the PDFs, with a message tagging each driver when it is for WhatsApp. Where the browser can
 * share files (a phone), its share sheet opens with all of them. Otherwise they download, and for
 * WhatsApp it opens with the message ready, to attach the files to.
 */
export async function deliverFiles(exported: ExportFile[], options: { whatsApp?: boolean } = {}) {
  const files = exported.map(toFile);
  const text = options.whatsApp ? whatsAppMessage(exported) : undefined;
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share(text ? { files, text } : { files });
      return;
    } catch {
      // Closed without sharing: download instead.
    }
  }
  download(files);
  if (text) {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }
}
