import {
  clamp,
  driverFullName,
  getPropertyOffer,
  makeId,
  pick,
  SPONSOR_POOL,
  t,
  upgradeCost,
  type Ack,
  type Driver,
  type GameState,
  type Player,
  type PlayerAction,
  type Team,
  type UpgradeBranch,
} from '@f1/shared';
import { store } from '../state/store.js';
import { currentPhase } from '../state/phase.js';
import {
  addNews,
  maybeFabricate,
  newsPrDriver,
  newsPrTeam,
  newsProperty,
  newsSponsor,
  newsUpgrade,
} from '../news/index.js';
import { handleMarketAction } from '../market/actions.js';
import { setStrategy, setStrategyReady } from '../sim/strategy.js';
import { pitNow } from '../sim/race.js';
import { enterSeries } from '../series/index.js';

const REPUTATION_MAX = 100;

function ownTeam(state: GameState, player: Player): Team | undefined {
  return state.teams.find((tm) => tm.id === player.teamId);
}

function ownDriver(state: GameState, player: Player): Driver | undefined {
  return state.drivers.find((d) => d.id === player.driverId);
}

function inPaddock(state: GameState): boolean {
  return currentPhase(state).kind === 'PADDOCK';
}

function adjustReputation(entity: { reputation: number }, delta: number): void {
  entity.reputation = clamp(Math.round(entity.reputation + delta), 0, REPUTATION_MAX);
}

/* ------------------------------------------------------------------ */
/*  Диспетчер                                                          */
/* ------------------------------------------------------------------ */

export function handlePlayerAction(player: Player, action: PlayerAction): Ack {
  switch (action.type) {
    /* ------------------------- Директор ------------------------- */
    case 'upgrade.car':
      return requireDirector(player, (state, team) => upgradeCar(state, team, action.branch));
    case 'upgrade.bot':
      return requireDirector(player, (state, team) => upgradeBot(state, team, action.driverId));
    case 'sponsor.search':
      return requireDirector(player, (state, team) => searchSponsor(state, team));
    case 'pr.director':
      return requireDirector(player, (state, team) => prDirector(state, team));
    case 'covert.espionage':
      return requireDirector(player, (state, team) =>
        covert(state, team, 'ESPIONAGE', action.targetTeamId),
      );
    case 'covert.sabotage':
      return requireDirector(player, (state, team) =>
        covert(state, team, 'SABOTAGE', action.targetTeamId),
      );
    case 'covert.appeal':
      return requireDirector(player, (state, team) =>
        covert(state, team, 'APPEAL', action.accusedTeamId),
      );
    case 'strategy.set':
      return setStrategy(player, action.driverId, action.compound, action.stops);
    case 'strategy.ready':
      return setStrategyReady(player);
    case 'pit.now':
      if (player.role !== 'director' || !player.teamId) {
        return { ok: false, errorKey: 'err.forbidden' };
      }
      return pitNow(player.teamId, action.driverId);

    /* --------------------------- Пилот -------------------------- */
    case 'pr.driver':
      return requireDriver(player, (state, driver) => prDriver(state, driver));
    case 'property.buy':
      return requireDriver(player, (state, driver) => buyProperty(state, driver, action.offerId));
    case 'bet.place':
      return requireDriver(player, (state, driver) =>
        placeBet(state, driver, action.onDriverId, action.amount),
      );
    case 'series.enter':
      return requireDriver(player, (state, driver) => enterSeries(state, driver));

    /* ------------------------ Межсезонье ------------------------ */
    default:
      return handleMarketAction(player, action);
  }
}

/* ------------------------------------------------------------------ */
/*  Обёртки прав доступа                                               */
/* ------------------------------------------------------------------ */

function requireDirector(player: Player, fn: (state: GameState, team: Team) => Ack): Ack {
  if (player.role !== 'director') return { ok: false, errorKey: 'err.forbidden' };
  let result: Ack = { ok: false, errorKey: 'err.noTeam' };
  store.mutate((state) => {
    const team = ownTeam(state, player);
    if (!team) return;
    result = fn(state, team);
  });
  return result;
}

function requireDriver(player: Player, fn: (state: GameState, driver: Driver) => Ack): Ack {
  if (player.role !== 'driver') return { ok: false, errorKey: 'err.forbidden' };
  let result: Ack = { ok: false, errorKey: 'err.noDriver' };
  store.mutate((state) => {
    const driver = ownDriver(state, player);
    if (!driver) return;
    if (driver.careerEnded) {
      result = { ok: false, errorKey: 'err.careerEnded' };
      return;
    }
    result = fn(state, driver);
  });
  return result;
}

/* ------------------------------------------------------------------ */
/*  Прокачка                                                           */
/* ------------------------------------------------------------------ */

