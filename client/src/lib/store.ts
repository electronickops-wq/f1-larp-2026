import { create } from 'zustand';
import type {
  GameState,
  Lang,
  NewsItem,
  Player,
  PitChallenge,
  QteChallenge,
} from '@f1/shared';
import type { RaceInit, RaceTick } from '@f1/shared';
import { START_LIGHTS } from '@f1/shared';
import { api, socket, syncClock } from './socket.js';
import { cue, scheduleCue, unlockAudio } from './feedback.js';

const { count: LIGHT_COUNT, stepMs: LIGHT_STEP_MS } = START_LIGHTS;

/**
 * Отложенные сигналы. Красные флаги перезапускают старт, и без отмены старая
 * последовательность запищала бы поверх новой.
 */
const cueTimers: ReturnType<typeof setTimeout>[] = [];

function clearCues(): void {
  while (cueTimers.length) clearTimeout(cueTimers.pop()!);
}

const STORAGE_CODE = 'f1larp.code';
const STORAGE_LANG = 'f1larp.lang';

export interface Toast {
  id: number;
  messageKey: string;
  params?: Record<string, string | number>;
  tone: 'info' | 'success' | 'warn' | 'error';
}

interface AppStore {
  connected: boolean;
  state: GameState | null;
  me: Player | null;
  lang: Lang;
  authError: string | null;
  authPending: boolean;
  toasts: Toast[];

  /* Гонка — держим отдельно от GameState: тик приходит 10 раз в секунду. */
  raceInit: RaceInit | null;
  tick: RaceTick | null;
  lights: { sequenceStartAt: number; lightsOutAt: number } | null;
  qte: QteChallenge | null;
  pit: PitChallenge | null;
  seriesFlashAt: { round: number; flashAt: number } | null;

  setLang: (lang: Lang) => void;
  login: (code: string) => Promise<boolean>;
  logout: () => Promise<void>;
  pushToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
  clearQte: () => void;
  clearPit: () => void;
}

let toastSeq = 0;

function readStoredLang(): Lang {
  const stored = localStorage.getItem(STORAGE_LANG);
  if (stored === 'ru' || stored === 'en') return stored;
  return navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

export const useApp = create<AppStore>((set, get) => ({
  connected: false,
  state: null,
  me: null,
  lang: readStoredLang(),
  authError: null,
  authPending: false,
  toasts: [],

  raceInit: null,
  tick: null,
  lights: null,
  qte: null,
  pit: null,
  seriesFlashAt: null,

  setLang: (lang) => {
    localStorage.setItem(STORAGE_LANG, lang);
    set({ lang });
    void api.setLang(lang);
  },

  login: async (code) => {
    set({ authPending: true, authError: null });
    // Вход — единственный гарантированный жест пользователя за партию.
    // Браузеры разрешают звук только после такого, второго шанса может не быть.
    void unlockAudio();
    const ack = await api.auth(code, get().lang);
    set({ authPending: false });
    if (!ack.ok) {
      set({ authError: ack.errorKey ?? 'join.invalidCode' });
      return false;
    }
    localStorage.setItem(STORAGE_CODE, code);
    return true;
  },

  logout: async () => {
    await api.logout();
    localStorage.removeItem(STORAGE_CODE);
    set({ me: null, state: null });
  },

  pushToast: (t) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    setTimeout(() => get().dismissToast(id), 4200);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  clearQte: () => set({ qte: null }),
  clearPit: () => set({ pit: null }),
}));

/* ------------------------------------------------------------------ */
/*  Подписки на сокет                                                  */
/* ------------------------------------------------------------------ */

let wired = false;

export function wireSocket(): void {
  if (wired) return;
  wired = true;

  socket.on('connect', () => {
    useApp.setState({ connected: true });
    void syncClock();
    // После обрыва связи переавторизуемся сохранённым кодом — игрок ничего не замечает.
    const stored = localStorage.getItem(STORAGE_CODE);
    if (stored) void api.auth(stored, useApp.getState().lang);
  });

  socket.on('disconnect', () => useApp.setState({ connected: false }));

  socket.on('state', (state: GameState) => useApp.setState({ state }));
  socket.on('me', (player: Player | null) => {
    useApp.setState({ me: player });
    if (player?.lang) {
      localStorage.setItem(STORAGE_LANG, player.lang);
    }
  });

  socket.on('toast', (t: Omit<Toast, 'id'>) => {
    useApp.getState().pushToast(t);
    // Важное — штрафы, провалившиеся акции — должно долетать и без взгляда на экран.
    if (t.tone === 'warn' || t.tone === 'error') cue('alert');
  });
  socket.on('news', (_item: NewsItem) => {
    /* Лента приходит внутри state — отдельное событие держим для будущих алертов. */
  });

  socket.on('race:init', (init: RaceInit) => {
    clearCues();
    useApp.setState({ raceInit: init, tick: null });
  });
  socket.on('race:tick', (tick: RaceTick) => useApp.setState({ tick }));
  socket.on('race:lights', (lights: { sequenceStartAt: number; lightsOutAt: number }) => {
    useApp.setState({ lights });
    clearCues();
    // Сигналы совпадают с загорающимися огнями (шаг ровно секунда, см. StartLights),
    // а финальный тон — с гашением. Слушая, стартовать можно не глядя на экран.
    for (let i = 1; i <= LIGHT_COUNT; i++) {
      cueTimers.push(scheduleCue(lights.sequenceStartAt + i * LIGHT_STEP_MS, 'lightOn'));
    }
    cueTimers.push(scheduleCue(lights.lightsOutAt, 'lightsOut'));
  });
  socket.on('race:qte', (challenge: QteChallenge) => {
    useApp.setState({ qte: challenge });
    // Сигнал приурочен к моменту, когда вызов становится активным, а не к приходу пакета.
    scheduleCue(challenge.activeAt, challenge.kind === 'OVERTAKE' ? 'qteUrgent' : 'qte');
  });
  socket.on('race:pit', (challenge: PitChallenge) => {
    useApp.setState({ pit: challenge });
    cue('pit');
  });
  socket.on('series:flash', (p: { round: number; flashAt: number }) => {
    useApp.setState({ seriesFlashAt: p });
    scheduleCue(p.flashAt, 'qteUrgent');
  });
}

/** Есть ли сохранённый код — чтобы не показывать экран входа лишний раз. */
export function hasStoredCode(): boolean {
  return Boolean(localStorage.getItem(STORAGE_CODE));
}

export function storedCode(): string {
  return localStorage.getItem(STORAGE_CODE) ?? '';
}
