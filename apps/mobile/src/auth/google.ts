import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';

export const isGoogleSignInConfigured = (): boolean => !!env.googleWebClientId;

/**
 * Native Google sign-in → Supabase session. Needs a development build (not Expo Go)
 * and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID. Loaded lazily so Expo Go never touches the native module.
 */
export async function signInWithGoogle(): Promise<void> {
  const { GoogleSignin, isSuccessResponse } = await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId: env.googleWebClientId });
  await GoogleSignin.hasPlayServices();
  const response = await GoogleSignin.signIn();
  if (!isSuccessResponse(response)) return; // user cancelled
  const token = response.data.idToken;
  if (!token) throw new Error('Google did not return an ID token');
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token });
  if (error) throw error;
}
