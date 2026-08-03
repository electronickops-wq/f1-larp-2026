import {
  clamp,
  gaussian,
  getTrack,
  makeId,
  START_LIGHTS,
  type Ack,
  type CarState,
  type Compound,
  type GameState,
  type RaceEvent,
  type RaceState,
  type SafetyCarState,
} from '@f1/shared';
import { store } from '../state/store.js';
import { currentPhase, currentTrackId } from '../state/phase.js';
import {
  carPaceFactor,
  driverPaceFactor,
  reliabilityPerLap,
} from './performance.js';
import { defaultStops, emptyStrategy, requiredStops } from './strategy.js';
import { broadcastRaceTick, emitRaceInit, emitLights, emitPitChallenge } from './broadcast.js';
import {
  onCarLapCompleted,
  scheduleQte,
  clearQteFor,
  clearAllQte,
  triggerOvertakeQte,
} from './qte.js';

const TICK_MS = 50;
/** Телеметрия уходит клиентам вдвое реже симуляции — 10 кадров в секунду хватает глазу. */
const BROADCAST_EVERY = 2;
/** Сколько ждём отставших после финиша лидера, прежде чем закрыть протокол. */
const FINISH_GRACE_MS = 15_000;

interface CarRuntime {
  /** Когда можно снова разыгрывать обгон, мс от старта гонки. */
  overtakeCooldown: number;
  /** Активный вызов пит-стопа. */
  pitChallengeId: string | null;
  /** Форма ИИ-пилота на текущем круге. */
  form: number;
}

const runtime = new Map<string, CarRuntime>();

let loop: NodeJS.Timeout | null = null;
let tickCounter = 0;
let finishDeadline: number | null = null;

/* ------------------------------------------------------------------ */
/*  Создание гонки                                                     */
/* ------------------------------------------------------------------ */

export function createRace(state: GameState): RaceState {
  const phase = currentPhase(state);
  const trackId = currentTrackId(state);
  const totalLaps = state.config.totalLaps;

  // Порядок с квалификации; если её не было — по силе связки «болид + пилот».
  const gridFromQuali = state.quali?.grid ?? [];
  const entrants = state.drivers.filter((d) => d.teamId && !d.careerEnded);
  const ordered = gridFromQuali.length
    ? gridFromQuali.filter((id) => entrants.some((d) => d.id === id))
    : entrants
        .slice()
        .sort((a, b) => {
          const ta = state.teams.find((tm) => tm.id === a.teamId);
          const tb = state.teams.find((tm) => tm.id === b.teamId);
          return (
            carPaceFactor(tb) * driverPaceFactor(b.rating) -
            carPaceFactor(ta) * driverPaceFactor(a.rating)
          );
        })
        .map((d) => d.id);

  const cars: Record<string, CarState> = {};
  const strategies: RaceState['strategies'] = {};

  ordered.forEach((driverId, index) => {
    const driver = state.drivers.find((d) => d.id === driverId)!;
    const team = state.teams.find((tm) => tm.id === driver.teamId);
    // Ботовские команды сразу получают рабочую стратегию, игровые заполняют сами.
    const compound: Compound = team?.isPlayerTeam ? 'HARD' : Math.random() < 0.5 ? 'SOFT' : 'HARD';
    const stops = defaultStops(compound, totalLaps);

    cars[driverId] = {
      driverId,
      teamId: driver.teamId,
      lap: 0,
      lapProgress: 0,
      distance: 0,
      position: index + 1,
      gridPosition: index + 1,
      compound,
      tyreAge: 0,
      stopsMade: 0,
      plannedStops: stops,
      status: 'GRID',
      pitTimeLeft: 0,
      battery: 100,
      performance: 1,
      lastLapMs: 0,
      bestLapMs: 0,
      gapAheadMs: 0,
      gapLeaderMs: 0,
      penaltySeconds: 0,
      dnfReasonKey: null,
      startReactionMs: null,
      jumpStart: false,
      finishedAtMs: null,
      raceTimeMs: 0,
    };

    if (driver.teamId) {
      const strategy = strategies[driver.teamId] ?? emptyStrategy();
      strategy.compound[driverId] = compound;
      strategy.stops[driverId] = stops;
      // Команды под ботами готовы сразу — ждать от них нечего.
      strategy.ready = !team?.isPlayerTeam;
      strategies[driver.teamId] = strategy;
    }
  });

  return {
    trackId,
    totalLaps,
    status: 'SETUP',
    lightsOutAt: null,
    startedAt: null,
    tick: 0,
    cars,
    weather: 'DRY',
    safetyCar: 'NONE',
    events: [],
    strategies,
    leaderLap: 0,
    restartFromLap: 0,
    fastestLap: null,
    season: phase.season === 0 ? 1 : phase.season,
    race: phase.race === 0 ? 1 : phase.race,
  };
}

