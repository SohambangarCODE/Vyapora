import { SUPPORTED_LANGUAGES, type Language } from './locales';

/** Map a locale tag like "mr-IN" to a supported language, falling back to English. */
export function resolveLanguage(tag: string | null | undefined): Language {
  const base = tag?.toLowerCase().split(/[-_]/)[0];
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(base ?? '') ? (base as Language) : 'en';
}
