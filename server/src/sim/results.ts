import {
  FASTEST_LAP_POINT,
  clamp,
  driverFullName,
  getTrack,
  makeId,
  pointsForPosition,
  type GameState,
  type RaceResult,
  type ResultEntry,
} from '@f1/shared';
import { store } from '../state/store.js';
import { newsBetExposed, newsRaceResult, addNews } from '../news/index.js';

/**
 * Протокол гонки: сырой порядок с трассы + штрафы ФИА и последствия саботажа.
 * Очки не начисляются, пока директор ФИА не утвердит результат.
 */
export function buildResult(state: GameState): RaceResult | null {
  const race = state.race;
  if (!race) return null;

  const cars = Object.values(race.cars);
  const finished = cars
    .filter((c) => c.status === 'FINISHED')
    .sort((a, b) => (a.finishedAtMs ?? 0) - (b.finishedAtMs ?? 0));
  const retired = cars
    .filter((c) => c.status !== 'FINISHED')
    .sort((a, b) => b.distance - a.distance);

  const rawOrder = [...finished, ...retired];

  // Штрафы этой гонки: сдвиг на N позиций назад.
  const penalties = state.penalties.filter(
    (p) => p.season === race.season && p.race === race.race,
  );

  const withPenalty = rawOrder.map((car, index) => {
    const applicable = penalties.filter((p) => p.driverId === car.driverId);
    const shift = applicable.reduce((sum, p) => sum + p.positions, 0);
    return { car, rawPosition: index + 1, adjusted: index + 1 + shift, shift };
  });

  withPenalty.sort((a, b) => {
    if (a.adjusted !== b.adjusted) return a.adjusted - b.adjusted;
    return a.rawPosition - b.rawPosition;
  });

  const leaderTime = finished[0]?.finishedAtMs ?? 0;

  const entries: ResultEntry[] = withPenalty.map((row, index) => {
    const car = row.car;
    const position = index + 1;
    const status = car.status === 'FINISHED' ? 'FINISHED' : 'DNF';
    const isFastest = race.fastestLap?.driverId === car.driverId;
    const points =
      status === 'FINISHED'
        ? pointsForPosition(position) +
          (isFastest && position <= 10 ? FASTEST_LAP_POINT : 0)
        : 0;

    return {
      driverId: car.driverId,
      teamId: car.teamId,
      position,
      points,
      status,
      fastestLap: isFastest,
      gapMs: status === 'FINISHED' ? Math.max(0, (car.finishedAtMs ?? 0) - leaderTime) : 0,
      rawPosition: row.rawPosition,
      penaltyPositions: row.shift,
    };
  });

  return {
    id: makeId('result'),
    season: race.season,
    race: race.race,
    trackId: race.trackId,
    entries,
    approved: false,
    finishedAt: Date.now(),
  };
}

/**
 * Кладёт протокол в состояние (или обновляет уже лежащий, если ФИА пересчитал).
 * Чистая функция — вызывается и из хука смены фазы, который уже внутри mutate().
 */
export function stageResultInto(state: GameState): void {
  const result = buildResult(state);
  if (!result) return;
  const existing = state.results.findIndex(
    (r) => r.season === result.season && r.race === result.race,
  );
  if (existing >= 0) {
    if (state.results[existing]!.approved) return;
    state.results[existing] = result;
  } else {
    state.results.push(result);
  }
}

export function stageResult(): void {
  store.mutate((state) => stageResultInto(state));
}

/**
 * Утверждение результата: очки, призовые, зарплаты, спонсорские выплаты,
 * репутация и развязка нелегальных ставок. Всё разом и один раз.
 */
