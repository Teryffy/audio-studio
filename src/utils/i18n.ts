export type UiLocale = 'en' | 'ru';

export type TranslateFn = (en: string, ru: string) => string;

export function tr(locale: UiLocale, en: string, ru: string): string {
  return locale === 'ru' ? ru : en;
}

export function createTranslator(locale: UiLocale): TranslateFn {
  return (en: string, ru: string) => (locale === 'ru' ? ru : en);
}
