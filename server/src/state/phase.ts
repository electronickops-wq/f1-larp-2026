import {
  getPhase,
  PHASE_COUNT,
  type GameState,
  type PhaseStep,
} from '@f1/shared';
import { store } from './store.js';

/**
 * Побочные эффекты входа в фазу.
 * Всё, что должно «обнулиться на новый паддок» или подготовиться к гонке, живёт здесь,
 * чтобы прыжок по фазам из дебаг-меню вёл себя так же, как обычное переключение.
 */
type PhaseHook = (state: GameState, phase: PhaseStep) => void;

const enterHooks: PhaseHook[] = [];

export function onPhaseEnter(hook: PhaseHook): void {
  enterHooks.push(hook);
}

/** Сброс паддочных счётчиков — лимиты «одна попытка за паддок» считаются отсюда. */
function resetPaddockCounters(state: GameState): void {
  for (const team of state.teams) {
    team.sponsorAttempts = 0;
    team.prAttempts = 0;
  }
  for (const driver of state.drivers) {
    driver.prAttempts = 0;
    driver.seriesEntered = false;
    driver.betsPlacedThisPaddock = 0;
  }
}

function applyPhaseEnter(state: GameState, phase: PhaseStep): void {
  switch (phase.kind) {
    case 'PADDOCK':
      resetPaddockCounters(state);
      state.series = null;
      state.timer = {
        startedAt: Date.now(),
        durationMs: state.config.paddockDurationMs,
        running: false,
      };
      break;
    case 'QUALIFYING':
      state.timer.running = false;
      break;
    case 'RACE':
      state.timer.running = false;
      break;
    default:
      state.timer.running = false;
      break;
  }

  for (const hook of enterHooks) hook(state, phase);
}

export function currentPhase(state: GameState = store.get()): PhaseStep {
  return getPhase(state.phaseIndex);
}

export function setPhase(index: number): PhaseStep {
  const clamped = Math.max(0, Math.min(PHASE_COUNT - 1, index));
  const phase = getPhase(clamped);
  store.mutate((state) => {
    state.phaseIndex = clamped;
    applyPhaseEnter(state, phase);
  });
  return phase;
}

export function nextPhase(): PhaseStep {
  return setPhase(store.get().phaseIndex + 1);
}

export function prevPhase(): PhaseStep {
  return setPhase(store.get().phaseIndex - 1);
}

/** Трасса текущей гонки. */
export function currentTrackId(state: GameState = store.get()): string {
  const phase = currentPhase(state);
  const season = phase.season === 0 ? 1 : phase.season;
  const race = phase.race === 0 ? 1 : phase.race;
  return state.calendar[season - 1]?.[race - 1] ?? state.calendar[0]![0]!;
}
