import { useCallback } from 'react';
import { t as translate, type TParams } from '@f1/shared';
import { useApp } from './store.js';

/** Хук перевода: язык берётся из локального состояния, а не из состояния игры. */
export function useT() {
  const lang = useApp((s) => s.lang);
  return useCallback(
    (key: string, params?: TParams) => translate(lang, key, params),
    [lang],
  );
}

export function useLang() {
  return useApp((s) => s.lang);
}