function resetRuntime(race: RaceState): void {
  runtime.clear();
  for (const driverId of Object.keys(race.cars)) {
    runtime.set(driverId, { overtakeCooldown: 0, pitChallengeId: null, form: 1 });
  }
}

/* ------------------------------------------------------------------ */
/*  Старт                                                              */
/* ------------------------------------------------------------------ */

/** Выкатываемся на решётку: клиенты получают состав и трассу. */
export function armRace(): Ack {
  const state = store.get();
  if (!state.race) return { ok: false, errorKey: 'err.notFound' };
  store.mutate((s) => {
    if (!s.race) return;
    s.race.status = 'GRID';
    for (const car of Object.values(s.race.cars)) {
      car.status = 'GRID';
      car.lapProgress = 0;
      car.distance = car.lap;
    }
  });
  resetRuntime(store.get().race!);
  emitRaceInit(store.get());
  return { ok: true };
}

/**
 * Гашение огней. Клиенту уходит абсолютное серверное время момента старта —
 * реакцию каждый считает у себя, поэтому пинг не даёт преимущества.
 */
export function startLights(): Ack {
  const state = store.get();
  if (!state.race) return { ok: false, errorKey: 'err.notFound' };

  const sequenceStartAt = Date.now() + 2_000;
  // Пять огней по секунде, затем непредсказуемая пауза — как в настоящей F1.
  const lightsOutAt =
    sequenceStartAt +
    START_LIGHTS.count * START_LIGHTS.stepMs +
    START_LIGHTS.holdMinMs +
    Math.round(Math.random() * (START_LIGHTS.holdMaxMs - START_LIGHTS.holdMinMs));

  store.mutate((s) => {
    if (!s.race) return;
    s.race.status = 'LIGHTS';
    s.race.lightsOutAt = lightsOutAt;
    for (const car of Object.values(s.race.cars)) {
      car.startReactionMs = null;
      car.jumpStart = false;
    }
  });

  emitLights(sequenceStartAt, lightsOutAt);

  setTimeout(() => beginRunning(), Math.max(0, lightsOutAt - Date.now()));
  return { ok: true };
}

function beginRunning(): void {
  store.mutate((state) => {
    const race = state.race;
    if (!race || race.status !== 'LIGHTS') return;
    race.status = 'RUNNING';
    race.startedAt = Date.now();
    applyStartPerformance(state);
    pushEvent(race, { kind: 'START', textKey: 'race.event.start' });
  });
  scheduleQte(store.get());
  startLoop();
}

/**
 * Старт: реакция игроков уже пришла в race:startReaction, ботам разыгрываем свою.
 * Хороший старт даёт небольшой задел по дистанции, фальстарт — потерю времени.
 */
function applyStartPerformance(state: GameState): void {
  const race = state.race;
  if (!race) return;

  for (const car of Object.values(race.cars)) {
    const driver = state.drivers.find((d) => d.id === car.driverId);
    car.status = 'RUNNING';

    if (car.jumpStart) {
      // Заглох двигатель: стартуем позже всех.
      car.raceTimeMs += state.config.jumpStartPenaltyMs;
      car.lapProgress = -0.02;
      pushEvent(race, {
        kind: 'START',
        driverId: car.driverId,
        textKey: 'race.event.jumpStart',
      });
      continue;
    }

    let reaction = car.startReactionMs;
    if (reaction == null) {
      // Бот: реакция зависит от мастерства.
      const skill = (driver?.rating ?? 70) / 100;
      reaction = clamp(420 - skill * 180 + gaussian(0, 60), 120, 900);
      car.startReactionMs = Math.round(reaction);
    }
    // 250 мс — эталон; каждые 100 мс отклонения стоят примерно полкорпуса.
    const delta = (250 - reaction) / 100;
    car.lapProgress = clamp(delta * 0.004, -0.012, 0.012);
    car.distance = car.lap + car.lapProgress;
  }
}

