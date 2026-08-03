import {
  clamp,
  makeId,
  pick,
  randomInt,
  type CarState,
  type GameState,
  type QteChallenge,
  type QteKind,
  type QteResult,
} from '@f1/shared';
import { store } from '../state/store.js';
import { socketsOfPlayer } from '../socket.js';
import { qteWindowMs } from './performance.js';
import { overtakeChance, performOvertake } from './race.js';

interface Pending {
  challenge: QteChallenge;
  timeout: NodeJS.Timeout;
}

const pending = new Map<string, Pending>();
const schedulers = new Map<string, NodeJS.Timeout>();

/* ------------------------------------------------------------------ */
/*  Планировщик                                                        */
/* ------------------------------------------------------------------ */

/** Запускает поток QTE для всех игроков-пилотов, которые сейчас едут. */
export function scheduleQte(state: GameState): void {
  const race = state.race;
  if (!race) return;
  for (const car of Object.values(race.cars)) {
    const driver = state.drivers.find((d) => d.id === car.driverId);
    if (!driver?.isPlayer || !driver.playerId) continue;
    if (car.status !== 'RUNNING') continue;
    armNext(driver.id);
  }
}

function armNext(driverId: string): void {
  const existing = schedulers.get(driverId);
  if (existing) clearTimeout(existing);

  const cfg = store.get().config;
  const delay = randomInt(cfg.qteIntervalMinMs, cfg.qteIntervalMaxMs);
  schedulers.set(
    driverId,
    setTimeout(() => {
      const state = store.get();
      const car = state.race?.cars[driverId];
      if (!car || state.race?.status !== 'RUNNING') return;
      if (car.status !== 'RUNNING') {
        // В боксах QTE не выдаём, но поток не обрываем.
        armNext(driverId);
        return;
      }
      emitChallenge(state, car, pickKind(state));
      armNext(driverId);
    }, delay),
  );
}

function pickKind(state: GameState): QteKind {
  const raining = state.race?.weather === 'RAIN';
  const pool: QteKind[] = ['SHIFT_UP', 'SHIFT_DOWN', 'BATTERY', 'DEFEND'];
  if (raining) pool.push('WET_CORRECTION', 'WET_CORRECTION');
  return pick(pool);
}

/* ------------------------------------------------------------------ */
/*  Выдача                                                             */
/* ------------------------------------------------------------------ */

function emitChallenge(
  state: GameState,
  car: CarState,
  kind: QteKind,
  rivalDriverId?: string,
): void {
  const driver = state.drivers.find((d) => d.id === car.driverId);
  if (!driver?.playerId) return;
  const team = state.teams.find((tm) => tm.id === car.teamId);
  const raining = state.race?.weather === 'RAIN';

  const windowMs = qteWindowMs(team, state.config, raining);
  // Обгон и защита требуют попадания в интервал, остальное — простой отклик.
  const isInterval = kind === 'OVERTAKE' || kind === 'BATTERY';
  const sweepMs = isInterval ? clamp(windowMs * 2.4, 1_200, 3_000) : windowMs;

  let targetFrom = 0;
  let targetTo = 1;
  if (isInterval) {
    // Ширина зелёной зоны зависит от эргономики кокпита.
    const width = clamp(0.16 + (team?.upgrades.reaction ?? 0) * 0.03, 0.12, 0.34);
    targetFrom = 0.35 + Math.random() * (0.6 - width);
    targetTo = targetFrom + width;
  }

  const challenge: QteChallenge = {
    id: makeId('qte'),
    driverId: car.driverId,
    kind,
    activeAt: Date.now() + 250,
    windowMs,
    targetFrom,
    targetTo,
    rivalDriverId,
    sweepMs,
  };

  // Незакрытый предыдущий вызов считается пропущенным.
  const previous = pending.get(car.driverId);
  if (previous) {
    clearTimeout(previous.timeout);
    applyOutcome(car.driverId, 'TIMEOUT', 0, previous.challenge);
  }

  const timeout = setTimeout(
    () => {
      const stale = pending.get(car.driverId);
      if (stale?.challenge.id !== challenge.id) return;
      pending.delete(car.driverId);
      applyOutcome(car.driverId, 'TIMEOUT', 0, challenge);
    },
    250 + sweepMs + 600,
  );

  pending.set(car.driverId, { challenge, timeout });
  for (const socket of socketsOfPlayer(driver.playerId)) {
    socket.emit('race:qte', challenge);
  }
}

