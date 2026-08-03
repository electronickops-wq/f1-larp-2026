/**
 * Ядро модели данных F1 2026 LARP.
 * Сервер — единственный источник правды; клиент только рисует то, что здесь описано.
 */

export type Lang = 'ru' | 'en';

export type Role = 'admin' | 'director' | 'driver';

/* ------------------------------------------------------------------ */
/*  Фазы                                                               */
/* ------------------------------------------------------------------ */

export type PhaseKind =
  | 'LOBBY'
  | 'PADDOCK'
  | 'QUALIFYING'
  | 'RACE'
  | 'RACE_RESULTS'
  | 'OFFSEASON'
  | 'FINALE';

export interface PhaseStep {
  /** Индекс в жёсткой последовательности фаз. */
  index: number;
  kind: PhaseKind;
  /** 0 — вне сезона (лобби/межсезонье/финал). */
  season: 0 | 1 | 2;
  /** 0 — фаза не привязана к конкретной гонке. */
  race: 0 | 1 | 2 | 3;
  /** Ключ в словаре i18n. */
  titleKey: string;
}

export interface PhaseTimer {
  /** Серверное время старта отсчёта, мс. */
  startedAt: number;
  /** Плановая длительность, мс. Фаза всё равно закрывается вручную директором ФИА. */
  durationMs: number;
  running: boolean;
}

/* ------------------------------------------------------------------ */
/*  Команды                                                            */
/* ------------------------------------------------------------------ */

/** Пять веток прокачки болида. */
export type UpgradeBranch =
  /** Базовый темп. */
  | 'pace'
  /** Надёжность — снижает шанс схода. */
  | 'reliability'
  /** Ширина окна реакции в QTE пилота. */
  | 'reaction'
  /** Экспериментальные решения: больше темпа, но бьёт по надёжности. */
  | 'experimental'
  /** Упрощает мини-игру пит-стопа. */
  | 'pit';

export const UPGRADE_BRANCHES: UpgradeBranch[] = [
  'pace',
  'reliability',
  'reaction',
  'experimental',
  'pit',
];

export type UpgradeLevels = Record<UpgradeBranch, number>;

export interface Sponsor {
  id: string;
  name: string;
  /** Выплата за очко, набранное командой в гонке. */
  perPoint: number;
  /** Фиксированная выплата за гонку. */
  perRace: number;
  /** Сезон, на который подписан спонсор. */
  season: number;
  signedAtRace: number;
}

/** Штраф, применяемый к результату ближайшей гонки. */
export interface RacePenalty {
  id: string;
  /** Сколько позиций отнять по итогам гонки. */
  positions: number;
  reason: 'SABOTAGE' | 'FIA' | 'ESPIONAGE_CAUGHT';
  /** Кто устроил (для апелляции). Пусто — штраф от ФИА. */
  sourceTeamId?: string;
  driverId?: string;
  season: number;
  race: number;
}

export interface Team {
  id: string;
  name: string;
  /** Трёхбуквенный код для таблиц. */
  shortName: string;
  color: string;
  accent: string;
  /** Команда под управлением игрока-директора. */
  isPlayerTeam: boolean;
  directorPlayerId: string | null;
  /** Имя директора (для ботовских команд — выдуманное). */
  directorName: string;
  money: number;
  /** 0..100 */
  reputation: number;
  upgrades: UpgradeLevels;
  /** Технологии, украденные шпионажем: ветка + уровень. */
  stolenTech: string[];
  sponsors: Sponsor[];
  driverIds: string[];
  /** Базовый уровень болида для ботовских команд (0..100), задаёт расклад сил. */
  baseCarLevel: number;
  /** Сколько попыток найти спонсора уже сделано в текущем паддоке. */
  sponsorAttempts: number;
  /** Сколько PR-акций проведено в текущем паддоке. */
  prAttempts: number;
}

/* ------------------------------------------------------------------ */
/*  Пилоты                                                             */
/* ------------------------------------------------------------------ */

export type PropertyKind = 'REAL_ESTATE' | 'CAR' | 'YACHT';

export interface PropertyOffer {
  id: string;
  kind: PropertyKind;
  nameKey: string;
  price: number;
  /** Прибавка к репутации при покупке. */
  reputation: number;
  tier: 1 | 2 | 3;
}

export interface OwnedProperty {
  offerId: string;
  kind: PropertyKind;
  nameKey: string;
  paid: number;
  boughtAtSeason: number;
  boughtAtRace: number;
}

