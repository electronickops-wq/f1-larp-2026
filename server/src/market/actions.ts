import {
  clamp,
  driverFullName,
  driverStandings,
  makeId,
  type Ack,
  type Driver,
  type GameState,
  type Player,
  type PlayerAction,
  type Team,
  type TransferOffer,
} from '@f1/shared';
import { store } from '../state/store.js';
import { toastPlayer } from '../socket.js';
import { syncSeatFlags } from '../state/init.js';
import { currentPhase } from '../state/phase.js';
import { carRating } from '../sim/performance.js';
import { addNews } from '../news/index.js';

const SEATS_PER_TEAM = 2;

function marketOpen(state: GameState): boolean {
  return currentPhase(state).kind === 'OFFSEASON' && Boolean(state.market?.open);
}

function seatsFree(state: GameState, teamId: string): number {
  const taken = state.drivers.filter((d) => d.teamId === teamId && !d.careerEnded).length;
  return SEATS_PER_TEAM - taken;
}

function moveDriver(state: GameState, driver: Driver, teamId: string | null, salary: number, races: number): void {
  for (const team of state.teams) {
    team.driverIds = team.driverIds.filter((id) => id !== driver.id);
  }
  driver.teamId = teamId;
  driver.isFreeAgent = teamId === null;
  driver.contract = { teamId, salaryPerRace: salary, racesLeft: races };
  if (teamId) {
    const team = state.teams.find((t) => t.id === teamId);
    if (team && !team.driverIds.includes(driver.id)) team.driverIds.push(driver.id);
  }
  const player = state.players.find((p) => p.driverId === driver.id);
  if (player) player.teamId = teamId;
}

function newsTransfer(state: GameState, driver: Driver, team: Team | null): void {
  addNews(state, {
    category: 'TRANSFER',
    truthful: true,
    tone: 'neutral',
    driverId: driver.id,
    teamId: team?.id,
    weight: 4,
    headline: team
      ? {
          ru: `${driverFullName(driver)} переходит в ${team.name}`,
          en: `${driverFullName(driver)} joins ${team.name}`,
        }
      : {
          ru: `${driverFullName(driver)} остался без места в пелотоне`,
          en: `${driverFullName(driver)} is left without a seat`,
        },
    body: team
      ? {
          ru: 'Контракт подписан на следующий сезон. Подробности сторонами не раскрываются.',
          en: 'The contract covers next season. Terms were not disclosed.',
        }
      : {
          ru: 'Переговоры ни к чему не привели.',
          en: 'The talks led nowhere.',
        },
  });
}

/* ------------------------------------------------------------------ */
/*  Решения ботов                                                      */
/* ------------------------------------------------------------------ */

/**
 * Согласится ли ИИ-пилот на предложение.
 * Смотрит на деньги относительно ожиданий и на то, выигрывает ли он в уровне команды.
 */
function botDriverAccepts(
  state: GameState,
  driver: Driver,
  team: Team,
  salaryPerRace: number,
): boolean {
  const currentTeam = state.teams.find((t) => t.id === driver.teamId);
  const moneyScore = salaryPerRace / Math.max(1, driver.salaryExpectation);
  const teamDelta = (carRating(team) - carRating(currentTeam)) / 40;
  const loyalty = driver.teamId === team.id ? 0.15 : 0;
  const score = moneyScore + teamDelta + loyalty + (Math.random() - 0.5) * 0.2;
  return score >= 1;
}

/**
 * Возьмёт ли ИИ-директор игрока к себе.
 * Учитывает свободные места, результаты прошлого сезона и адекватность запроса.
 */
function botTeamAccepts(
  state: GameState,
  team: Team,
  driver: Driver,
  salaryPerRace: number,
): { ok: boolean; reasonKey: string } {
  const budgetLimit = team.money * 0.12;
  if (salaryPerRace > budgetLimit) return { ok: false, reasonKey: 'market.reject.salary' };

  const standings = driverStandings(state, 1);
  const points = standings.find((r) => r.id === driver.id)?.points ?? 0;
  // Чем сильнее команда, тем выше планка.
  const bar = carRating(team) * 0.55 + 12;
  const applicantScore = driver.rating * 0.7 + points * 0.4 + driver.reputation * 0.1;

  if (seatsFree(state, team.id) > 0) {
    return applicantScore >= bar * 0.8
      ? { ok: true, reasonKey: '' }
      : { ok: false, reasonKey: 'market.reject.level' };
  }

  // Мест нет: сравниваем со слабейшим из действующих.
  const current = state.drivers.filter((d) => d.teamId === team.id && !d.careerEnded);
  const weakest = current
    .slice()
    .sort((a, b) => a.rating - b.rating)
    .find((d) => !d.isPlayer);
  if (!weakest) return { ok: false, reasonKey: 'market.reject.noSeat' };

  const weakestScore =
    weakest.rating * 0.7 +
    (standings.find((r) => r.id === weakest.id)?.points ?? 0) * 0.4 +
    weakest.reputation * 0.1;

  return applicantScore > weakestScore + 6
    ? { ok: true, reasonKey: '' }
    : { ok: false, reasonKey: 'market.reject.level' };
}

