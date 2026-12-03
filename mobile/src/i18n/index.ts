import * as Localization from 'expo-localization';
import { LanguageCode } from '../types';
import { en } from './en';
import { hi } from './hi';

const dictionaries = { en, hi };

export function detectDefaultLanguage(): LanguageCode {
  try {
    const locales = Localization.getLocales();
    if (locales && locales.length > 0 && locales[0].languageCode === 'hi') {
      return 'hi';
    }
  } catch {
    // ignore localization errors
  }
  return 'en';
}

export function translate(
  lang: LanguageCode,
  key: string,
  params?: Record<string, string | number>
): string {
  const parts = key.split('.');
  let current: unknown = dictionaries[lang] || dictionaries.en;
  for (const part of parts) {
    if (typeof current === 'object' && current !== null && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      current = undefined;
      break;
    }
  }
  if (typeof current !== 'string') {
    // Fallback to English
    let fb: unknown = dictionaries.en;
    for (const part of parts) {
      if (typeof fb === 'object' && fb !== null && part in fb) {
        fb = (fb as Record<string, unknown>)[part];
      } else {
        return key;
      }
    }
    if (typeof fb !== 'string') return key;
    current = fb;
  }

  let out = current as string;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
    }
  }
  return out;
}