export interface Bet {
  id: string;
  /** На кого поставили. */
  onDriverId: string;
  amount: number;
  odds: number;
  season: number;
  race: number;
  status: 'OPEN' | 'WON' | 'LOST' | 'EXPOSED';
}

export interface Contract {
  teamId: string | null;
  /** Зарплата за одну гонку. */
  salaryPerRace: number;
  /** Сколько гонок осталось по контракту. */
  racesLeft: number;
}

export interface Driver {
  id: string;
  firstName: string;
  lastName: string;
  /** Трёхбуквенный код: VER, LEC… */
  code: string;
  number: number;
  nationality: string;
  teamId: string | null;
  isPlayer: boolean;
  playerId: string | null;
  /** Мастерство 0..100. Для игроков — базовая величина, поверх ложатся результаты QTE. */
  rating: number;
  money: number;
  /** 0..100 */
  reputation: number;
  contract: Contract;
  properties: OwnedProperty[];
  bets: Bet[];
  careerEnded: boolean;
  /** Свободный агент — вне команды, доступен на рынке. */
  isFreeAgent: boolean;
  /** Ожидаемая зарплата для переговоров (боты). */
  salaryExpectation: number;
  /**
   * Игрок уже подписал контракт в этом межсезонье.
   * Одно окно — одна подпись: иначе можно было бы перебирать команды,
   * пока какая-нибудь не согласится, и рынок терял бы всякий вес.
   */
  signedThisOffseason: boolean;
  /** Счётчики действий в текущем паддоке. */
  prAttempts: number;
  seriesEntered: boolean;
  betsPlacedThisPaddock: number;
}

/* ------------------------------------------------------------------ */
/*  Игроки                                                             */
/* ------------------------------------------------------------------ */

/**
 * Место в игре. Существует для каждого директора и каждого пилота независимо
 * от того, сколько людей пришло: пока код никто не ввёл, местом управляет ИИ.
 */
export interface Player {
  id: string;
  /** Уникальный код персонажа, который вводят на входе. */
  code: string;
  role: Role;
  /** Отображаемое имя персонажа. */
  name: string;
  /** Для директора. */
  teamId: string | null;
  /** Для пилота. */
  driverId: string | null;
  lang: Lang;
  /**
   * Место занято живым игроком. Ставится при первом входе по коду
   * и снимается только вручную директором ФИА — обрыв связи место не освобождает.
   */
  claimed: boolean;
  /** Есть ли прямо сейчас активное соединение. */
  connected: boolean;
  lastSeen: number;
}

/* ------------------------------------------------------------------ */
/*  Результаты и зачёты                                                */
/* ------------------------------------------------------------------ */

export type FinishStatus = 'FINISHED' | 'DNF' | 'DSQ';

export interface ResultEntry {
  driverId: string;
  teamId: string | null;
  position: number;
  points: number;
  status: FinishStatus;
  fastestLap: boolean;
  /** Итоговое время относительно победителя, мс. */
  gapMs: number;
  /** Позиция до применения штрафов — для показа «было/стало». */
  rawPosition: number;
  penaltyPositions: number;
}

export interface RaceResult {
  id: string;
  season: number;
  race: number;
  trackId: string;
  entries: ResultEntry[];
  /** Пока ФИА не утвердил — очки не начислены. */
  approved: boolean;
  /**
   * ФИА переставил пилотов руками. Пересбор протокола такой результат не трогает,
   * иначе правка потерялась бы при следующем заходе в фазу итогов.
   */
  manuallyEdited?: boolean;
  finishedAt: number;
}

export interface StandingRow {
  id: string;
  points: number;
  wins: number;
  podiums: number;
  positionsByRace: number[];
}

/* ------------------------------------------------------------------ */
/*  Новости                                                            */
/* ------------------------------------------------------------------ */

export type NewsCategory =
  | 'RESULT'
  | 'TRANSFER'
  | 'PR'
  | 'SCANDAL'
  | 'TECH'
  | 'RUMOUR'
  | 'SPONSOR'
  | 'FIA'
  | 'SERIES';

export interface NewsItem {
  id: string;
  ts: number;
  category: NewsCategory;
  /** false — вымысел прессы. Игроки этого не видят, ФИА видит в админке. */
  truthful: boolean;
  headline: Record<Lang, string>;
  body: Record<Lang, string>;
  /** Название издания. */
  outlet: string;
  teamId?: string;
  driverId?: string;
  tone: 'positive' | 'negative' | 'neutral';
  /** Приоритет показа на проекторе. */
  weight: number;
}

