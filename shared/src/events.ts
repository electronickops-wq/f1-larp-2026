import type {
  GameState,
  Lang,
  NewsItem,
  Player,
  PitChallenge,
  QteChallenge,
  QteResult,
  Compound,
  UpgradeBranch,
  SeriesId,
} from './types.js';

/* ------------------------------------------------------------------ */
/*  Общий конверт ответа                                               */
/* ------------------------------------------------------------------ */

export interface Ack<T = unknown> {
  ok: boolean;
  /** Ключ i18n с описанием ошибки. */
  errorKey?: string;
  /** Ключ i18n с описанием успеха — показывается тостом. */
  messageKey?: string;
  params?: Record<string, string | number>;
  data?: T;
}

export type AckFn<T = unknown> = (ack: Ack<T>) => void;

/* ------------------------------------------------------------------ */
/*  Компактная телеметрия гонки                                        */
/* ------------------------------------------------------------------ */

/** Порядок полей должен совпадать с packCar() на сервере. */
export type TickCar = [
  /** Индекс в RaceInit.driverIds. */
  idx: number,
  lap: number,
  /** 0..1, округлено до 4 знаков. */
  progress: number,
  position: number,
  /** 0 GRID · 1 RUNNING · 2 PIT_LANE · 3 DNF · 4 FINISHED */
  status: number,
  /** 0 SOFT · 1 HARD · 2 WET */
  compound: number,
  /** 0..100 */
  battery: number,
  /** мс до машины впереди */
  gapAheadMs: number,
  /** мс до лидера */
  gapLeaderMs: number,
  tyreAge: number,
];

export interface RaceInit {
  trackId: string;
  totalLaps: number;
  /** Порядок id пилотов — индексы в TickCar ссылаются сюда. */
  driverIds: string[];
  teamIds: (string | null)[];
}

/** Событие для ленты комментатора; индексы ссылаются на RaceInit.driverIds. */
export interface TickEvent {
  id: string;
  textKey: string;
  d?: number;
  o?: number;
}

export interface RaceTick {
  tick: number;
  /** Серверное время генерации. */
  ts: number;
  leaderLap: number;
  /** 0 DRY · 1 RAIN */
  weather: number;
  /** 0 NONE · 1 VSC · 2 SC */
  safetyCar: number;
  status: string;
  cars: TickCar[];
  /** [индекс пилота, время круга в мс] */
  fastestLap: [number, number] | null;
  /**
   * Последние события гонки.
   * Едут в тике, а не в общем состоянии: во время заезда полный стейт не рассылается,
   * иначе 22 болида по десять раз в секунду забьют канал.
   */
  events: TickEvent[];
}

/* ------------------------------------------------------------------ */
/*  Действия игрока (client → server)                                  */
/* ------------------------------------------------------------------ */

export type PlayerAction =
  /* Директор */
  | { type: 'upgrade.car'; branch: UpgradeBranch }
  | { type: 'upgrade.bot'; driverId: string }
  | { type: 'sponsor.search' }
  | { type: 'pr.director' }
  | { type: 'covert.espionage'; targetTeamId: string }
  | { type: 'covert.sabotage'; targetTeamId: string }
  | { type: 'covert.appeal'; accusedTeamId: string }
  | { type: 'strategy.set'; driverId: string; compound: Compound; stops: number[] }
  | { type: 'strategy.ready' }
  /** Внеплановый вызов в боксы прямо во время гонки — например, под дождь. */
  /**
   * Внеплановый заезд. Состав шин не выбирается: под дождём это дождевые,
   * под нейтрализацией — мягкие. В сухую гонку без жёлтых флагов вызов запрещён.
   */
  | { type: 'pit.now'; driverId: string }
  /* Пилот */
  | { type: 'pr.driver' }
  | { type: 'property.buy'; offerId: string }
  | { type: 'bet.place'; onDriverId: string; amount: number }
  | { type: 'series.enter' }
  /* Межсезонье */
  | { type: 'market.offerToDriver'; driverId: string; salaryPerRace: number; races: number }
  | { type: 'market.releaseDriver'; driverId: string }
  | { type: 'market.applyToTeam'; teamId: string; salaryPerRace: number; races: number }
  | { type: 'market.respondOffer'; offerId: string; accept: boolean }
  | { type: 'market.leaveTeam' }
  | { type: 'market.retire' };

/* ------------------------------------------------------------------ */
/*  Команды ФИА (admin → server)                                       */
/* ------------------------------------------------------------------ */

