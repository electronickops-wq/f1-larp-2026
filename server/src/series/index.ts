import {
  clamp,
  driverFullName,
  type Ack,
  type Driver,
  type GameState,
  type Player,
  type SeriesId,
  type SeriesState,
} from '@f1/shared';
import { store } from '../state/store.js';
import { currentPhase } from '../state/phase.js';
import { addNews } from '../news/index.js';

/**
 * Сторонние серии — Ле-Ман, Нюрбургринг, Инди 500.
 *
 * Механика одна и та же и совпадает с квалификацией: три сектора на бегущей
 * полосе, решает близость к центру зоны. Раньше здесь была отдельная схема
 * со скрытой ставкой риска и раундами реакции — её приходилось объяснять
 * заново посреди паддока, и она жила своей жизнью в отрыве от остальной игры.
 */

/** Какая серия идёт в паддоке перед какой гонкой. */
const SERIES_BY_RACE: Record<number, SeriesId> = {
  1: 'LE_MANS',
  2: 'NURBURGRING',
  3: 'INDY_500',
};

/** Насколько итог зависит от рук игрока, а не от мастерства пилота. */
const ACCURACY_WEIGHT = 0.7;

export function seriesForRace(race: number): SeriesId {
  return SERIES_BY_RACE[race] ?? 'LE_MANS';
}

/** Заготовка на паддок: заявка открыта, старт по отмашке ФИА. */
export function createSeries(state: GameState): SeriesState {
  const phase = currentPhase(state);
  return {
    id: seriesForRace(phase.race === 0 ? 1 : phase.race),
    status: 'OPEN',
    entrants: {},
    standings: [],
    season: phase.season === 0 ? 1 : phase.season,
    race: phase.race === 0 ? 1 : phase.race,
  };
}

/* ------------------------------------------------------------------ */
/*  Заявка                                                             */
/* ------------------------------------------------------------------ */

export function enterSeries(state: GameState, driver: Driver): Ack {
  const series = state.series;
  if (!series || series.status !== 'OPEN') return { ok: false, errorKey: 'err.notYourPhase' };
  if (driver.seriesEntered) return { ok: false, errorKey: 'err.limitReached' };

  driver.seriesEntered = true;
  series.entrants[driver.id] = {
    driverId: driver.id,
    sectorScores: [],
    submitted: false,
    total: 0,
  };
  return { ok: true, messageKey: 'action.series.entered' };
}

/* ------------------------------------------------------------------ */
/*  Ход заезда                                                         */
/* ------------------------------------------------------------------ */

export function startSeries(id: SeriesId): Ack {
  store.mutate((state) => {
    if (!state.series) state.series = createSeries(state);
    state.series.id = id;
    state.series.status = 'RUNNING';
  });
  return { ok: true };
}

/** Круг игрока: три точности 0..1, как в квалификации. */
export function submitSeriesLap(player: Player, sectors: number[]): Ack {
  if (player.role !== 'driver' || !player.driverId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }

  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };

  store.mutate((state) => {
    const series = state.series;
    if (!series || series.status !== 'RUNNING') return;

    const entrant = series.entrants[player.driverId!];
    if (!entrant) {
      result = { ok: false, errorKey: 'err.forbidden' };
      return;
    }
    if (entrant.submitted) {
      result = { ok: false, errorKey: 'err.limitReached' };
      return;
    }

    const clean = sectors.slice(0, 3).map((v) => clamp(Number(v) || 0, 0, 1));
    while (clean.length < 3) clean.push(0);

    const driver = state.drivers.find((d) => d.id === player.driverId);
    const quality = clean.reduce((sum, v) => sum + v, 0) / 3;
    const skill = (driver?.rating ?? 70) / 100;

    entrant.sectorScores = clean;
    entrant.submitted = true;
    // Руки решают, но и класс пилота кое-что значит.
    entrant.total = Math.round(
      (quality * ACCURACY_WEIGHT + skill * (1 - ACCURACY_WEIGHT)) * 10_000,
    );

    result = { ok: true, messageKey: 'series.lapDone', params: { score: entrant.total } };

    // Все сдали круги — подводим итоги, не дожидаясь ведущего.
    if (Object.values(series.entrants).every((e) => e.submitted)) {
      finishSeriesInto(state);
    }
  });

  return result;
}

/* ------------------------------------------------------------------ */
/*  Итоги                                                              */
/* ------------------------------------------------------------------ */

export function finishSeries(): Ack {
  store.mutate((state) => finishSeriesInto(state));
  return { ok: true };
}

function finishSeriesInto(state: GameState): void {
  const series = state.series;
  if (!series || series.status === 'FINISHED') return;
  series.status = 'FINISHED';

  const ranked = Object.values(series.entrants)
    .slice()
    .sort((a, b) => b.total - a.total || a.driverId.localeCompare(b.driverId));

  series.standings = ranked.map((entrant, index) => ({
    driverId: entrant.driverId,
    total: entrant.total,
    position: index + 1,
  }));

  const payoutShare = [1, 0.6, 0.35];
  ranked.forEach((entrant, index) => {
    const driver = state.drivers.find((d) => d.id === entrant.driverId);
    if (!driver) return;

    // Не выехал на круг вовсе — это провал, а не нейтральный результат.
    if (!entrant.submitted) {
      driver.reputation = clamp(driver.reputation - 4, 0, 100);
      return;
    }

    const share = payoutShare[index] ?? 0;
    if (!share) return;
    driver.money += Math.round(state.config.seriesWinMoney * share);
    driver.reputation = clamp(
      driver.reputation + Math.round(state.config.seriesWinReputation * share),
      0,
      100,
    );
  });

  const winner = state.drivers.find((d) => d.id === ranked[0]?.driverId);
  if (winner) {
    addNews(state, {
      category: 'SERIES',
      truthful: true,
      tone: 'positive',
      driverId: winner.id,
      teamId: winner.teamId ?? undefined,
      weight: 4,
      headline: {
        ru: `${driverFullName(winner)} побеждает — ${seriesNameRu(series.id)}`,
        en: `${driverFullName(winner)} wins the ${seriesNameEn(series.id)}`,
      },
      body: {
        ru: 'Выступление на стороне не помешало подготовке к этапу — по крайней мере, так говорит команда.',
        en: 'The outside programme did not disturb the weekend preparation — or so the team says.',
      },
    });
  }

  for (const entrant of ranked.filter((e) => !e.submitted)) {
    const driver = state.drivers.find((d) => d.id === entrant.driverId);
    if (!driver) continue;
    addNews(state, {
      category: 'SERIES',
      truthful: true,
      tone: 'negative',
      driverId: driver.id,
      headline: {
        ru: `${driverFullName(driver)} так и не выехал на круг — ${seriesNameRu(series.id)}`,
        en: `${driverFullName(driver)} never set a lap at the ${seriesNameEn(series.id)}`,
      },
      body: {
        ru: 'Команда Формулы-1 в ярости от потраченного впустую уик-энда.',
        en: 'Their F1 team is furious about a wasted weekend.',
      },
    });
  }
}

function seriesNameRu(id: SeriesId): string {
  return id === 'LE_MANS'
    ? '24 часах Ле-Мана'
    : id === 'NURBURGRING'
      ? '24 часах Нюрбургринга'
      : 'Инди 500';
}

function seriesNameEn(id: SeriesId): string {
  return id === 'LE_MANS'
    ? '24 Hours of Le Mans'
    : id === 'NURBURGRING'
      ? '24 Hours of Nürburgring'
      : 'Indianapolis 500';
}