/* ------------------------------------------------------------------ */
/*  Тайные действия, требующие живой проверки ведущим                  */
/* ------------------------------------------------------------------ */

export type PendingKind = 'ESPIONAGE' | 'SABOTAGE' | 'APPEAL';

export interface PendingAction {
  id: string;
  ts: number;
  kind: PendingKind;
  /** Команда-инициатор. */
  fromTeamId: string;
  /** Цель шпионажа/саботажа. */
  targetTeamId: string | null;
  /** Кого обвиняют в апелляции. */
  accusedTeamId: string | null;
  status: 'PENDING' | 'RESOLVED';
  resolution: 'SUCCESS' | 'FAIL' | null;
  /** Текстовый итог для игрока. */
  outcomeKey: string | null;
  outcomeParams: Record<string, string | number> | null;
  season: number;
  race: number;
}

/* ------------------------------------------------------------------ */
/*  Квалификация                                                       */
/* ------------------------------------------------------------------ */

export interface QualiLap {
  driverId: string;
  /** Время круга в мс. */
  timeMs: number;
  /** Три сектора в мс. */
  sectors: number[];
  attempt: number;
}

export interface QualiState {
  trackId: string;
  status: 'IDLE' | 'RUNNING' | 'FINISHED';
  /** Лучший круг по каждому пилоту. */
  best: Record<string, QualiLap>;
  /** Сколько попыток израсходовал игрок (боты выкатывают сразу). */
  attemptsUsed: Record<string, number>;
  maxAttempts: number;
  /** Итоговая решётка — id пилотов по порядку. */
  grid: string[];
  startedAt: number;
}

/* ------------------------------------------------------------------ */
/*  Гонка                                                              */
/* ------------------------------------------------------------------ */

export type Compound = 'SOFT' | 'HARD' | 'WET';

export type CarStatus = 'GRID' | 'RUNNING' | 'PIT_LANE' | 'DNF' | 'FINISHED';

export interface CarState {
  driverId: string;
  teamId: string | null;
  /** Полностью пройденных кругов. */
  lap: number;
  /** Прогресс по текущему кругу 0..1. */
  lapProgress: number;
  /** lap + lapProgress — по этому полю сортируются позиции. */
  distance: number;
  position: number;
  gridPosition: number;
  compound: Compound;
  /** Кругов на текущем комплекте. */
  tyreAge: number;
  stopsMade: number;
  /** Запланированные директором круги остановок. */
  plannedStops: number[];
  /**
   * Обязательная программа остановок закрыта досрочно: пилот уже заезжал
   * под дождь или под нейтрализацию. До финиша боксы ему больше не нужны.
   */
  mandatoryStopsWaived: boolean;
  status: CarStatus;
  /** Остаток времени в боксах, мс. */
  pitTimeLeft: number;
  /** Прогресс по пит-лейну 0..1 — по нему машина едет медленно, а не стоит. */
  pitLaneProgress: number;
  /** Полная длительность визита в боксы, мс — база для pitLaneProgress. */
  pitLaneTotalMs: number;
  /** Батарея 0..100 — тема гибридов 2026. */
  battery: number;
  /** Множитель темпа от качества игры/формы, ~0.85..1.15. */
  performance: number;
  lastLapMs: number;
  bestLapMs: number;
  /** Отставание от машины впереди, мс. */
  gapAheadMs: number;
  /** Отставание от лидера, мс. */
  gapLeaderMs: number;
  penaltySeconds: number;
  dnfReasonKey: string | null;
  startReactionMs: number | null;
  jumpStart: boolean;
  finishedAtMs: number | null;
  /** Общее время гонки, мс — для точного порядка на финише. */
  raceTimeMs: number;
}

export type RaceStatus =
  | 'SETUP'
  | 'GRID'
  | 'LIGHTS'
  | 'RUNNING'
  | 'RED_FLAG'
  | 'FINISHED';

export type Weather = 'DRY' | 'RAIN';
export type SafetyCarState = 'NONE' | 'VSC' | 'SC';

export interface RaceEvent {
  id: string;
  ts: number;
  kind:
    | 'OVERTAKE'
    | 'PIT'
    | 'DNF'
    | 'RAIN_START'
    | 'RAIN_STOP'
    | 'SC'
    | 'VSC'
    | 'GREEN'
    | 'RED_FLAG'
    | 'FASTEST_LAP'
    | 'START'
    | 'FINISH';
  driverId?: string;
  otherDriverId?: string;
  textKey: string;
  params?: Record<string, string | number>;
}