/** Догнал соперника — получай шанс пройти его руками. */
export function triggerOvertakeQte(state: GameState, car: CarState, rivalDriverId: string): void {
  if (car.battery < 20) return;
  emitChallenge(state, car, 'OVERTAKE', rivalDriverId);
}

/** Хук на закрытие круга — место для будущих сюжетных QTE. */
export function onCarLapCompleted(_state: GameState, _car: CarState): void {
  /* пока ничего: поток QTE управляется таймером, а не кругами */
}

/* ------------------------------------------------------------------ */
/*  Приём результата                                                   */
/* ------------------------------------------------------------------ */

export function submitQteResult(driverId: string, result: QteResult): boolean {
  const entry = pending.get(driverId);
  if (!entry || entry.challenge.id !== result.challengeId) return false;
  clearTimeout(entry.timeout);
  pending.delete(driverId);
  applyOutcome(driverId, result.outcome, clamp(result.accuracy, 0, 1), entry.challenge);
  return true;
}

function applyOutcome(
  driverId: string,
  outcome: QteResult['outcome'],
  accuracy: number,
  challenge: QteChallenge,
): void {
  store.mutate(
    (state) => {
      const race = state.race;
      const car = race?.cars[driverId];
      if (!race || !car) return;
      const cfg = state.config;

      let delta = 0;
      switch (outcome) {
        case 'PERFECT':
          delta = cfg.qtePerfectGain;
          break;
        case 'GOOD':
          delta = cfg.qteGoodGain;
          break;
        case 'MISS':
          delta = -cfg.qteMissLoss;
          break;
        case 'TIMEOUT':
          delta = -cfg.qteTimeoutLoss;
          break;
      }

      car.performance = clamp(
        car.performance + delta,
        cfg.performanceMin,
        cfg.performanceMax,
      );

      if (challenge.kind === 'BATTERY') {
        // Удачный разгон батареи возвращает заряд, промах — тратит его впустую.
        car.battery = clamp(car.battery + (delta > 0 ? 8 : -6), 0, 100);
      }

      if (challenge.kind === 'OVERTAKE' && challenge.rivalDriverId) {
        car.battery = clamp(car.battery - 25, 0, 100);
        const rival = race.cars[challenge.rivalDriverId];

        // Качество нажатия задаёт шанс, а не исход: остальное решает темп машин.
        const quality =
          outcome === 'PERFECT' ? 1 : outcome === 'GOOD' ? clamp(accuracy, 0, 1) * 0.7 : 0;

        if (rival && quality > 0 && rival.status === 'RUNNING' && car.status === 'RUNNING') {
          if (Math.random() < overtakeChance(state, car, rival, quality)) {
            performOvertake(race, car, rival);
          }
        }
      }

      if (challenge.kind === 'WET_CORRECTION' && (outcome === 'MISS' || outcome === 'TIMEOUT')) {
        // Ошибка по мокрому — вылет за пределы трассы и потеря времени.
        car.lapProgress = Math.max(0, car.lapProgress - 0.012);
        car.distance = car.lap + car.lapProgress;
      }
    },
    { silent: true },
  );

  const driver = store.get().drivers.find((d) => d.id === driverId);
  if (driver?.playerId) {
    const performance = store.get().race?.cars[driverId]?.performance ?? 1;
    for (const socket of socketsOfPlayer(driver.playerId)) {
      socket.emit('race:qteResolved', {
        challengeId: challenge.id,
        outcome,
        accuracy,
        performance,
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Остановка                                                          */
/* ------------------------------------------------------------------ */

export function clearQteFor(driverId: string): void {
  const entry = pending.get(driverId);
  if (entry) {
    clearTimeout(entry.timeout);
    pending.delete(driverId);
  }
  const scheduler = schedulers.get(driverId);
  if (scheduler) {
    clearTimeout(scheduler);
    schedulers.delete(driverId);
  }
}

export function clearAllQte(): void {
  for (const driverId of [...pending.keys(), ...schedulers.keys()]) clearQteFor(driverId);
}
