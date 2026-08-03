import {
  ROOMS,
  makeId,
  shuffle,
  type CarState,
  type GameState,
  type PitChallenge,
  type RaceInit,
  type RaceTick,
  type Team,
  type TickCar,
  type TickEvent,
} from '@f1/shared';
import { getIo, socketsOfPlayer, type TypedSocket } from '../socket.js';

const STATUS_CODE: Record<CarState['status'], number> = {
  GRID: 0,
  RUNNING: 1,
  PIT_LANE: 2,
  DNF: 3,
  FINISHED: 4,
};

const COMPOUND_CODE: Record<CarState['compound'], number> = {
  SOFT: 0,
  HARD: 1,
  WET: 2,
};

/**
 * Порядок id выводится из состояния, а не хранится отдельно.
 * Иначе перезапуск процесса или поздно подключившийся экран остаются без расшифровки тиков.
 */
function driverOrderOf(state: GameState): string[] {
  const race = state.race;
  if (!race) return [];
  return Object.values(race.cars)
    .sort((a, b) => a.gridPosition - b.gridPosition)
    .map((c) => c.driverId);
}

export function buildRaceInit(state: GameState): RaceInit | null {
  const race = state.race;
  if (!race) return null;
  const order = driverOrderOf(state);
  return {
    trackId: race.trackId,
    totalLaps: race.totalLaps,
    driverIds: order,
    teamIds: order.map((id) => race.cars[id]?.teamId ?? null),
  };
}

export function emitRaceInit(state: GameState): void {
  const init = buildRaceInit(state);
  if (init) getIo().emit('race:init', init);
}

/** Догоняющая отправка: телефон переподключился или проектор открыли посреди гонки. */
export function sendRaceInitTo(socket: TypedSocket, state: GameState): void {
  const init = buildRaceInit(state);
  if (init) socket.emit('race:init', init);
}

function packCar(car: CarState, index: number): TickCar {
  return [
    index,
    car.lap,
    Math.round(car.lapProgress * 10_000) / 10_000,
    car.position,
    STATUS_CODE[car.status],
    COMPOUND_CODE[car.compound],
    Math.round(car.battery),
    car.gapAheadMs,
    car.gapLeaderMs,
    car.tyreAge,
    Math.round(car.pitLaneProgress * 1_000) / 1_000,
  ];
}

/**
 * Компактная телеметрия: массив чисел вместо объектов.
 * 22 болида × 10 Гц по WebSocket — при обычном JSON это заметный трафик.
 */
export function broadcastRaceTick(state: GameState): void {
  const race = state.race;
  if (!race) return;

  const order = driverOrderOf(state);
  const indexOf = new Map(order.map((id, i) => [id, i]));

  const cars: TickCar[] = [];
  order.forEach((driverId, index) => {
    const car = race.cars[driverId];
    if (car) cars.push(packCar(car, index));
  });

  const events: TickEvent[] = race.events.slice(0, 6).map((event) => ({
    id: event.id,
    textKey: event.textKey,
    d: event.driverId ? indexOf.get(event.driverId) : undefined,
    o: event.otherDriverId ? indexOf.get(event.otherDriverId) : undefined,
  }));

  const tick: RaceTick = {
    tick: race.tick,
    ts: Date.now(),
    leaderLap: race.leaderLap,
    weather: race.weather === 'RAIN' ? 1 : 0,
    safetyCar: race.safetyCar === 'SC' ? 2 : race.safetyCar === 'VSC' ? 1 : 0,
    status: race.status,
    cars,
    fastestLap: race.fastestLap
      ? [indexOf.get(race.fastestLap.driverId) ?? -1, race.fastestLap.timeMs]
      : null,
    events,
  };

  getIo().emit('race:tick', tick);
}

export function emitLights(sequenceStartAt: number, lightsOutAt: number): void {
  getIo().emit('race:lights', { sequenceStartAt, lightsOutAt });
}

/**
 * Мини-игра замены колеса. Гайки пронумерованы вразнобой — жать надо по возрастанию.
 * Уровень прокачки «пит-крю» уменьшает цену ошибки уже на стороне сервера.
 */
export function emitPitChallenge(state: GameState, team: Team, car: CarState): string {
  const labels = shuffle([1, 2, 3, 4, 5]);
  // order[k] — индекс гайки, которую надо нажать k-й.
  const order = labels
    .map((label, index) => ({ label, index }))
    .sort((a, b) => a.label - b.label)
    .map((entry) => entry.index);

  const challenge: PitChallenge = {
    id: makeId('pit'),
    teamId: team.id,
    driverId: car.driverId,
    order,
    labels,
    startedAt: Date.now(),
    limitMs: state.config.pitStopBaseMs + state.config.pitStopPenaltyMaxMs,
  };

  if (team.directorPlayerId) {
    for (const socket of socketsOfPlayer(team.directorPlayerId)) {
      socket.emit('race:pit', challenge);
    }
  }
  return challenge.id;
}

export function emitToScreen(event: 'race:tick', payload: RaceTick): void {
  getIo().to(ROOMS.screen).emit(event, payload);
}