/** Стратегия, которую директор задаёт до старта. */
export interface TeamStrategy {
  /** driverId -> выбор. */
  compound: Record<string, Compound>;
  stops: Record<string, number[]>;
  ready: boolean;
}

export interface RaceState {
  trackId: string;
  totalLaps: number;
  status: RaceStatus;
  /** Серверное время момента гашения огней. */
  lightsOutAt: number | null;
  /** Момент старта симуляции. */
  startedAt: number | null;
  tick: number;
  cars: Record<string, CarState>;
  weather: Weather;
  safetyCar: SafetyCarState;
  events: RaceEvent[];
  /** teamId -> стратегия. */
  strategies: Record<string, TeamStrategy>;
  leaderLap: number;
  /** Круг, с которого рестартуют после красных флагов. */
  restartFromLap: number;
  fastestLap: { driverId: string; timeMs: number } | null;
  season: number;
  race: number;
}

/* ------------------------------------------------------------------ */
/*  QTE                                                                */
/* ------------------------------------------------------------------ */

export type QteKind =
  | 'SHIFT_UP'
  | 'SHIFT_DOWN'
  | 'BATTERY'
  | 'OVERTAKE'
  | 'DEFEND'
  | 'WET_CORRECTION';

export interface QteChallenge {
  id: string;
  driverId: string;
  kind: QteKind;
  /** Серверное время, когда QTE становится активным. */
  activeAt: number;
  /** Длительность окна, мс. */
  windowMs: number;
  /** Для OVERTAKE/BATTERY: целевой интервал внутри окна, доли 0..1. */
  targetFrom: number;
  targetTo: number;
  /** Соперник, если QTE связан с обгоном/защитой. */
  rivalDriverId?: string;
  /** Сколько всего длится анимация полосы, мс. */
  sweepMs: number;
}

export interface QteResult {
  challengeId: string;
  /** Успех/промах/пропуск. */
  outcome: 'PERFECT' | 'GOOD' | 'MISS' | 'TIMEOUT';
  /** Насколько точно попали, 0..1. */
  accuracy: number;
}

/* ------------------------------------------------------------------ */
/*  Мини-игра пит-стопа (директор)                                     */
/* ------------------------------------------------------------------ */

export interface PitChallenge {
  id: string;
  teamId: string;
  driverId: string;
  /** Порядок нажатия гаек: индексы 0..4 в порядке, в котором их надо жать. */
  order: number[];
  /** Цифры, нарисованные на гайках (index -> число). */
  labels: number[];
  startedAt: number;
  /** Лимит времени, мс. */
  limitMs: number;
}

/* ------------------------------------------------------------------ */
/*  Сторонние серии                                                    */
/* ------------------------------------------------------------------ */

export type SeriesId = 'LE_MANS' | 'NURBURGRING' | 'INDY_500';

export interface SeriesEntrant {
  driverId: string;
  /** Точность по трём секторам, как в квалификации. */
  sectorScores: number[];
  /** Круг сдан — попытка засчитана. */
  submitted: boolean;
  /** Сумма точностей с поправкой на мастерство. */
  total: number;
}

/**
 * Сторонняя серия.
 *
 * Механика намеренно та же, что в квалификации: три сектора на бегущей полосе,
 * решает близость к центру зоны. Прежняя схема со скрытой ставкой риска и
 * раундами реакции была отдельной игрой внутри игры, которую приходилось
 * объяснять заново посреди паддока.
 */
export interface SeriesState {
  id: SeriesId;
  status: 'OPEN' | 'RUNNING' | 'FINISHED';
  entrants: Record<string, SeriesEntrant>;
  standings: { driverId: string; total: number; position: number }[];
  season: number;
  race: number;
}

/* ------------------------------------------------------------------ */
/*  Межсезонье / трансферный рынок                                     */
/* ------------------------------------------------------------------ */

export interface TransferOffer {
  id: string;
  ts: number;
  /** Кто предлагает: команда пилоту, либо пилот-игрок команде. */
  direction: 'TEAM_TO_DRIVER' | 'DRIVER_TO_TEAM';
  teamId: string;
  driverId: string;
  salaryPerRace: number;
  races: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
  /** Причина отказа для показа игроку. */
  reasonKey: string | null;
}

export interface MarketState {
  open: boolean;
  offers: TransferOffer[];
  /** Пилоты без команды. */
  freeAgentIds: string[];
  /** Награды сезона, которые ФИА выдаёт на церемонии. */
  awards: { titleKey: string; driverId?: string; teamId?: string }[];
  season: number;
}

