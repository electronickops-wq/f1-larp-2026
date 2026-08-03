import {
  clamp,
  driverFullName,
  type Ack,
  type Driver,
  type GameState,
  type SeriesId,
  type SeriesState,
} from '@f1/shared';
import { store } from '../state/store.js';
import { currentPhase } from '../state/phase.js';
import { getIo } from '../socket.js';
import { addNews } from '../news/index.js';

/** Какая серия идёт в паддоке перед какой гонкой. */
const SERIES_BY_RACE: Record<number, SeriesId> = {
  1: 'LE_MANS',
  2: 'NURBURGRING',
  3: 'INDY_500',
};

const ROUNDS = 3;
const RISK_WINDOW_MS = 20_000;
/** Сколько ждём нажатия после вспышки, прежде чем засчитать промах. */
const REACTION_LIMIT_MS = 3_000;

let roundTimer: NodeJS.Timeout | null = null;

export function seriesForRace(race: number): SeriesId {
  return SERIES_BY_RACE[race] ?? 'LE_MANS';
}

/** Заготовка на паддок: заявка открыта, механика ждёт отмашки ФИА. */
export function createSeries(state: GameState): SeriesState {
  const phase = currentPhase(state);
  return {
    id: seriesForRace(phase.race === 0 ? 1 : phase.race),
    status: 'OPEN',
    entrants: {},
    round: 0,
    flashAt: null,
    riskDeadline: null,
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
    // Ровное распределение по умолчанию — если игрок не успеет выбрать.
    risk: [4, 3, 3],
    submitted: false,
    roundScores: [],
    total: 0,
    crashed: false,
    crashRound: null,
  };
  return { ok: true, messageKey: 'action.series.entered' };
}

/** Тайная ставка риска: 10 очков на три стинта. */
export function submitRisk(driverId: string, risk: [number, number, number]): Ack {
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    const series = state.series;
    if (!series || series.status !== 'RISK_PHASE') return;
    const entrant = series.entrants[driverId];
    if (!entrant) {
      result = { ok: false, errorKey: 'err.forbidden' };
      return;
    }

    const clean = risk.map((v) => clamp(Math.round(Number(v) || 0), 0, 10)) as [
      number,
      number,
      number,
    ];
    const sum = clean[0] + clean[1] + clean[2];
    if (sum !== 10) {
      result = { ok: false, errorKey: 'series.riskSum' };
      return;
    }

    entrant.risk = clean;
    entrant.submitted = true;
    result = { ok: true, messageKey: 'common.saved' };
  });
  return result;
}

/* ------------------------------------------------------------------ */
/*  Ход мини-игры                                                      */
/* ------------------------------------------------------------------ */

export function startSeries(id: SeriesId): Ack {
  store.mutate((state) => {
    if (!state.series) state.series = createSeries(state);
    state.series.id = id;
    state.series.status = 'RISK_PHASE';
    state.series.riskDeadline = Date.now() + RISK_WINDOW_MS;
    state.series.round = 0;
  });

  clearRoundTimer();
  roundTimer = setTimeout(() => void nextSeriesRound(), RISK_WINDOW_MS);
  return { ok: true };
}

/** Запускает очередной раунд реакции: вспышка приходит всем в одну и ту же миллисекунду. */
export function nextSeriesRound(): Ack {
  clearRoundTimer();

  const state = store.get();
  const series = state.series;
  if (!series) return { ok: false, errorKey: 'err.notFound' };
  if (series.round >= ROUNDS) return finishSeries();

  // Задержка до вспышки случайна — угадать её нельзя.
  const flashAt = Date.now() + 2_000 + Math.round(Math.random() * 3_000);
  const round = series.round;

  store.mutate((s) => {
    if (!s.series) return;
    s.series.status = 'ROUND';
    s.series.flashAt = flashAt;
  });

  getIo().emit('series:flash', { round, flashAt });

  // Кто не нажал вовремя — промах, а на высоком риске это сход.
  roundTimer = setTimeout(
    () => {
      scoreMissing(round);
      store.mutate((s) => {
        if (s.series) s.series.round = round + 1;
      });
      if (round + 1 >= ROUNDS) finishSeries();
      else void nextSeriesRound();
    },
    flashAt - Date.now() + REACTION_LIMIT_MS + 500,
  );

  return { ok: true };
}