/* ------------------------------------------------------------------ */
/*  Действия                                                           */
/* ------------------------------------------------------------------ */

export function handleMarketAction(player: Player, action: PlayerAction): Ack {
  switch (action.type) {
    case 'market.offerToDriver':
      return offerToDriver(player, action.driverId, action.salaryPerRace, action.races);
    case 'market.releaseDriver':
      return releaseDriver(player, action.driverId);
    case 'market.applyToTeam':
      return applyToTeam(player, action.teamId, action.salaryPerRace, action.races);
    case 'market.respondOffer':
      return respondOffer(player, action.offerId, action.accept);
    case 'market.leaveTeam':
      return leaveTeam(player);
    case 'market.retire':
      return retire(player);
    default:
      return { ok: false, errorKey: 'err.notFound' };
  }
}

function offerToDriver(
  player: Player,
  driverId: string,
  salaryPerRace: number,
  races: number,
): Ack {
  if (player.role !== 'director' || !player.teamId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }

  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    if (!marketOpen(state)) return;
    const team = state.teams.find((t) => t.id === player.teamId);
    const driver = state.drivers.find((d) => d.id === driverId);
    if (!team || !driver || driver.careerEnded) {
      result = { ok: false, errorKey: 'err.badTarget' };
      return;
    }

    const salary = Math.max(0, Math.round(salaryPerRace));
    const length = clamp(Math.round(races), 1, 6);

    // Свободное место нужно, только если пилот к нам ещё не принадлежит.
    if (driver.teamId !== team.id && seatsFree(state, team.id) <= 0) {
      result = { ok: false, errorKey: 'market.noSeat' };
      return;
    }

    if (driver.isPlayer) {
      // Игроку-пилоту решать самому — кладём предложение ему в очередь.
      const offer: TransferOffer = {
        id: makeId('offer'),
        ts: Date.now(),
        direction: 'TEAM_TO_DRIVER',
        teamId: team.id,
        driverId: driver.id,
        salaryPerRace: salary,
        races: length,
        status: 'PENDING',
        reasonKey: null,
      };
      state.market?.offers.push(offer);
      result = { ok: true, messageKey: 'market.offerSent' };
      return;
    }

    if (botDriverAccepts(state, driver, team, salary)) {
      moveDriver(state, driver, team.id, salary, length);
      newsTransfer(state, driver, team);
      result = { ok: true, messageKey: 'market.signed', params: { name: driverFullName(driver) } };
    } else {
      result = { ok: true, messageKey: 'market.declined', params: { name: driverFullName(driver) } };
    }
  });
  return result;
}

function releaseDriver(player: Player, driverId: string): Ack {
  if (player.role !== 'director' || !player.teamId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    if (!marketOpen(state)) return;
    const driver = state.drivers.find((d) => d.id === driverId);
    if (!driver || driver.teamId !== player.teamId) {
      result = { ok: false, errorKey: 'err.badTarget' };
      return;
    }
    moveDriver(state, driver, null, driver.contract.salaryPerRace, 0);
    newsTransfer(state, driver, null);
    result = { ok: true, messageKey: 'market.released', params: { name: driverFullName(driver) } };
  });
  return result;
}

