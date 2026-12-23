import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * Shrinks the camera photo (320 px wide, JPEG 0.6 — a few KB) and keeps it in the app's documents
 * folder until the punch syncs. Returns the saved file's URI.
 */
export async function saveSelfie(photoUri: string, clientUuid: string): Promise<string> {
  const image = await ImageManipulator.manipulate(photoUri).resize({ width: 320 }).renderAsync();
  const saved = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG });
  const dir = new Directory(Paths.document, 'punches');
  dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, `${clientUuid}.jpg`);
  if (target.exists) target.delete();
  new File(saved.uri).move(target);
  return target.uri;
}