/* ------------------------------------------------------------------ */
/*  Конфиг баланса — целиком редактируется в дебаг-меню                */
/* ------------------------------------------------------------------ */

export interface BalanceConfig {
  /** Стартовые значения. */
  startTeamMoney: number;
  startTeamReputation: number;
  startDriverMoney: number;
  startDriverReputation: number;

  /** Прокачка. */
  upgradeBaseCost: number;
  upgradeCostGrowth: number;
  maxUpgradeLevel: number;
  botUpgradeCost: number;
  botUpgradeChance: number;
  botUpgradeGain: number;

  /** Спонсоры. */
  sponsorMaxAttemptsPerPaddock: number;
  sponsorBaseChance: number;
  sponsorReputationWeight: number;

  /** PR. */
  prCostDirector: number;
  prSuccessChanceDirector: number;
  prFailChanceDirector: number;
  prRepGainDirector: number;
  prRepLossDirector: number;
  prSuccessChanceDriver: number;
  prFailChanceDriver: number;
  prRepGainDriver: number;
  prRepLossDriver: number;
  prMaxAttemptsPerPaddock: number;

  /** Тайные действия. */
  espionageCost: number;
  sabotageCost: number;
  sabotagePositionPenalty: number;
  appealLegalFees: number;
  espionageCaughtRepLoss: number;

  /** Ставки. */
  betOdds: number;
  betExposureChance: number;
  betMaxPerPaddock: number;
  betMinAmount: number;

  /** Награды за гонку. */
  prizeMoneyByPosition: number[];
  reputationByPosition: number[];
  /** Штраф репутации за финиш в последних N позициях. */
  bottomPositionsPenaltyCount: number;
  bottomPositionsRepLoss: number;

  /** Гонка. */
  lapDurationMs: number;
  totalLaps: number;
  pitStopBaseMs: number;
  pitStopPenaltyMaxMs: number;
  pitLaneTransitMs: number;
  jumpStartPenaltyMs: number;
  softPaceBonus: number;
  softDegPerLap: number;
  hardDegPerLap: number;
  wetPaceInDry: number;
  dryPaceInWet: number;
  reliabilityBase: number;
  experimentalReliabilityHit: number;

  /** QTE. */
  qteIntervalMinMs: number;
  qteIntervalMaxMs: number;
  qteBaseWindowMs: number;
  qteWindowPerReactionLevel: number;
  qteRainWindowFactor: number;
  qtePerfectGain: number;
  qteGoodGain: number;
  qteMissLoss: number;
  qteTimeoutLoss: number;
  performanceMin: number;
  performanceMax: number;

  /** Сторонние серии. */
  seriesWinMoney: number;
  seriesWinReputation: number;
  seriesCrashRiskThreshold: number;

  /** Паддок. */
  paddockDurationMs: number;
  seriesStartOffsetMs: number;

  /** Новости. */
  fakeNewsChance: number;
}

/* ------------------------------------------------------------------ */
/*  Трассы                                                             */
/* ------------------------------------------------------------------ */

export interface TrackDef {
  id: string;
  name: string;
  country: string;
  /** SVG-путь контура трассы в системе координат 0..1000 × 0..600. */
  path: string;
  /**
   * Нитка пит-лейна: отходит от трассы перед стартовой линией, идёт вдоль неё
   * и возвращается после. По ней машина ползёт, а не исчезает с карты.
   */
  pitPath: string;
  /** Длина круга в метрах (для антуража). */
  lengthKm: number;
  /** Насколько трасса «обгонная»: 0..1, влияет на частоту QTE обгона. */
  overtaking: number;
  /** Позиция входа в боксы, доля круга 0..1. */
  pitEntry: number;
}

/* ------------------------------------------------------------------ */
/*  Полное состояние игры                                              */
/* ------------------------------------------------------------------ */

export interface GameState {
  version: number;
  createdAt: number;
  updatedAt: number;
  phaseIndex: number;
  timer: PhaseTimer;
  teams: Team[];
  drivers: Driver[];
  players: Player[];
  results: RaceResult[];
  news: NewsItem[];
  pending: PendingAction[];
  penalties: RacePenalty[];
  quali: QualiState | null;
  race: RaceState | null;
  series: SeriesState | null;
  market: MarketState | null;
  config: BalanceConfig;
  /** Порядок трасс по сезонам: [season][raceIndex] -> trackId. */
  calendar: string[][];
  /** Свободный текст от ФИА, показывается на экране проектора. */
  screenMessage: string | null;
}
