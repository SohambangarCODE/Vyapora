import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Writes a CSV to the app's cache and opens the share sheet (save to Files/Drive, WhatsApp, email…). */
export async function shareCsv(fileName: string, text: string, dialogTitle: string): Promise<void> {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle,
  });
}
