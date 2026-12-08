import { downloadFile } from '@/lib/downloadFile';

export async function shareSummaryPdf(bytes: ArrayBuffer, filename: string) {
  const uri = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  downloadFile(uri, filename);
  setTimeout(() => URL.revokeObjectURL(uri), 60_000);
}
