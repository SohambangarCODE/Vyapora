import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { locales } from './locales';
import { resolveLanguage } from './resolve-language';

export const i18n = createInstance();

export function initI18n(locale?: string): void {
  const lng = resolveLanguage(locale ?? getLocales()[0]?.languageTag);
  if (i18n.isInitialized) {
    void i18n.changeLanguage(lng);
    return;
  }
  void i18n.use(initReactI18next).init({
    resources: Object.fromEntries(Object.entries(locales).map(([k, v]) => [k, { translation: v }])),
    lng,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
}
