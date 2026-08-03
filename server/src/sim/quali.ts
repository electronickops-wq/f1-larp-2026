import {
  clamp,
  gaussian,
  getTrack,
  type Ack,
  type GameState,
  type Player,
  type QualiState,
} from '@f1/shared';
import { store } from '../state/store.js';
import { currentPhase, currentTrackId } from '../state/phase.js';
import { baseLapMs, carPaceFactor, driverPaceFactor } from './performance.js';

const MAX_ATTEMPTS = 3;

/** Как сильно точность QTE перебивает базовое мастерство пилота. */
const ACCURACY_WEIGHT = 0.6;

export function createQuali(state: GameState): QualiState {
  return {
    trackId: currentTrackId(state),
    status: 'IDLE',
    best: {},
    attemptsUsed: {},
    maxAttempts: MAX_ATTEMPTS,
    grid: [],
    startedAt: Date.now(),
  };
}

/** Раскладывает время круга на три сектора — чисто для правдоподобия протокола. */
function splitSectors(totalMs: number): number[] {
  const s1 = totalMs * (0.3 + Math.random() * 0.04);
  const s2 = totalMs * (0.37 + Math.random() * 0.04);
  return [Math.round(s1), Math.round(s2), Math.round(totalMs - s1 - s2)];
}

function lapTimeFor(
  state: GameState,
  driverId: string,
  /** 0..1 — качество прохождения круга игроком; для ботов подставляется мастерство. */
  quality: number,
): number {
  const driver = state.drivers.find((d) => d.id === driverId);
  if (!driver) return 0;
  const team = state.teams.find((tm) => tm.id === driver.teamId);
  const track = getTrack(state.quali?.trackId ?? currentTrackId(state));

  const base = baseLapMs(track.lengthKm);
  const driverFactor = driverPaceFactor(
    clamp(driver.rating * (1 - ACCURACY_WEIGHT) + quality * 100 * ACCURACY_WEIGHT, 0, 100),
  );
  const factor = carPaceFactor(team) * driverFactor;
  // ±0.35% случайности — чтобы одинаковые машины не выдавали одинаковые времена.
  const noise = 1 + gaussian(0, 0.0035);
  return Math.round((base / factor) * noise);
}

function recordLap(state: GameState, driverId: string, timeMs: number, attempt: number): void {
  const quali = state.quali;
  if (!quali) return;
  const previous = quali.best[driverId];
  if (!previous || timeMs < previous.timeMs) {
    quali.best[driverId] = {
      driverId,
      timeMs,
      sectors: splitSectors(timeMs),
      attempt,
    };
  }
}

/** Круги ИИ-пилотов. Раскатываются постепенно — протокол на экране должен «жить». */
export function simulateBotLap(state: GameState, driverId: string): void {
  const driver = state.drivers.find((d) => d.id === driverId);
  if (!driver || driver.isPlayer) return;
  // Форма конкретной попытки: иногда бот привозит идеальный круг, иногда мажет.
  const quality = clamp(driver.rating / 100 + gaussian(0, 0.07), 0.3, 1);
  const time = lapTimeFor(state, driverId, quality);
  const attempt = (state.quali?.attemptsUsed[driverId] ?? 0) + 1;
  if (state.quali) state.quali.attemptsUsed[driverId] = attempt;
  recordLap(state, driverId, time, attempt);
}

/* ------------------------------------------------------------------ */
/*  Управление фазой                                                   */
/* ------------------------------------------------------------------ */

let botTimer: NodeJS.Timeout | null = null;

export function startQualifying(): Ack {
  const state = store.get();
  if (currentPhase(state).kind !== 'QUALIFYING') {
    return { ok: false, errorKey: 'err.notYourPhase' };
  }

  store.mutate((s) => {
    s.quali = createQuali(s);
    s.quali.status = 'RUNNING';
  });

  // Боты выкатывают круги вразнобой, тремя волнами — как настоящая сессия.
  stopBotTimer();
  const botIds = store
    .get()
    .drivers.filter((d) => d.teamId && !d.isPlayer && !d.careerEnded)
    .map((d) => d.id);

  const queue: string[] = [];
  for (let wave = 0; wave < MAX_ATTEMPTS; wave++) {
    for (const id of botIds) queue.push(id);
  }
  // Перемешиваем, чтобы порядок выездов не был предсказуемым.
  queue.sort(() => Math.random() - 0.5);

  let index = 0;
  botTimer = setInterval(() => {
    const driverId = queue[index++];
    if (!driverId) {
      stopBotTimer();
      return;
    }
    store.mutate((s) => {
      if (s.quali?.status !== 'RUNNING') return;
      simulateBotLap(s, driverId);
    });
  }, 700);

  return { ok: true };
}

function stopBotTimer(): void {
  if (!botTimer) return;
  clearInterval(botTimer);
  botTimer = null;
}

/** Игрок закончил свой круг: сектора приходят как точность 0..1. */
export function submitQualiAttempt(player: Player, sectors: number[]): Ack {
  if (player.role !== 'driver' || !player.driverId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }

  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    const quali = state.quali;
    if (!quali || quali.status !== 'RUNNING') return;

    const driverId = player.driverId!;
    const used = quali.attemptsUsed[driverId] ?? 0;
    if (used >= quali.maxAttempts) {
      result = { ok: false, errorKey: 'err.limitReached' };
      return;
    }

    const clean = sectors.slice(0, 3).map((v) => clamp(Number(v) || 0, 0, 1));
    while (clean.length < 3) clean.push(0);
    const quality = clean.reduce((sum, v) => sum + v, 0) / 3;

    quali.attemptsUsed[driverId] = used + 1;
    const time = lapTimeFor(state, driverId, quality);
    recordLap(state, driverId, time, used + 1);

    result = {
      ok: true,
      messageKey: 'quali.lapDone',
      params: { time, attemptsLeft: quali.maxAttempts - (used + 1) },
    };
  });
  return result;
}

/** Финализация: решётка по лучшим кругам, безлаповые — в хвост. */
export function finishQualifying(): Ack {
  stopBotTimer();
  store.mutate((state) => {
    const quali = state.quali;
    if (!quali) return;

    // Досимулируем тех ботов, кто не успел выехать, — пустых клеток быть не должно.
    for (const driver of state.drivers) {
      if (!driver.teamId || driver.careerEnded) continue;
      if (!driver.isPlayer && !quali.best[driver.id]) simulateBotLap(state, driver.id);
    }

    const entrants = state.drivers.filter((d) => d.teamId && !d.careerEnded);
    const withLap = entrants
      .filter((d) => quali.best[d.id])
      .sort((a, b) => quali.best[a.id]!.timeMs - quali.best[b.id]!.timeMs)
      .map((d) => d.id);
    const withoutLap = entrants.filter((d) => !quali.best[d.id]).map((d) => d.id);

    quali.grid = [...withLap, ...withoutLap];
    quali.status = 'FINISHED';
  });
  return { ok: true };
}

/** Текущий провизорный порядок — экран проектора обновляет его на лету. */
export function provisionalOrder(state: GameState): string[] {
  const quali = state.quali;
  if (!quali) return [];
  return Object.values(quali.best)
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((lap) => lap.driverId);
}
