import { readEnv } from './read-env';

describe('readEnv', () => {
  it('throws a clear error when the Supabase URL is missing', () => {
    expect(() => readEnv({ EXPO_PUBLIC_SUPABASE_KEY: 'k' })).toThrow('Missing EXPO_PUBLIC_SUPABASE_URL');
  });

  it('throws a clear error when the Supabase key is missing', () => {
    expect(() => readEnv({ EXPO_PUBLIC_SUPABASE_URL: 'http://x' })).toThrow('Missing EXPO_PUBLIC_SUPABASE_KEY');
  });

  it('returns values and treats an empty Google client id as absent', () => {
    expect(
      readEnv({ EXPO_PUBLIC_SUPABASE_URL: 'http://x', EXPO_PUBLIC_SUPABASE_KEY: 'k', EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '' }),
    ).toEqual({ supabaseUrl: 'http://x', supabaseKey: 'k', googleWebClientId: undefined });
  });
});