function upgradeCar(state: GameState, team: Team, branch: UpgradeBranch): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  const level = team.upgrades[branch];
  if (level >= state.config.maxUpgradeLevel) return { ok: false, errorKey: 'err.maxLevel' };
  const cost = upgradeCost(level, state.config);
  if (team.money < cost) return { ok: false, errorKey: 'err.noMoney' };

  team.money -= cost;
  team.upgrades[branch] = level + 1;

  newsUpgrade(
    state,
    team,
    t('ru', `upgrade.${branch}`),
    t('en', `upgrade.${branch}`),
    level + 1,
  );
  maybeFabricate(state);

  return {
    ok: true,
    messageKey: 'upgrade.done',
    params: { branch: t('ru', `upgrade.${branch}`), level: level + 1 },
  };
}

/** Потолок рейтинга ИИ-пилота: выше не растёт, и деньги на это больше не принимаются. */
const BOT_RATING_CAP = 99;

function upgradeBot(state: GameState, team: Team, driverId: string): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  const driver = state.drivers.find((d) => d.id === driverId);
  if (!driver || driver.teamId !== team.id) return { ok: false, errorKey: 'err.badTarget' };
  if (driver.isPlayer) return { ok: false, errorKey: 'err.badTarget' };
  // Потолок достигнут — дальше деньги уходили бы впустую.
  if (driver.rating >= BOT_RATING_CAP) return { ok: false, errorKey: 'err.limitReached' };
  const cost = state.config.botUpgradeCost;
  if (team.money < cost) return { ok: false, errorKey: 'err.noMoney' };

  team.money -= cost;
  const success = Math.random() < state.config.botUpgradeChance;
  if (success) {
    driver.rating = clamp(driver.rating + state.config.botUpgradeGain, 0, BOT_RATING_CAP);
    return {
      ok: true,
      messageKey: 'action.botUpgrade.success',
      params: { name: driverFullName(driver), rating: driver.rating },
    };
  }
  return { ok: true, messageKey: 'action.botUpgrade.fail', params: { name: driverFullName(driver) } };
}

/* ------------------------------------------------------------------ */
/*  Спонсоры                                                           */
/* ------------------------------------------------------------------ */

function searchSponsor(state: GameState, team: Team): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  if (team.sponsorAttempts >= state.config.sponsorMaxAttemptsPerPaddock) {
    return { ok: false, errorKey: 'err.limitReached' };
  }
  team.sponsorAttempts += 1;

  const drivers = state.drivers.filter((d) => d.teamId === team.id);
  const reputationSum =
    team.reputation + drivers.reduce((sum, d) => sum + d.reputation, 0);
  // Максимум 300: директор + двое пилотов по 100.
  const chance = clamp(
    state.config.sponsorBaseChance +
      (reputationSum / 300) * state.config.sponsorReputationWeight,
    0.02,
    0.95,
  );

  const phase = currentPhase(state);
  const signedIds = new Set(team.sponsors.map((s) => s.id));
  const available = SPONSOR_POOL.filter((s) => !signedIds.has(s.id));

  if (Math.random() < chance && available.length) {
    const seed = pick(available);
    team.sponsors.push({
      id: seed.id,
      name: seed.name,
      perPoint: seed.perPoint,
      perRace: seed.perRace,
      season: phase.season === 0 ? 1 : phase.season,
      signedAtRace: phase.race === 0 ? 1 : phase.race,
    });
    newsSponsor(state, team, seed.name, true);
    maybeFabricate(state);
    return { ok: true, messageKey: 'action.sponsor.success', params: { name: seed.name } };
  }

  newsSponsor(state, team, '', false);
  return { ok: true, messageKey: 'action.sponsor.fail' };
}

/* ------------------------------------------------------------------ */
/*  PR                                                                 */
/* ------------------------------------------------------------------ */

function prDirector(state: GameState, team: Team): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  if (team.prAttempts >= state.config.prMaxAttemptsPerPaddock) {
    return { ok: false, errorKey: 'err.limitReached' };
  }
  const cost = state.config.prCostDirector;
  if (team.money < cost) return { ok: false, errorKey: 'err.noMoney' };

  team.prAttempts += 1;
  team.money -= cost;

  const roll = Math.random();
  if (roll < state.config.prFailChanceDirector) {
    adjustReputation(team, -state.config.prRepLossDirector);
    newsPrTeam(state, team, 'BAD');
    maybeFabricate(state);
    return { ok: true, messageKey: 'action.pr.fail', params: { delta: -state.config.prRepLossDirector } };
  }
  if (roll < state.config.prFailChanceDirector + state.config.prSuccessChanceDirector) {
    adjustReputation(team, state.config.prRepGainDirector);
    newsPrTeam(state, team, 'GOOD');
    maybeFabricate(state);
    return { ok: true, messageKey: 'action.pr.success', params: { delta: state.config.prRepGainDirector } };
  }
  newsPrTeam(state, team, 'FLAT');
  return { ok: true, messageKey: 'action.pr.flat' };
}

