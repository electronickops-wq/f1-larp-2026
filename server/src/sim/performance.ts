import { clamp, type BalanceConfig, type Driver, type Team } from '@f1/shared';

/**
 * Единая точка, где прокачка превращается в цифры.
 * Все части симуляции (квалификация, гонка, надёжность, QTE) считают отсюда,
 * чтобы правки баланса не расходились по коду.
 */

/** Сводный уровень болида 0..100+. */
export function carRating(team: Team | undefined): number {
  if (!team) return 60;
  return (
    team.baseCarLevel +
    team.upgrades.pace * 3 +
    team.upgrades.experimental * 4.5
  );
}

/**
 * Множитель темпа от болида. Разброс по гриду держим узким —
 * иначе разница между командами перекрывает вклад самих игроков.
 */
export function carPaceFactor(team: Team | undefined): number {
  return 0.96 + (carRating(team) / 100) * 0.07;
}

/** Множитель темпа от мастерства пилота. */
export function driverPaceFactor(rating: number): number {
  return 0.97 + (clamp(rating, 0, 100) / 100) * 0.05;
}

/** Вероятность пройти круг без отказа. Экспериментальный пакет её подтачивает. */
export function reliabilityPerLap(team: Team | undefined, cfg: BalanceConfig): number {
  if (!team) return cfg.reliabilityBase;
  const value =
    cfg.reliabilityBase +
    team.upgrades.reliability * 0.008 -
    team.upgrades.experimental * cfg.experimentalReliabilityHit;
  return clamp(value, 0.9, 0.999);
}

/** Ширина окна реакции в QTE, мс. */
export function qteWindowMs(team: Team | undefined, cfg: BalanceConfig, raining: boolean): number {
  const base = cfg.qteBaseWindowMs + (team?.upgrades.reaction ?? 0) * cfg.qteWindowPerReactionLevel;
  return Math.round(base * (raining ? cfg.qteRainWindowFactor : 1));
}

/** Насколько прощает мини-игра пит-стопа: 1 — без поблажек, меньше — легче. */
export function pitLeniency(team: Team | undefined): number {
  return clamp(1 - (team?.upgrades.pit ?? 0) * 0.12, 0.4, 1);
}

/** Базовое время круга трассы в квалификации, мс. */
export function baseLapMs(lengthKm: number): number {
  return Math.round(75_000 + lengthKm * 2_500);
}

/** Итоговый темп ИИ-пилота: болид × мастерство × форма на круге. */
export function botPaceFactor(driver: Driver, team: Team | undefined, form: number): number {
  return carPaceFactor(team) * driverPaceFactor(driver.rating) * form;
}
