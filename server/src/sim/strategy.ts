import type { Ack, Compound, GameState, Player, TeamStrategy } from '@f1/shared';
import { store } from '../state/store.js';

/** Сколько остановок обязан сделать комплект. */
export function requiredStops(compound: Compound): number {
  if (compound === 'SOFT') return 2;
  if (compound === 'HARD') return 1;
  return 1;
}

export function emptyStrategy(): TeamStrategy {
  return { compound: {}, stops: {}, ready: false };
}

/** Разумные круги остановок по умолчанию — чтобы бот-команда не встала колом. */
export function defaultStops(compound: Compound, totalLaps: number): number[] {
  const stops = requiredStops(compound);
  if (stops === 1) return [Math.round(totalLaps / 2)];
  return [Math.round(totalLaps / 3), Math.round((totalLaps * 2) / 3)];
}

function sanitizeStops(raw: number[], compound: Compound, totalLaps: number): number[] {
  const needed = requiredStops(compound);
  const cleaned = [...new Set(raw.map((n) => Math.round(n)))]
    .filter((n) => n >= 1 && n < totalLaps)
    .sort((a, b) => a - b)
    .slice(0, needed);
  // Недобор доливаем разумными значениями — гонка не должна ломаться из-за пустого ввода.
  if (cleaned.length < needed) {
    for (const lap of defaultStops(compound, totalLaps)) {
      if (cleaned.length >= needed) break;
      if (!cleaned.includes(lap)) cleaned.push(lap);
    }
    cleaned.sort((a, b) => a - b);
  }
  return cleaned;
}

export function setStrategy(
  player: Player,
  driverId: string,
  compound: Compound,
  stops: number[],
): Ack {
  if (player.role !== 'director' || !player.teamId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }

  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state: GameState) => {
    const race = state.race;
    if (!race || race.status !== 'SETUP') return;
    const driver = state.drivers.find((d) => d.id === driverId);
    if (!driver || driver.teamId !== player.teamId) {
      result = { ok: false, errorKey: 'err.badTarget' };
      return;
    }
    if (compound !== 'SOFT' && compound !== 'HARD') {
      result = { ok: false, errorKey: 'err.badTarget' };
      return;
    }

    const strategy = race.strategies[player.teamId!] ?? emptyStrategy();
    strategy.compound[driverId] = compound;
    strategy.stops[driverId] = sanitizeStops(stops, compound, race.totalLaps);
    race.strategies[player.teamId!] = strategy;

    const car = race.cars[driverId];
    if (car) {
      car.compound = compound;
      car.plannedStops = strategy.stops[driverId]!;
    }

    result = { ok: true, messageKey: 'common.saved' };
  });
  return result;
}

export function setStrategyReady(player: Player): Ack {
  if (player.role !== 'director' || !player.teamId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state: GameState) => {
    const race = state.race;
    if (!race || race.status !== 'SETUP') return;
    const strategy = race.strategies[player.teamId!] ?? emptyStrategy();
    strategy.ready = true;
    race.strategies[player.teamId!] = strategy;
    result = { ok: true, messageKey: 'common.saved' };
  });
  return result;
}