export type AdminCommand =
  | { type: 'phase.next' }
  | { type: 'phase.prev' }
  | { type: 'phase.jump'; index: number }
  | { type: 'timer.start'; durationMs?: number }
  | { type: 'timer.pause' }
  | { type: 'timer.reset'; durationMs?: number }
  | { type: 'pending.resolve'; id: string; success: boolean }
  | { type: 'quali.start' }
  | { type: 'quali.finish' }
  | { type: 'race.arm' }
  | { type: 'race.start' }
  | { type: 'race.rain'; on: boolean }
  | { type: 'race.safetyCar'; mode: 'NONE' | 'VSC' | 'SC' }
  | { type: 'race.redFlag' }
  | { type: 'race.restart' }
  | { type: 'race.forceDnf'; driverId: string }
  | { type: 'race.penalty'; driverId: string; positions: number }
  | { type: 'race.finish' }
  | { type: 'results.approve' }
  | { type: 'series.start'; series: SeriesId }
  | { type: 'series.nextRound' }
  | { type: 'series.finish' }
  | { type: 'press.reward'; driverId: string; reputation: number; money: number }
  | { type: 'news.push'; ru: string; en: string; headlineRu: string; headlineEn: string }
  | { type: 'screen.message'; text: string | null }
  | { type: 'market.open'; open: boolean }
  | { type: 'debug.patchTeam'; teamId: string; patch: Record<string, unknown> }
  | { type: 'debug.patchDriver'; driverId: string; patch: Record<string, unknown> }
  /** Подвинуть пилота в протоколе до утверждения: страховка на случай сбоя. */
  | { type: 'results.move'; driverId: string; delta: number }
  /** Освободить место: им снова управляет ИИ. */
  | { type: 'seat.release'; playerId: string }
  /** Занять место вручную, не дожидаясь входа по коду. */
  | { type: 'seat.claim'; playerId: string }
  /** Выровнять болиды и рейтинги между занятыми местами — ради честности состава. */
  | { type: 'seat.balance' }
  | { type: 'debug.patchConfig'; patch: Record<string, unknown> }
  | { type: 'debug.reseat'; driverId: string; teamId: string | null }
  | { type: 'debug.assignPlayer'; playerId: string; teamId?: string | null; driverId?: string | null }
  | { type: 'snapshot.save'; label?: string }
  | { type: 'snapshot.load'; file: string }
  | { type: 'snapshot.list' }
  | { type: 'game.reset' };

/* ------------------------------------------------------------------ */
/*  Карта событий сокета                                               */
/* ------------------------------------------------------------------ */

export interface ServerToClient {
  /** Полное (отфильтрованное по роли) состояние игры. */
  state: (state: GameState) => void;
  /** Кто я. */
  me: (player: Player | null) => void;
  /** Разовое уведомление. */
  toast: (t: {
    messageKey: string;
    params?: Record<string, string | number>;
    tone: 'info' | 'success' | 'warn' | 'error';
  }) => void;
  /** Свежая новость — экран проектора показывает её «срочно». */
  news: (item: NewsItem) => void;

  /* Гонка */
  'race:init': (init: RaceInit) => void;
  'race:tick': (tick: RaceTick) => void;
  /** Расписание гашения огней: абсолютное серверное время. */
  'race:lights': (p: { lightsOutAt: number; sequenceStartAt: number }) => void;
  'race:qte': (challenge: QteChallenge) => void;
  'race:qteResolved': (r: QteResult & { performance: number }) => void;
  'race:pit': (challenge: PitChallenge) => void;
  'race:pitResolved': (p: { challengeId: string; lostMs: number }) => void;

  /* Сторонние серии */
  'series:flash': (p: { round: number; flashAt: number }) => void;
}

export interface ClientToServer {
  auth: (p: { code: string; lang?: Lang }, ack: AckFn<{ player: Player }>) => void;
  logout: (ack: AckFn) => void;
  setLang: (p: { lang: Lang }, ack: AckFn) => void;
  /** Мини-NTP: сервер отвечает своим временем. */
  timeSync: (p: { clientSent: number }, ack: AckFn<{ serverTime: number }>) => void;

  action: (a: PlayerAction, ack: AckFn) => void;
  admin: (c: AdminCommand, ack: AckFn) => void;

  'race:startReaction': (p: { pressedAt: number }, ack: AckFn) => void;
  'race:qteResult': (r: QteResult, ack: AckFn) => void;
  'race:pitResult': (p: { challengeId: string; elapsedMs: number; mistakes: number }, ack: AckFn) => void;

  'quali:attempt': (p: { sectors: number[] }, ack: AckFn) => void;

  'series:risk': (p: { risk: [number, number, number] }, ack: AckFn) => void;
  'series:react': (p: { round: number; reactionMs: number }, ack: AckFn) => void;
}

/** Комнаты Socket.IO. */
export const ROOMS = {
  all: 'all',
  admin: 'role:admin',
  directors: 'role:director',
  drivers: 'role:driver',
  screen: 'screen',
  player: (playerId: string) => `player:${playerId}`,
} as const;