export function approveResult(): { ok: boolean; errorKey?: string } {
  let ok = false;
  store.mutate((state) => {
    const race = state.race;
    const result = state.results.find(
      (r) => r.season === (race?.season ?? 0) && r.race === (race?.race ?? 0),
    );
    if (!result || result.approved) return;

    result.approved = true;
    ok = true;

    const cfg = state.config;
    const fieldSize = result.entries.length;
    const teamPoints = new Map<string, number>();

    for (const entry of result.entries) {
      const driver = state.drivers.find((d) => d.id === entry.driverId);
      const team = state.teams.find((tm) => tm.id === entry.teamId);
      if (!driver) continue;

      /* --- Призовые команде --- */
      if (team) {
        team.money += cfg.prizeMoneyByPosition[entry.position - 1] ?? 0;
        teamPoints.set(team.id, (teamPoints.get(team.id) ?? 0) + entry.points);
      }

      /* --- Зарплата пилоту --- */
      const salary = driver.contract.salaryPerRace;
      driver.money += salary;
      if (team) team.money -= salary;
      if (driver.contract.racesLeft > 0) driver.contract.racesLeft -= 1;

      /* --- Репутация --- */
      const repGain = cfg.reputationByPosition[entry.position - 1] ?? 0;
      const inBottom = entry.position > fieldSize - cfg.bottomPositionsPenaltyCount;
      const repDelta = repGain - (inBottom ? cfg.bottomPositionsRepLoss : 0);
      driver.reputation = clamp(driver.reputation + repDelta, 0, 100);
      if (team) team.reputation = clamp(team.reputation + Math.round(repDelta / 2), 0, 100);
    }

    /* --- Спонсорские выплаты --- */
    for (const team of state.teams) {
      const earned = teamPoints.get(team.id) ?? 0;
      for (const sponsor of team.sponsors) {
        if (sponsor.season !== result.season) continue;
        team.money += sponsor.perRace + sponsor.perPoint * earned;
      }
    }

    resolveBets(state, result);

    const winner = state.drivers.find((d) => d.id === result.entries[0]?.driverId);
    const second = state.drivers.find((d) => d.id === result.entries[1]?.driverId);
    const third = state.drivers.find((d) => d.id === result.entries[2]?.driverId);
    newsRaceResult(state, winner, second, third, getTrack(result.trackId).name);

    // Штрафы этой гонки отработали — дальше они не тянутся.
    state.penalties = state.penalties.filter(
      (p) => !(p.season === result.season && p.race === result.race),
    );
  });

  return ok ? { ok: true } : { ok: false, errorKey: 'err.notFound' };
}

/**
 * Ставки. Коэффициент фиксированный, но каждая ставка может всплыть —
 * тогда пилот теряет очки за сезон и половину репутации.
 */
function resolveBets(state: GameState, result: RaceResult): void {
  const winnerId = result.entries.find((e) => e.position === 1)?.driverId;

  for (const driver of state.drivers) {
    for (const bet of driver.bets) {
      if (bet.status !== 'OPEN') continue;
      if (bet.season !== result.season || bet.race !== result.race) continue;

      if (Math.random() < state.config.betExposureChance) {
        bet.status = 'EXPOSED';
        // Обнуляем очки за весь сезон — задним числом, во всех протоколах.
        for (const past of state.results) {
          if (past.season !== result.season) continue;
          for (const entry of past.entries) {
            if (entry.driverId === driver.id) entry.points = 0;
          }
        }
        driver.reputation = Math.floor(driver.reputation / 2);
        newsBetExposed(state, driver);
        continue;
      }

      if (bet.onDriverId === winnerId) {
        bet.status = 'WON';
        driver.money += bet.amount * bet.odds;
        addNews(state, {
          category: 'RUMOUR',
          truthful: false,
          tone: 'neutral',
          driverId: driver.id,
          headline: {
            ru: `${driverFullName(driver)} внезапно расплатился по старым долгам`,
            en: `${driverFullName(driver)} suddenly settles some old debts`,
          },
          body: {
            ru: 'Откуда деньги — в окружении пилота не уточняют.',
            en: 'Where the money came from, the driver’s camp will not say.',
          },
        });
      } else {
        bet.status = 'LOST';
      }
    }
  }
}