function applyToTeam(player: Player, teamId: string, salaryPerRace: number, races: number): Ack {
  if (player.role !== 'driver' || !player.driverId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }

  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    if (!marketOpen(state)) return;
    const driver = state.drivers.find((d) => d.id === player.driverId);
    const team = state.teams.find((t) => t.id === teamId);
    if (!driver || !team || driver.careerEnded) {
      result = { ok: false, errorKey: 'err.badTarget' };
      return;
    }

    if (driver.signedThisOffseason) {
      result = { ok: false, errorKey: 'market.alreadySigned' };
      return;
    }

    const salary = Math.max(0, Math.round(salaryPerRace));
    const length = clamp(Math.round(races), 1, 6);

    if (team.isPlayerTeam && team.directorPlayerId) {
      const offer: TransferOffer = {
        id: makeId('offer'),
        ts: Date.now(),
        direction: 'DRIVER_TO_TEAM',
        teamId: team.id,
        driverId: driver.id,
        salaryPerRace: salary,
        races: length,
        status: 'PENDING',
        reasonKey: null,
      };
      state.market?.offers.push(offer);
      result = { ok: true, messageKey: 'market.applicationSent' };
      return;
    }

    const decision = botTeamAccepts(state, team, driver, salary);
    if (decision.ok) {
      // Место освобождает сама команда — ИИ-директор жертвует слабейшим.
      if (seatsFree(state, team.id) <= 0) {
        const weakest = state.drivers
          .filter((d) => d.teamId === team.id && !d.isPlayer)
          .sort((a, b) => a.rating - b.rating)[0];
        if (weakest) moveDriver(state, weakest, null, weakest.contract.salaryPerRace, 0);
      }
      driver.signedThisOffseason = true;
      moveDriver(state, driver, team.id, salary, length);
      newsTransfer(state, driver, team);
      result = { ok: true, messageKey: 'market.accepted', params: { name: team.name } };
    } else {
      result = { ok: true, messageKey: decision.reasonKey, params: { name: team.name } };
    }
  });
  return result;
}

function respondOffer(player: Player, offerId: string, accept: boolean): Ack {
  let result: Ack = { ok: false, errorKey: 'err.notFound' };
  store.mutate((state) => {
    const offer = state.market?.offers.find((o) => o.id === offerId);
    if (!offer || offer.status !== 'PENDING') return;

    const isRecipient =
      (offer.direction === 'TEAM_TO_DRIVER' && player.driverId === offer.driverId) ||
      (offer.direction === 'DRIVER_TO_TEAM' && player.teamId === offer.teamId);
    if (!isRecipient) {
      result = { ok: false, errorKey: 'err.forbidden' };
      return;
    }

    if (!accept) {
      offer.status = 'REJECTED';
      const team = state.teams.find((t) => t.id === offer.teamId);
      const driver = state.drivers.find((d) => d.id === offer.driverId);
      if (offer.direction === 'TEAM_TO_DRIVER' && team?.directorPlayerId && driver) {
        toastPlayer(
          team.directorPlayerId,
          'market.driverDeclined',
          'warn',
          { name: driverFullName(driver) },
        );
      }
      if (offer.direction === 'DRIVER_TO_TEAM' && driver?.playerId && team) {
        toastPlayer(driver.playerId, 'market.declined', 'warn', { name: team.name });
      }
      result = { ok: true, messageKey: 'market.rejected' };
      return;
    }

    const driver = state.drivers.find((d) => d.id === offer.driverId);
    const team = state.teams.find((t) => t.id === offer.teamId);
    if (!driver || !team) return;

    /*
     * Место должно быть свободно на момент подписи. Раньше движок сам выкидывал
     * слабейшего бота, и состав менялся за спиной у директора; теперь освобождать
     * место — его осознанное решение, а выгнанный уходит в свободные агенты.
     */
    if (driver.teamId !== team.id && seatsFree(state, team.id) <= 0) {
      result = { ok: false, errorKey: 'market.noSeat' };
      return;
    }

    // Игроку одна подпись за окно — и на входящее предложение это тоже распространяется.
    if (driver.isPlayer && driver.signedThisOffseason) {
      result = { ok: false, errorKey: 'market.alreadySigned' };
      return;
    }

    offer.status = 'ACCEPTED';
    if (driver.isPlayer) driver.signedThisOffseason = true;
    moveDriver(state, driver, team.id, offer.salaryPerRace, offer.races);
    newsTransfer(state, driver, team);

    // Директор должен узнать об исходе, не переспрашивая вслух.
    if (team.directorPlayerId) {
      toastPlayer(
        team.directorPlayerId,
        'market.driverAccepted',
        'success',
        { name: driverFullName(driver) },
      );
    }
    // И пилот тоже, если это он ждал ответа команды.
    if (driver.playerId && offer.direction === 'DRIVER_TO_TEAM') {
      toastPlayer(driver.playerId, 'market.accepted', 'success', { name: team.name });
    }

    result = { ok: true, messageKey: 'market.signed', params: { name: driverFullName(driver) } };
  });
  return result;
}

