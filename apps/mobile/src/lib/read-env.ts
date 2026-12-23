export interface Env {
  supabaseUrl: string;
  supabaseKey: string;
  googleWebClientId?: string;
}

type Source = Record<string, string | undefined>;

const required = (source: Source, name: string): string => {
  const value = source[name]?.trim();
  if (!value) throw new Error(`Missing ${name}. Copy apps/mobile/.env.example to .env and fill it in.`);
  return value;
};

export function readEnv(source: Source): Env {
  return {
    supabaseUrl: required(source, 'EXPO_PUBLIC_SUPABASE_URL'),
    supabaseKey: required(source, 'EXPO_PUBLIC_SUPABASE_KEY'),
    googleWebClientId: source.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined,
  };
}
