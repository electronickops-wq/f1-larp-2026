import { getPhase } from '@f1/shared';
import { store } from '../state/store.js';
import { fabricateNews } from './index.js';

/**
 * Во время паддока лента не должна простаивать: экран проектора всё время
 * что-то показывает, и часть этого — выдумки прессы.
 */
const TICK_MS = 45_000;

let timer: NodeJS.Timeout | null = null;

export function startNewsTicker(): void {
  if (timer) return;
  timer = setInterval(() => {
    const state = store.get();
    const phase = getPhase(state.phaseIndex);
    if (phase.kind !== 'PADDOCK' && phase.kind !== 'OFFSEASON') return;
    store.mutate((s) => {
      fabricateNews(s);
    });
  }, TICK_MS);
}

export function stopNewsTicker(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
