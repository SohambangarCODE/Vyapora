import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { DownloadResult } from './invoice-file';

export { invoiceFileName, type DownloadResult } from './invoice-file';

/** Android's Downloads folder, where the folder picker opens. */
const ANDROID_DOWNLOADS = 'content://com.android.externalstorage.documents/tree/primary%3ADownload';

/** Turns the invoice HTML into a PDF in the app's cache, named `fileName`. */
async function printPdf(html: string, fileName: string): Promise<File> {
  const { uri } = await Print.printToFileAsync({ html });
  const target = new File(Paths.cache, fileName);
  if (target.exists) target.delete();
  new File(uri).move(target);
  return target;
}

const openShareSheet = (file: File, fileName: string) =>
  Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: fileName,
  });

/** Makes the PDF and opens the share sheet (WhatsApp, Drive, print…). */
export async function shareInvoice(html: string, fileName: string): Promise<void> {
  await openShareSheet(await printPdf(html, fileName), fileName);
}

/**
 * Saves the PDF on the phone. Android: into the folder the user picks (the picker opens at Downloads).
 * iPhone has no Downloads folder, so the share sheet opens, where "Save to Files" stores it.
 */
export async function downloadInvoice(html: string, fileName: string): Promise<DownloadResult> {
  const pdf = await printPdf(html, fileName);
  if (Platform.OS !== 'android') {
    await openShareSheet(pdf, fileName);
    return 'shared';
  }
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync(ANDROID_DOWNLOADS);
  } catch {
    return 'cancelled';
  }
  await folder.createFile(fileName, 'application/pdf').write(await pdf.bytes());
  return 'saved';
}