function leaveTeam(player: Player): Ack {
  if (player.role !== 'driver' || !player.driverId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    if (!marketOpen(state)) return;
    const driver = state.drivers.find((d) => d.id === player.driverId);
    if (!driver) return;
    moveDriver(state, driver, null, driver.contract.salaryPerRace, 0);
    newsTransfer(state, driver, null);
    result = { ok: true, messageKey: 'market.leftTeam' };
  });
  return result;
}

function retire(player: Player): Ack {
  if (player.role !== 'driver' || !player.driverId) {
    return { ok: false, errorKey: 'err.forbidden' };
  }
  let result: Ack = { ok: false, errorKey: 'err.notYourPhase' };
  store.mutate((state) => {
    if (!marketOpen(state)) return;
    const driver = state.drivers.find((d) => d.id === player.driverId);
    if (!driver) return;
    moveDriver(state, driver, null, 0, 0);
    driver.careerEnded = true;
    // Завершивший карьеру больше не «за рулём», хотя место за игроком остаётся.
    syncSeatFlags(state);
    addNews(state, {
      category: 'TRANSFER',
      truthful: true,
      tone: 'neutral',
      driverId: driver.id,
      weight: 6,
      headline: {
        ru: `${driverFullName(driver)} объявил о завершении карьеры`,
        en: `${driverFullName(driver)} announces retirement`,
      },
      body: {
        ru: 'Паддок провожает пилота аплодисментами.',
        en: 'The paddock sends the driver off with an ovation.',
      },
    });
    result = { ok: true, messageKey: 'market.retired' };
  });
  return result;
}

/* ------------------------------------------------------------------ */
/*  Поддержание боеспособного состава                                  */
/* ------------------------------------------------------------------ */

/**
 * Сажает за руль живых игроков, оставшихся без команды.
 *
 * Такое случается, когда человек занял место свободного агента или вышел из команды
 * и никуда не устроился. Сидеть весь сезон зрителем он не должен, поэтому при нехватке
 * мест уступает слабейший из ИИ-пилотов.
 */
export function seatHomelessPlayers(state: GameState): void {
  const homeless = state.drivers.filter((d) => d.isPlayer && !d.teamId && !d.careerEnded);

  for (const driver of homeless) {
    let team = state.teams.find((t) => seatsFree(state, t.id) > 0);

    if (!team) {
      const weakestBot = state.drivers
        .filter((d) => d.teamId && !d.isPlayer && !d.careerEnded)
        .sort((a, b) => a.rating - b.rating)[0];
      // Все места заняты людьми — больше посадить некого.
      if (!weakestBot) break;
      team = state.teams.find((t) => t.id === weakestBot.teamId);
      moveDriver(state, weakestBot, null, weakestBot.contract.salaryPerRace, 0);
    }

    if (!team) break;
    moveDriver(
      state,
      driver,
      team.id,
      driver.contract.salaryPerRace || driver.salaryExpectation,
      3,
    );
    newsTransfer(state, driver, team);
  }
}

/* ------------------------------------------------------------------ */
/*  Закрытие рынка                                                     */
/* ------------------------------------------------------------------ */

/**
 * Пустых мест на старте сезона быть не должно: ИИ-команды добирают
 * лучших доступных агентов, а контракты обновляются на три гонки.
 */
export function closeMarket(state: GameState): void {
  if (state.market) {
    state.market.open = false;
    for (const offer of state.market.offers) {
      if (offer.status === 'PENDING') offer.status = 'WITHDRAWN';
    }
  }

  seatHomelessPlayers(state);

  for (const team of state.teams) {
    while (seatsFree(state, team.id) > 0) {
      const candidate = state.drivers
        .filter((d) => !d.teamId && !d.careerEnded && !d.isPlayer)
        .sort((a, b) => b.rating - a.rating)[0];
      if (!candidate) break;
      moveDriver(state, candidate, team.id, candidate.salaryExpectation, 3);
      newsTransfer(state, candidate, team);
    }
  }

  // Новый сезон — новые контракты по три гонки.
  for (const driver of state.drivers) {
    if (driver.teamId && !driver.careerEnded) driver.contract.racesLeft = 3;
  }
}
