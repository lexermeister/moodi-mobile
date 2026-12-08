import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function shareSummaryPdf(bytes: ArrayBuffer, filename: string) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is unavailable on this device.');
  }

  const folder = new Directory(Paths.cache, `moodi-summary-${Date.now()}`);
  folder.create();
  try {
    const file = new File(folder, filename);
    file.create();
    await file.write(new Uint8Array(bytes));
    await Sharing.shareAsync(file.uri, {
      dialogTitle: 'Share session summary PDF', mimeType: 'application/pdf', UTI: 'com.adobe.pdf',
    });
  } finally {
    folder.delete();
  }
}