/** Приём реакции игрока. */
export function submitReaction(driverId: string, round: number, reactionMs: number): Ack {
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    const series = state.series;
    if (!series || series.status !== 'ROUND' || series.round !== round) return;
    const entrant = series.entrants[driverId];
    if (!entrant || entrant.crashed) return;
    if (entrant.roundScores[round] != null) {
      result = { ok: false, errorKey: 'err.limitReached' };
      return;
    }

    const risk = entrant.risk[round] ?? 0;
    const reaction = clamp(Math.round(reactionMs), 90, REACTION_LIMIT_MS);
    // Быстрее — больше очков; риск умножает выигрыш.
    const score = Math.round((600 / reaction) * 100 * (1 + risk / 10));
    entrant.roundScores[round] = score;
    entrant.total += score;
    result = { ok: true, messageKey: 'series.roundScore', params: { score } };
  });
  return result;
}

function scoreMissing(round: number): void {
  store.mutate((state) => {
    const series = state.series;
    if (!series) return;
    for (const entrant of Object.values(series.entrants)) {
      if (entrant.crashed) continue;
      if (entrant.roundScores[round] != null) continue;
      entrant.roundScores[round] = 0;
      // Прозевать вспышку на высоком риске — значит сложить машину.
      if ((entrant.risk[round] ?? 0) >= state.config.seriesCrashRiskThreshold) {
        entrant.crashed = true;
        entrant.crashRound = round;
      }
    }
  });
}

/* ------------------------------------------------------------------ */
/*  Итоги                                                              */
/* ------------------------------------------------------------------ */

export function finishSeries(): Ack {
  clearRoundTimer();

  store.mutate((state) => {
    const series = state.series;
    if (!series || series.status === 'FINISHED') return;
    series.status = 'FINISHED';
    series.flashAt = null;

    const ranked = Object.values(series.entrants)
      .slice()
      .sort((a, b) => {
        if (a.crashed !== b.crashed) return a.crashed ? 1 : -1;
        return b.total - a.total;
      });

    series.standings = ranked.map((entrant, index) => ({
      driverId: entrant.driverId,
      total: entrant.total,
      position: index + 1,
    }));

    const payoutShare = [1, 0.6, 0.35];
    ranked.forEach((entrant, index) => {
      const driver = state.drivers.find((d) => d.id === entrant.driverId);
      if (!driver) return;
      if (entrant.crashed) {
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

    const crashed = ranked.filter((e) => e.crashed);
    for (const entrant of crashed) {
      const driver = state.drivers.find((d) => d.id === entrant.driverId);
      if (!driver) continue;
      addNews(state, {
        category: 'SERIES',
        truthful: true,
        tone: 'negative',
        driverId: driver.id,
        headline: {
          ru: `${driverFullName(driver)} разбил машину на ${seriesNameRu(series.id)}`,
          en: `${driverFullName(driver)} crashes out of the ${seriesNameEn(series.id)}`,
        },
        body: {
          ru: 'Пилот цел, но команда Формулы-1 в ярости от лишнего риска.',
          en: 'The driver is unhurt, but their F1 team is furious about the extra risk.',
        },
      });
    }
  });

  return { ok: true };
}

function clearRoundTimer(): void {
  if (!roundTimer) return;
  clearTimeout(roundTimer);
  roundTimer = null;
}

function seriesNameRu(id: SeriesId): string {
  return id === 'LE_MANS' ? '24 часах Ле-Мана' : id === 'NURBURGRING' ? '24 часах Нюрбургринга' : 'Инди 500';
}

function seriesNameEn(id: SeriesId): string {
  return id === 'LE_MANS' ? '24 Hours of Le Mans' : id === 'NURBURGRING' ? '24 Hours of Nürburgring' : 'Indianapolis 500';
}
