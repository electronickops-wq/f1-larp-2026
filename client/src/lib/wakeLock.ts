import { useEffect, useState } from 'react';

/**
 * Удержание экрана включённым.
 *
 * Квалификация и гонка держатся на реакции за доли секунды. Если телефон успел
 * погаснуть, игрок теряет не только QTE, но и старт по огням. Держим экран ровно
 * в те фазы, где это важно, — в паддоке пусть гаснет и бережёт батарею.
 *
 * Разбудить уже заблокированный телефон веб-страница не может ни при каких
 * условиях, поэтому блокировка берётся при входе в фазу: к моменту, когда
 * ведущий скажет «по машинам», экран уже не уснёт.
 */

type Sentinel = { released: boolean; release: () => Promise<void> };

interface WakeLockNavigator {
  wakeLock?: { request: (type: 'screen') => Promise<Sentinel> };
}

export function wakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export function useWakeLock(active: boolean): { supported: boolean; held: boolean } {
  const [held, setHeld] = useState(false);
  const supported = wakeLockSupported();

  useEffect(() => {
    if (!active || !supported) {
      setHeld(false);
      return;
    }

    let sentinel: Sentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      // Свёрнутая вкладка блокировку не получит — возьмём, когда вернутся.
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        sentinel = await (navigator as WakeLockNavigator).wakeLock!.request('screen');
        if (cancelled) {
          void sentinel.release();
          sentinel = null;
          return;
        }
        setHeld(true);
      } catch {
        // Экономия батареи или отказ пользователя — играем дальше без удержания.
        setHeld(false);
      }
    };

    // Система снимает блокировку сама, стоит свернуть вкладку. Возвращаемся — берём заново.
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel) void acquire();
      else if (document.visibilityState !== 'visible') setHeld(false);
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel && !sentinel.released) void sentinel.release();
      sentinel = null;
      setHeld(false);
    };
  }, [active, supported]);

  return { supported, held };
}
