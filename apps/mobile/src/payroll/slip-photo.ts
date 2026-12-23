import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '@/lib/supabase';

/**
 * Opens the camera for a photo of the signed advance slip. Shrinks it (1000 px wide, JPEG 0.6, well
 * under the bucket's 1 MB limit) and returns its URI, or null if the person cancelled or refused the camera.
 */
export async function takeSlipPhoto(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (result.canceled || !result.assets[0]) return null;
  const image = await ImageManipulator.manipulate(result.assets[0].uri)
    .resize({ width: 1000 })
    .renderAsync();
  const saved = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG });
  return saved.uri;
}

/** Uploads the slip photo to `advance-slips/<path>`. */
export async function uploadSlip(
  path: string,
  uri: string,
): Promise<{ error: { message: string } | null }> {
  try {
    const bytes = await new File(uri).arrayBuffer();
    const { error } = await supabase.storage
      .from('advance-slips')
      .upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
    return { error: error ? { message: error.message } : null };
  } catch (e) {
    return { error: { message: e instanceof Error ? e.message : String(e) } };
  }
}
