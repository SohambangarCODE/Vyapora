import { File } from 'expo-file-system';
import { takeSlipPhoto } from '@/payroll/slip-photo';
import { supabase } from '@/lib/supabase';

/** Opens the camera for a photo of the car; shrunk to a small JPEG. Null if cancelled or refused. */
export const takeJobPhoto = takeSlipPhoto;

/** Uploads a job photo to `job-photos/<business>/<job>/<name>.jpg`. */
export async function uploadJobPhoto(
  path: string,
  uri: string,
): Promise<{ error: { message: string } | null }> {
  try {
    const bytes = await new File(uri).arrayBuffer();
    const { error } = await supabase.storage
      .from('job-photos')
      .upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
    return { error: error ? { message: error.message } : null };
  } catch (e) {
    return { error: { message: e instanceof Error ? e.message : String(e) } };
  }
}
