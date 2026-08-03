import {
  FASTEST_LAP_POINT,
  clamp,
  driverFullName,
  getTrack,
  makeId,
  pointsForPosition,
  type Ack,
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

  /**
   * Порядок должен быть один и тот же при каждом пересчёте.
   *
   * Раньше все со статусом FINISHED сортировались по finishedAtMs, но у машин,
   * классифицированных принудительно, это время почти совпадает: raceTimeMs
   * тикает одинаково у всех, независимо от пройденной дистанции. Из-за этого
   * протокол пересобирался в новом порядке и результаты «прыгали».
   *
   * Теперь настоящие финишёры — те, кто реально проехал дистанцию, — идут по
   * времени, остальные по дистанции, а стартовая позиция служит устойчивым
   * разрешением ничьих.
   */
  const wentTheDistance = (c: (typeof cars)[number]) =>
    c.status === 'FINISHED' && c.lap >= race.totalLaps;

  const finished = cars
    .filter(wentTheDistance)
    .sort(
      (a, b) =>
        (a.finishedAtMs ?? 0) - (b.finishedAtMs ?? 0) || a.gridPosition - b.gridPosition,
    );

  const retired = cars
    .filter((c) => !wentTheDistance(c))
    .sort((a, b) => b.distance - a.distance || a.gridPosition - b.gridPosition);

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
    const current = state.results[existing]!;
    // Утверждённый протокол неприкосновенен, поправленный руками — тоже.
    if (current.approved || current.manuallyEdited) return;
    state.results[existing] = result;
  } else {
    state.results.push(result);
  }
}

/**
 * Ручная перестановка пилота в протоколе.
 *
 * Страховка для ведущего: если движок всё-таки соврал, порядок можно поправить
 * до утверждения, не лазая в дебаг. Очки и разрывы пересчитываются под новый порядок.
 */
export function moveResultEntry(driverId: string, delta: number): Ack {
  let result: Ack = { ok: false, errorKey: 'err.notFound' };

  store.mutate((state) => {
    const race = state.race;
    const protocol = state.results.find(
      (r) => r.season === (race?.season ?? 0) && r.race === (race?.race ?? 0),
    );
    if (!protocol) return;
    if (protocol.approved) {
      result = { ok: false, errorKey: 'err.unavailable' };
      return;
    }

    const from = protocol.entries.findIndex((e) => e.driverId === driverId);
    if (from < 0) return;
    const to = clamp(from + delta, 0, protocol.entries.length - 1);
    if (to === from) {
      result = { ok: true, messageKey: 'common.saved' };
      return;
    }

    const [moved] = protocol.entries.splice(from, 1);
    protocol.entries.splice(to, 0, moved!);
    protocol.manuallyEdited = true;

    renumber(state, protocol);
    result = { ok: true, messageKey: 'common.saved' };
  });

  return result;
}

/** Пересчёт позиций, очков и разрывов после перестановки. */
function renumber(state: GameState, protocol: RaceResult): void {
  const leaderGap = protocol.entries[0]?.gapMs ?? 0;

  protocol.entries.forEach((entry, index) => {
    entry.position = index + 1;
    entry.points =
      entry.status === 'FINISHED'
        ? pointsForPosition(entry.position) +
          (entry.fastestLap && entry.position <= 10 ? FASTEST_LAP_POINT : 0)
        : 0;
    // Разрыв считаем от нового лидера, чтобы таблица не противоречила сама себе.
    entry.gapMs = entry.status === 'FINISHED' ? Math.max(0, entry.gapMs - leaderGap) : 0;
  });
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