/** Фальстарт или честная реакция игрока. */
export function registerStartReaction(driverId: string, pressedAt: number): Ack {
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    const race = state.race;
    if (!race || race.status !== 'LIGHTS' || race.lightsOutAt == null) return;
    const car = race.cars[driverId];
    if (!car || car.startReactionMs != null || car.jumpStart) return;

    const delta = pressedAt - race.lightsOutAt;
    if (delta < 0) {
      car.jumpStart = true;
      result = { ok: true, messageKey: 'race.jumpStart' };
      return;
    }
    car.startReactionMs = Math.round(clamp(delta, 60, 2_000));
    result = { ok: true, messageKey: 'race.reaction', params: { ms: car.startReactionMs } };
  });
  return result;
}

/* ------------------------------------------------------------------ */
/*  Основной цикл                                                      */
/* ------------------------------------------------------------------ */

function startLoop(): void {
  stopLoop();
  tickCounter = 0;
  finishDeadline = null;
  loop = setInterval(() => step(), TICK_MS);
}

export function stopLoop(): void {
  if (!loop) return;
  clearInterval(loop);
  loop = null;
}

function step(): void {
  let finished = false;

  store.mutate(
    (state) => {
      const race = state.race;
      if (!race || race.status !== 'RUNNING') return;

      race.tick += 1;
      advanceCars(state, race);
      recomputeOrder(state, race);
      resolveTraffic(state, race);
      finished = checkFinish(state, race);
    },
    { silent: true },
  );

  tickCounter += 1;
  if (tickCounter % BROADCAST_EVERY === 0) broadcastRaceTick(store.get());

  if (finished) {
    stopLoop();
    clearAllQte();
    // Финальное состояние клиентам нужно целиком, а не компактным тиком.
    store.emit();
  }
}

function currentLapMs(state: GameState, car: CarState): number {
  const cfg = state.config;
  const race = state.race!;
  const driver = state.drivers.find((d) => d.id === car.driverId);
  const team = state.teams.find((tm) => tm.id === car.teamId);

  let factor =
    carPaceFactor(team) * driverPaceFactor(driver?.rating ?? 70) * car.performance;

  factor *= tyreFactor(car, state);

  if (race.safetyCar === 'SC') factor *= 0.55;
  else if (race.safetyCar === 'VSC') factor *= 0.75;

  return cfg.lapDurationMs / clamp(factor, 0.4, 1.6);
}

function tyreFactor(car: CarState, state: GameState): number {
  const cfg = state.config;
  const raining = state.race?.weather === 'RAIN';

  if (raining) {
    if (car.compound === 'WET') return 1 - car.tyreAge * cfg.hardDegPerLap * 0.5;
    return cfg.dryPaceInWet;
  }
  if (car.compound === 'WET') return cfg.wetPaceInDry;
  if (car.compound === 'SOFT') return cfg.softPaceBonus - car.tyreAge * cfg.softDegPerLap;
  return 1 - car.tyreAge * cfg.hardDegPerLap;
}

function advanceCars(state: GameState, race: RaceState): void {
  for (const car of Object.values(race.cars)) {
    if (car.status === 'DNF' || car.status === 'FINISHED') continue;

    car.raceTimeMs += TICK_MS;

    if (car.status === 'PIT_LANE') {
      car.pitTimeLeft -= TICK_MS;
      if (car.pitTimeLeft <= 0) {
        car.status = 'RUNNING';
        car.pitTimeLeft = 0;
        const rt = runtime.get(car.driverId);
        if (rt) rt.pitChallengeId = null;
      }
      continue;
    }

    // Батарея восстанавливается по ходу круга и тратится на обгоны.
    car.battery = clamp(car.battery + 0.07, 0, 100);

    const lapMs = currentLapMs(state, car);
    car.lapProgress += TICK_MS / lapMs;

    if (car.lapProgress >= 1) {
      car.lapProgress -= 1;
      completeLap(state, race, car, lapMs);
    }

    car.distance = car.lap + car.lapProgress;
  }
}

