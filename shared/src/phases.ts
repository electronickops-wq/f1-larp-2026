import type { PhaseStep, PhaseKind } from './types.js';

/**
 * Жёсткая последовательность фаз игры.
 * Переключает её только директор ФИА из админ-панели.
 *
 * LOBBY
 * СЕЗОН 1: (Паддок → Квалификация → Гонка → Итоги) × 3
 * МЕЖСЕЗОНЬЕ
 * СЕЗОН 2: (Паддок → Квалификация → Гонка → Итоги) × 3
 * ФИНАЛ
 */
function buildPhases(): PhaseStep[] {
  const steps: PhaseStep[] = [];
  let index = 0;

  const push = (
    kind: PhaseKind,
    season: 0 | 1 | 2,
    race: 0 | 1 | 2 | 3,
    titleKey: string,
  ) => {
    steps.push({ index: index++, kind, season, race, titleKey });
  };

  push('LOBBY', 0, 0, 'phase.lobby');

  for (const season of [1, 2] as const) {
    for (const race of [1, 2, 3] as const) {
      push('PADDOCK', season, race, 'phase.paddock');
      push('QUALIFYING', season, race, 'phase.qualifying');
      push('RACE', season, race, 'phase.race');
      push('RACE_RESULTS', season, race, 'phase.results');
    }
    if (season === 1) push('OFFSEASON', 0, 0, 'phase.offseason');
  }

  push('FINALE', 0, 0, 'phase.finale');

  return steps;
}

export const PHASES: PhaseStep[] = buildPhases();

export const PHASE_COUNT = PHASES.length;

export function getPhase(index: number): PhaseStep {
  const clamped = Math.max(0, Math.min(PHASE_COUNT - 1, index));
  return PHASES[clamped]!;
}

/** Индекс первой фазы указанного вида в указанном сезоне/гонке. */
export function findPhaseIndex(
  kind: PhaseKind,
  season: 0 | 1 | 2,
  race: 0 | 1 | 2 | 3,
): number {
  const found = PHASES.find(
    (p) => p.kind === kind && p.season === season && p.race === race,
  );
  return found ? found.index : 0;
}

/** Сезон, к которому относится фаза (межсезонье и финал наследуют предыдущий сезон). */
export function effectiveSeason(index: number): 1 | 2 {
  const phase = getPhase(index);
  if (phase.season !== 0) return phase.season;
  // Лобби → сезон 1; межсезонье закрывает сезон 1; финал закрывает сезон 2.
  if (phase.kind === 'LOBBY') return 1;
  if (phase.kind === 'OFFSEASON') return 1;
  return 2;
}
