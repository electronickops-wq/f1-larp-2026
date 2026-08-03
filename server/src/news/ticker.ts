import { getPhase } from '@f1/shared';
import { store } from '../state/store.js';
import { fabricateNews } from './index.js';

/**
 * Во время паддока лента не должна простаивать: экран проектора всё время
 * что-то показывает, и часть этого — выдумки прессы.
 *
 * Раз в 45 секунд оказалось слишком часто: выдуманные сюжеты забивали ленту
 * и вытесняли новости о действиях самих игроков, ради которых экран и нужен.
 * Проверяем чаще, чем публикуем, а интервал между публикациями делаем плавающим —
 * ровный ритм выдаёт машину.
 */
const CHECK_MS = 15_000;
const MIN_GAP_MS = 100_000;
const MAX_GAP_MS = 170_000;

let timer: NodeJS.Timeout | null = null;
let nextAt = 0;

function rollNext(): void {
  nextAt = Date.now() + MIN_GAP_MS + Math.random() * (MAX_GAP_MS - MIN_GAP_MS);
}

export function startNewsTicker(): void {
  if (timer) return;
  rollNext();
  timer = setInterval(() => {
    const state = store.get();
    const phase = getPhase(state.phaseIndex);
    if (phase.kind !== 'PADDOCK' && phase.kind !== 'OFFSEASON') return;
    if (Date.now() < nextAt) return;
    rollNext();
    store.mutate((s) => {
      fabricateNews(s);
    });
  }, CHECK_MS);
}

export function stopNewsTicker(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
