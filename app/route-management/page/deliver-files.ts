import type { ExportFile } from '@/actions/route-export';

function toFile({ filename, base64 }: ExportFile): File {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new File([bytes], filename, { type: 'application/pdf' });
}

/** Opens the share sheet where there is one, such as on a phone. Otherwise downloads each file. */
export async function deliverFiles(exported: ExportFile[]) {
  const files = exported.map(toFile);
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return;
    } catch {
      // Closed without sharing: download instead.
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(url);
  }
}
