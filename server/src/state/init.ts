import {
  DEFAULT_CALENDAR,
  DEFAULT_CONFIG,
  DRIVER_SEEDS,
  TEAM_SEEDS,
  FREE_AGENT_SEEDS,
  driverFullName,
  type Driver,
  type GameState,
  type Player,
  type Team,
  type UpgradeLevels,
} from '@f1/shared';
import { FIA_CODE, makeCode } from './codes.js';

function emptyUpgrades(): UpgradeLevels {
  return { pace: 0, reliability: 0, reaction: 0, experimental: 0, pit: 0 };
}

function makeTeams(): Team[] {
  const cfg = DEFAULT_CONFIG;
  return TEAM_SEEDS.map((seed) => ({
    id: seed.id,
    name: seed.name,
    shortName: seed.shortName,
    color: seed.color,
    accent: seed.accent,
    // Команда становится игровой, когда кто-то входит по директорскому коду.
    isPlayerTeam: false,
    directorPlayerId: null,
    directorName: seed.directorName,
    money: cfg.startTeamMoney,
    reputation: cfg.startTeamReputation,
    upgrades: emptyUpgrades(),
    stolenTech: [],
    sponsors: [],
    driverIds: DRIVER_SEEDS.filter((d) => d.teamId === seed.id).map((d) => d.id),
    baseCarLevel: seed.baseCarLevel,
    sponsorAttempts: 0,
    prAttempts: 0,
  }));
}

function makeDrivers(): Driver[] {
  const cfg = DEFAULT_CONFIG;
  const all = [...DRIVER_SEEDS, ...FREE_AGENT_SEEDS];
  return all.map((seed) => ({
    id: seed.id,
    firstName: seed.firstName,
    lastName: seed.lastName,
    code: seed.code,
    number: seed.number,
    nationality: seed.nationality,
    teamId: seed.teamId,
    // Пилот становится игровым, когда кто-то входит по его коду.
    isPlayer: false,
    playerId: null,
    rating: seed.rating,
    money: cfg.startDriverMoney,
    reputation: cfg.startDriverReputation,
    contract: {
      teamId: seed.teamId,
      salaryPerRace: seed.salaryPerRace,
      // Контракт на весь первый сезон: три гонки.
      racesLeft: seed.teamId ? 3 : 0,
    },
    properties: [],
    bets: [],
    careerEnded: false,
    isFreeAgent: seed.teamId === null,
    salaryExpectation: seed.salaryPerRace,
    signedThisOffseason: false,
    prAttempts: 0,
    seriesEntered: false,
    betsPlacedThisPaddock: 0,
  }));
}

/**
 * Место заводится для каждого директора и каждого пилота.
 * Никакой привязки к числу гостей: пришло трое — играют трое, пришло двадцать —
 * играют двадцать, остальными местами управляет ИИ.
 */
function makeSeats(teams: Team[], drivers: Driver[]): Player[] {
  const players: Player[] = [];
  const taken = new Set<string>([FIA_CODE]);

  const seat = (
    id: string,
    code: string,
    role: Player['role'],
    name: string,
    teamId: string | null,
    driverId: string | null,
  ): Player => ({
    id,
    code,
    role,
    name,
    teamId,
    driverId,
    lang: 'ru',
    claimed: false,
    connected: false,
    lastSeen: 0,
  });

  const admin = seat('p_admin', FIA_CODE, 'admin', 'FIA', null, null);
  // Ведущий один и всегда за пультом — его место занято по умолчанию.
  admin.claimed = true;
  players.push(admin);

  for (const team of teams) {
    const id = `p_dir_${team.id}`;
    team.directorPlayerId = id;
    players.push(
      seat(id, makeCode(team.shortName, `director:${team.id}`, taken), 'director', team.name, team.id, null),
    );
  }

  for (const driver of drivers) {
    const id = `p_drv_${driver.id}`;
    driver.playerId = id;
    players.push(
      seat(
        id,
        makeCode(driver.code, `driver:${driver.id}`, taken),
        'driver',
        driverFullName(driver),
        driver.teamId,
        driver.id,
      ),
    );
  }

  return players;
}

/**
 * Приводит признаки «управляется человеком» в соответствие с занятыми местами.
 * Вызывается после входа, освобождения места и любой пересадки пилота.
 */
export function syncSeatFlags(state: GameState): void {
  const byId = new Map(state.players.map((p) => [p.id, p]));

  for (const team of state.teams) {
    const seat = team.directorPlayerId ? byId.get(team.directorPlayerId) : undefined;
    team.isPlayerTeam = Boolean(seat?.claimed);
  }

  for (const driver of state.drivers) {
    const seat = driver.playerId ? byId.get(driver.playerId) : undefined;
    driver.isPlayer = Boolean(seat?.claimed) && !driver.careerEnded;
  }
}

export function createInitialState(): GameState {
  const now = Date.now();
  const teams = makeTeams();
  const drivers = makeDrivers();
  const players = makeSeats(teams, drivers);

  // Бюджет по уровню команды: у лидера запас заметно больше, чем у новичка.
  const baseMoney = DEFAULT_CONFIG.startTeamMoney;
  for (const team of teams) {
    const clout = Math.min(Math.max((team.baseCarLevel - 62) / 24, 0), 1);
    team.money = Math.round(baseMoney * (0.65 + clout * 0.8));
  }

  return {
    version: 2,
    createdAt: now,
    updatedAt: now,
    phaseIndex: 0,
    timer: {
      startedAt: now,
      durationMs: DEFAULT_CONFIG.paddockDurationMs,
      running: false,
    },
    teams,
    drivers,
    players,
    results: [],
    news: [],
    pending: [],
    penalties: [],
    quali: null,
    race: null,
    series: null,
    market: null,
    config: { ...DEFAULT_CONFIG },
    calendar: DEFAULT_CALENDAR.map((s) => [...s]),
    screenMessage: null,
  };
}
