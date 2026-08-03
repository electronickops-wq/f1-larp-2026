import type { GameState, Player, Role } from '@f1/shared';

export type Audience =
  | { kind: 'admin' }
  | { kind: 'screen' }
  | { kind: 'player'; player: Player }
  | { kind: 'anon' };

const REDACTED_MONEY = -1;

/**
 * Что клиент имеет право знать.
 *
 * Секреты игры (бюджеты соперников, установленные апгрейды, ставки, кто на кого настучал)
 * не должны уезжать на устройство даже «в невидимом виде» — иначе достаточно открыть
 * инструменты разработчика, чтобы сломать всю интригу.
 */
export function projectState(state: GameState, audience: Audience): GameState {
  if (audience.kind === 'admin') return state;

  const view: GameState = structuredClone(state);

  const ownTeamId =
    audience.kind === 'player' ? audience.player.teamId : null;
  const ownDriverId =
    audience.kind === 'player' ? audience.player.driverId : null;
  const role: Role | null = audience.kind === 'player' ? audience.player.role : null;

  /* --- Команды --- */
  for (const team of view.teams) {
    const isOwn = team.id === ownTeamId;
    // Бюджет — дело директора; пилоту он не показывается, даже в своей команде.
    const seesMoney = isOwn && role === 'director';

    if (audience.kind !== 'screen') {
      if (!seesMoney) team.money = REDACTED_MONEY;
      if (!isOwn) {
        // Спецификация болида соперника — то, ради чего затевается шпионаж.
        team.upgrades = { pace: -1, reliability: -1, reaction: -1, experimental: -1, pit: -1 };
        team.stolenTech = [];
        team.sponsors = [];
      }
    }
    if (audience.kind === 'screen') {
      // На проектор идут только те внутренности, которые не ломают интригу.
      team.stolenTech = [];
    }
  }

  /* --- Пилоты --- */
  for (const driver of view.drivers) {
    const isOwn = driver.id === ownDriverId;
    const isTeammate = role === 'director' && driver.teamId === ownTeamId;
    if (!isOwn && !isTeammate) {
      driver.money = REDACTED_MONEY;
      driver.properties = [];
    }
    // Ставки — только свои. Директор про ставки своих пилотов тоже не знает.
    if (!isOwn) driver.bets = [];
  }

  /* --- Тайные действия --- */
  view.pending = state.pending
    .filter((p) => audience.kind === 'player' && p.fromTeamId === ownTeamId)
    .map((p) => structuredClone(p));

  /* --- Новости: достоверность знает только ФИА --- */
  for (const item of view.news) {
    item.truthful = true;
  }

  /* --- Стратегия на гонку --- */
  if (view.race) {
    const strategies: typeof view.race.strategies = {};
    for (const [teamId, strategy] of Object.entries(view.race.strategies)) {
      if (audience.kind === 'screen' || teamId === ownTeamId) {
        strategies[teamId] = strategy;
      } else {
        // Соперники видят только факт готовности.
        strategies[teamId] = { compound: {}, stops: {}, ready: strategy.ready };
      }
    }
    view.race.strategies = strategies;
  }

  /* --- Коды персонажей --- */
  for (const player of view.players) {
    if (audience.kind !== 'player' || player.id !== audience.player.id) {
      player.code = '';
    }
  }

  return view;
}