function prDriver(state: GameState, driver: Driver): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  if (driver.prAttempts >= state.config.prMaxAttemptsPerPaddock) {
    return { ok: false, errorKey: 'err.limitReached' };
  }
  driver.prAttempts += 1;

  const roll = Math.random();
  if (roll < state.config.prFailChanceDriver) {
    adjustReputation(driver, -state.config.prRepLossDriver);
    newsPrDriver(state, driver, 'BAD');
    maybeFabricate(state);
    return { ok: true, messageKey: 'action.pr.fail', params: { delta: -state.config.prRepLossDriver } };
  }
  if (roll < state.config.prFailChanceDriver + state.config.prSuccessChanceDriver) {
    adjustReputation(driver, state.config.prRepGainDriver);
    newsPrDriver(state, driver, 'GOOD');
    maybeFabricate(state);
    return { ok: true, messageKey: 'action.pr.success', params: { delta: state.config.prRepGainDriver } };
  }
  newsPrDriver(state, driver, 'FLAT');
  return { ok: true, messageKey: 'action.pr.flat' };
}

/* ------------------------------------------------------------------ */
/*  Тайные действия                                                    */
/* ------------------------------------------------------------------ */

function covert(
  state: GameState,
  team: Team,
  kind: 'ESPIONAGE' | 'SABOTAGE' | 'APPEAL',
  targetTeamId: string,
): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  const target = state.teams.find((tm) => tm.id === targetTeamId);
  if (!target || target.id === team.id) return { ok: false, errorKey: 'err.badTarget' };

  // Одна заявка каждого вида за паддок — иначе ведущий утонет в очереди.
  const already = state.pending.some(
    (p) => p.fromTeamId === team.id && p.kind === kind && p.status === 'PENDING',
  );
  if (already) return { ok: false, errorKey: 'err.limitReached' };

  if (kind === 'ESPIONAGE' || kind === 'SABOTAGE') {
    const cost = kind === 'ESPIONAGE' ? state.config.espionageCost : state.config.sabotageCost;
    if (team.money < cost) return { ok: false, errorKey: 'err.noMoney' };
    team.money -= cost;
  }

  const phase = currentPhase(state);
  state.pending.push({
    id: makeId('pending'),
    ts: Date.now(),
    kind,
    fromTeamId: team.id,
    targetTeamId: kind === 'APPEAL' ? null : target.id,
    accusedTeamId: kind === 'APPEAL' ? target.id : null,
    status: 'PENDING',
    resolution: null,
    outcomeKey: null,
    outcomeParams: null,
    season: phase.season === 0 ? 1 : phase.season,
    race: phase.race === 0 ? 1 : phase.race,
  });

  return { ok: true, messageKey: `action.covert.${kind.toLowerCase()}.submitted` };
}

/* ------------------------------------------------------------------ */
/*  Имущество                                                          */
/* ------------------------------------------------------------------ */

function buyProperty(state: GameState, driver: Driver, offerId: string): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  const offer = getPropertyOffer(offerId);
  if (!offer) return { ok: false, errorKey: 'err.notFound' };
  if (driver.money < offer.price) return { ok: false, errorKey: 'err.noMoney' };

  const phase = currentPhase(state);
  driver.money -= offer.price;
  driver.properties.push({
    offerId: offer.id,
    kind: offer.kind,
    nameKey: offer.nameKey,
    paid: offer.price,
    boughtAtSeason: phase.season === 0 ? 1 : phase.season,
    boughtAtRace: phase.race === 0 ? 1 : phase.race,
  });
  adjustReputation(driver, offer.reputation);

  newsProperty(state, driver, t('ru', offer.nameKey), t('en', offer.nameKey), offer.price);

  return { ok: true, messageKey: 'prop.bought', params: { name: t('ru', offer.nameKey) } };
}

/* ------------------------------------------------------------------ */
/*  Нелегальные ставки                                                 */
/* ------------------------------------------------------------------ */

function placeBet(state: GameState, driver: Driver, onDriverId: string, amount: number): Ack {
  if (!inPaddock(state)) return { ok: false, errorKey: 'err.notYourPhase' };
  if (driver.betsPlacedThisPaddock >= state.config.betMaxPerPaddock) {
    return { ok: false, errorKey: 'err.limitReached' };
  }
  const target = state.drivers.find((d) => d.id === onDriverId && d.teamId);
  if (!target) return { ok: false, errorKey: 'err.badTarget' };

  const stake = Math.round(amount);
  if (!Number.isFinite(stake) || stake < state.config.betMinAmount) {
    return { ok: false, errorKey: 'err.badTarget' };
  }
  if (driver.money < stake) return { ok: false, errorKey: 'err.noMoney' };

  const phase = currentPhase(state);
  driver.money -= stake;
  driver.betsPlacedThisPaddock += 1;
  driver.bets.push({
    id: makeId('bet'),
    onDriverId,
    amount: stake,
    odds: state.config.betOdds,
    season: phase.season === 0 ? 1 : phase.season,
    race: phase.race === 0 ? 1 : phase.race,
    status: 'OPEN',
  });

  return {
    ok: true,
    messageKey: 'action.bet.placed',
    params: { name: driverFullName(target), odds: state.config.betOdds },
  };
}

export { addNews };
