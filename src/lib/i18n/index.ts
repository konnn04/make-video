import { en } from './en';
import { vi, type Dictionary, type I18nKey } from './vi';

export type Locale = 'vi' | 'en';
export type { I18nKey, Dictionary };

const DICTIONARIES: Record<Locale, Dictionary> = { vi, en };

export function t(
  locale: Locale,
  key: I18nKey,
  vars?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[locale] ?? vi;
  let text = dict[key] ?? vi[key] ?? key;
  if (vars) {
    for (const [varKey, value] of Object.entries(vars)) {
      text = text.replace(`{${varKey}}`, String(value));
    }
  }
  return text;
}