function completeLap(state: GameState, race: RaceState, car: CarState, lapMs: number): void {
  car.lap += 1;
  car.tyreAge += 1;
  car.lastLapMs = Math.round(lapMs);
  if (!car.bestLapMs || car.lastLapMs < car.bestLapMs) car.bestLapMs = car.lastLapMs;

  if (!race.fastestLap || car.lastLapMs < race.fastestLap.timeMs) {
    race.fastestLap = { driverId: car.driverId, timeMs: car.lastLapMs };
    pushEvent(race, {
      kind: 'FASTEST_LAP',
      driverId: car.driverId,
      textKey: 'race.event.fastestLap',
    });
  }

  race.leaderLap = Math.max(race.leaderLap, car.lap);

  // Финиш.
  if (car.lap >= race.totalLaps) {
    car.status = 'FINISHED';
    car.finishedAtMs = car.raceTimeMs;
    car.lapProgress = 0;
    clearQteFor(car.driverId);
    pushEvent(race, { kind: 'FINISH', driverId: car.driverId, textKey: 'race.event.finish' });
    return;
  }

  // Отказ техники.
  const team = state.teams.find((tm) => tm.id === car.teamId);
  if (Math.random() > reliabilityPerLap(team, state.config)) {
    car.status = 'DNF';
    car.dnfReasonKey = 'race.dnf.mechanical';
    clearQteFor(car.driverId);
    pushEvent(race, { kind: 'DNF', driverId: car.driverId, textKey: 'race.dnf.mechanical' });
    return;
  }

  // Плановая остановка.
  if (car.plannedStops.includes(car.lap) && car.stopsMade < requiredStops(car.compound)) {
    enterPit(state, car, car.compound === 'WET' ? 'WET' : car.compound);
  }

  onCarLapCompleted(state, car);

  // Форма ИИ-пилота гуляет от круга к кругу.
  const driver = state.drivers.find((d) => d.id === car.driverId);
  if (driver && !driver.isPlayer) {
    car.performance = clamp(1 + gaussian(0, 0.012), 0.96, 1.04);
  }
}

/** Заезд в боксы: время сначала берём пессимистичное, мини-игра директора его сокращает. */
export function enterPit(state: GameState, car: CarState, compound: Compound): void {
  const cfg = state.config;
  const team = state.teams.find((tm) => tm.id === car.teamId);

  car.status = 'PIT_LANE';
  car.stopsMade += 1;
  car.tyreAge = 0;
  car.compound = compound;
  car.pitTimeLeft = cfg.pitStopBaseMs + cfg.pitStopPenaltyMaxMs;

  pushEvent(state.race!, { kind: 'PIT', driverId: car.driverId, textKey: 'race.event.pit' });

  if (team?.isPlayerTeam && team.directorPlayerId) {
    const challengeId = emitPitChallenge(state, team, car);
    const rt = runtime.get(car.driverId);
    if (rt) rt.pitChallengeId = challengeId;
  } else {
    // Ботовская команда обслуживает машину сама, с разбросом по качеству.
    car.pitTimeLeft = cfg.pitStopBaseMs + Math.round(Math.random() * cfg.pitStopPenaltyMaxMs * 0.5);
  }
}

/** Итог мини-игры пит-стопа от директора. */
export function applyPitResult(
  driverId: string,
  challengeId: string,
  lostMs: number,
): void {
  store.mutate(
    (state) => {
      const car = state.race?.cars[driverId];
      const rt = runtime.get(driverId);
      if (!car || !rt || rt.pitChallengeId !== challengeId) return;
      const base = state.config.pitStopBaseMs;
      const remainingWork = base + clamp(lostMs, 0, state.config.pitStopPenaltyMaxMs);
      // Уже отстоянное в боксах время не возвращаем — сокращаем только остаток.
      const alreadySpent =
        base + state.config.pitStopPenaltyMaxMs - car.pitTimeLeft;
      car.pitTimeLeft = Math.max(200, remainingWork - alreadySpent);
      rt.pitChallengeId = null;
    },
    { silent: true },
  );
}

