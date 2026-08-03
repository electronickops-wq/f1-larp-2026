import type { Lang } from '../types.js';
import { ru, type TranslationKey } from './ru.js';
import { en } from './en.js';

export type { TranslationKey };
export { ru, en };

const DICTS: Record<Lang, Record<string, string>> = { ru, en };

export const LANGS: Lang[] = ['ru', 'en'];

export type TParams = Record<string, string | number>;

/**
 * Перевод с подстановкой `{param}`.
 * Незнакомый ключ возвращается как есть — так пропущенную строку видно сразу.
 */
export function t(lang: Lang, key: TranslationKey | string, params?: TParams): string {
  const dict = DICTS[lang] ?? DICTS.ru;
  let out = dict[key] ?? DICTS.ru[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      out = out.split(`{${name}}`).join(String(value));
    }
  }
  return out;
}

/** Готовит обе локали сразу — для новостей и прочего, что хранится двуязычным. */
export function tBoth(key: TranslationKey | string, params?: TParams): Record<Lang, string> {
  return { ru: t('ru', key, params), en: t('en', key, params) };
}