function recomputeOrder(state: GameState, race: RaceState): void {
  const cars = Object.values(race.cars);

  const running = cars
    .filter((c) => c.status !== 'DNF')
    .sort((a, b) => {
      // Финишировавшие всегда впереди, между собой — по времени финиша.
      if (a.status === 'FINISHED' && b.status === 'FINISHED') {
        return (a.finishedAtMs ?? 0) - (b.finishedAtMs ?? 0);
      }
      if (a.status === 'FINISHED') return -1;
      if (b.status === 'FINISHED') return 1;
      return b.distance - a.distance;
    });

  const retired = cars
    .filter((c) => c.status === 'DNF')
    .sort((a, b) => b.distance - a.distance);

  const leader = running[0];
  // Интервалы считаются по одной опорной длительности круга — темпу лидера.
  // Иначе медленная машина превращает ту же дистанцию в больший отрыв,
  // и в тайминговой башне интервалы перестают расти сверху вниз.
  const referenceLapMs = leader ? currentLapMs(state, leader) : state.config.lapDurationMs;

  [...running, ...retired].forEach((car, index) => {
    car.position = index + 1;
    if (!leader || car.status === 'DNF') {
      car.gapLeaderMs = 0;
      car.gapAheadMs = 0;
      return;
    }
    car.gapLeaderMs = Math.max(
      0,
      Math.round((leader.distance - car.distance) * referenceLapMs),
    );
    const ahead = index > 0 ? running[index - 1] : undefined;
    car.gapAheadMs = ahead
      ? Math.max(0, Math.round((ahead.distance - car.distance) * referenceLapMs))
      : 0;
  });
}

/** Грязный воздух и попытки обгона. */
function resolveTraffic(state: GameState, race: RaceState): void {
  const track = getTrack(race.trackId);
  const ordered = Object.values(race.cars)
    .filter((c) => c.status === 'RUNNING')
    .sort((a, b) => b.distance - a.distance);

  for (let i = 1; i < ordered.length; i++) {
    const car = ordered[i]!;
    const ahead = ordered[i - 1]!;
    const rt = runtime.get(car.driverId);
    if (!rt) continue;

    // В зоне грязного воздуха машина теряет темп, пока не пройдёт соперника.
    if (car.gapAheadMs > 0 && car.gapAheadMs < 700) {
      car.performance = clamp(car.performance * 0.9995, 0.8, 1.25);
    }

    if (car.gapAheadMs > 350 || race.safetyCar !== 'NONE') continue;
    if (car.raceTimeMs < rt.overtakeCooldown) continue;
    rt.overtakeCooldown = car.raceTimeMs + 4_000;

    const driver = state.drivers.find((d) => d.id === car.driverId);
    if (driver?.isPlayer) {
      // Игроку даём шанс обогнать руками.
      triggerOvertakeQte(state, car, ahead.driverId);
      continue;
    }

    const paceDelta = currentLapMs(state, ahead) - currentLapMs(state, car);
    const chance = clamp(
      0.08 + (paceDelta / 1_000) * 0.35 + track.overtaking * 0.18,
      0.02,
      0.6,
    );
    if (Math.random() < chance) performOvertake(race, car, ahead);
  }
}

/** Меняет местами дистанции — визуально это выглядит как проход по прямой. */
export function performOvertake(race: RaceState, car: CarState, ahead: CarState): void {
  const gap = ahead.distance - car.distance;
  if (gap < 0) return;
  car.distance = ahead.distance + 0.0015;
  car.lap = Math.floor(car.distance);
  car.lapProgress = car.distance - car.lap;
  ahead.distance -= 0.0005;
  ahead.lap = Math.floor(ahead.distance);
  ahead.lapProgress = ahead.distance - ahead.lap;

  pushEvent(race, {
    kind: 'OVERTAKE',
    driverId: car.driverId,
    otherDriverId: ahead.driverId,
    textKey: 'race.event.overtake',
  });
}

function checkFinish(state: GameState, race: RaceState): boolean {
  const cars = Object.values(race.cars);
  const anyFinished = cars.some((c) => c.status === 'FINISHED');
  const stillRunning = cars.filter((c) => c.status === 'RUNNING' || c.status === 'PIT_LANE');

  if (!stillRunning.length) {
    race.status = 'FINISHED';
    return true;
  }

  if (anyFinished) {
    finishDeadline ??= Date.now() + FINISH_GRACE_MS;
    if (Date.now() >= finishDeadline) {
      // Отставших классифицируем по пройденной дистанции.
      for (const car of stillRunning) {
        car.status = 'FINISHED';
        car.finishedAtMs = car.raceTimeMs;
      }
      race.status = 'FINISHED';
      return true;
    }
  }
  return false;
}

export function pushEvent(race: RaceState, event: Omit<RaceEvent, 'id' | 'ts'>): void {
  race.events.unshift({ id: makeId('ev'), ts: Date.now(), ...event });
  if (race.events.length > 120) race.events.length = 120;
}

/* ------------------------------------------------------------------ */
/*  Вмешательства ФИА                                                  */
/* ------------------------------------------------------------------ */

export function setWeather(rain: boolean): Ack {
  store.mutate((state) => {
    const race = state.race;
    if (!race) return;
    race.weather = rain ? 'RAIN' : 'DRY';
    pushEvent(race, {
      kind: rain ? 'RAIN_START' : 'RAIN_STOP',
      textKey: rain ? 'race.event.rainStart' : 'race.event.rainStop',
    });
    // В дождь ИИ-команды соображают быстро и уходят на дождевую резину.
    if (rain) {
      for (const car of Object.values(race.cars)) {
        const team = state.teams.find((tm) => tm.id === car.teamId);
        if (team?.isPlayerTeam) continue;
        if (car.status !== 'RUNNING' || car.compound === 'WET') continue;
        if (Math.random() < 0.7) enterPit(state, car, 'WET');
      }
    }
  });
  return { ok: true };
}

export function setSafetyCar(mode: SafetyCarState): Ack {
  store.mutate((state) => {
    const race = state.race;
    if (!race) return;
    race.safetyCar = mode;
    pushEvent(race, {
      kind: mode === 'NONE' ? 'GREEN' : mode,
      textKey:
        mode === 'SC' ? 'race.event.sc' : mode === 'VSC' ? 'race.event.vsc' : 'race.event.green',
    });
  });
  return { ok: true };
}

/** Красные флаги: гонка замирает, круги сохраняются, старт разыгрывается заново. */
export function redFlag(): Ack {
  stopLoop();
  clearAllQte();
  store.mutate((state) => {
    const race = state.race;
    if (!race) return;
    race.status = 'RED_FLAG';
    race.safetyCar = 'NONE';
    race.restartFromLap = race.leaderLap;
    pushEvent(race, { kind: 'RED_FLAG', textKey: 'race.event.redFlag' });

    // Порядок на рестарте — тот, что был на момент остановки.
    const order = Object.values(race.cars)
      .filter((c) => c.status !== 'DNF')
      .sort((a, b) => a.position - b.position);
    order.forEach((car, index) => {
      car.gridPosition = index + 1;
      car.lapProgress = 0;
      car.distance = car.lap;
      car.status = 'GRID';
      car.startReactionMs = null;
      car.jumpStart = false;
      clearQteFor(car.driverId);
    });
  });
  return { ok: true };
}

export function restartRace(): Ack {
  const state = store.get();
  if (!state.race || state.race.status !== 'RED_FLAG') {
    return { ok: false, errorKey: 'err.notYourPhase' };
  }
  return startLights();
}

export function forceDnf(driverId: string): Ack {
  store.mutate((state) => {
    const car = state.race?.cars[driverId];
    if (!car) return;
    car.status = 'DNF';
    car.dnfReasonKey = 'race.dnf.fia';
    clearQteFor(driverId);
    if (state.race) {
      pushEvent(state.race, { kind: 'DNF', driverId, textKey: 'race.dnf.fia' });
    }
  });
  return { ok: true };
}

export function finishRaceNow(): Ack {
  stopLoop();
  clearAllQte();
  store.mutate((state) => {
    const race = state.race;
    if (!race) return;
    for (const car of Object.values(race.cars)) {
      if (car.status === 'RUNNING' || car.status === 'PIT_LANE' || car.status === 'GRID') {
        car.status = 'FINISHED';
        car.finishedAtMs = car.raceTimeMs;
      }
    }
    race.status = 'FINISHED';
  });
  return { ok: true };
}

/** Внеплановый заезд в боксы по команде директора — например, под дождь. */
export function pitNow(teamId: string, driverId: string, compound: Compound): Ack {
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    const race = state.race;
    if (!race || race.status !== 'RUNNING') return;
    const car = race.cars[driverId];
    if (!car || car.teamId !== teamId) {
      result = { ok: false, errorKey: 'err.badTarget' };
      return;
    }
    if (car.status !== 'RUNNING') {
      result = { ok: false, errorKey: 'err.unavailable' };
      return;
    }
    enterPit(state, car, compound);
    result = { ok: true, messageKey: 'race.pitCalled' };
  });
  return result;
}

/** Перезапуск планировщика QTE после восстановления состояния. */
export function resumeIfRunning(): void {
  const state = store.get();
  if (state.race?.status === 'RUNNING') {
    resetRuntime(state.race);
    scheduleQte(state);
    startLoop();
  }
}

export { runtime as carRuntime };
