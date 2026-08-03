import { io, type Socket } from 'socket.io-client';
import type { Ack, AdminCommand, PlayerAction } from '@f1/shared';

/**
 * В деве Vite проксирует /socket.io на бэкенд, в проде клиент и сервер живут
 * на одном origin — поэтому адрес не задаётся явно нигде.
 *
 * Сокет пробуется первым, HTTP-опрос — запасной. Порядок именно такой, потому что
 * туннели вроде localtunnel прекрасно проксируют WebSocket и наглухо вешают
 * длинный опрос: с умолчанием socket.io (опрос первым) клиент через такой туннель
 * просто не подключится. На сетях, где режут WebSocket, откат на опрос отработает сам.
 */
export const socket: Socket = io({
  autoConnect: true,
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionDelay: 400,
  reconnectionDelayMax: 3000,
  // Праздник не должен кончиться из-за того, что клиент сдался переподключаться.
  reconnectionAttempts: Infinity,
  timeout: 12_000,
});

/* ------------------------------------------------------------------ */
/*  Синхронизация часов                                                */
/* ------------------------------------------------------------------ */

let clockOffset = 0;
let lastRtt = 0;

/** Серверное время «сейчас» с поправкой на сдвиг часов устройства. */
export function serverNow(): number {
  return Date.now() + clockOffset;
}

export function getClockInfo(): { offset: number; rtt: number } {
  return { offset: clockOffset, rtt: lastRtt };
}

/**
 * Мини-NTP: несколько замеров, берём медиану сдвига.
 * Без этого реакция на гашение огней превращается в лотерею по пингу.
 */
export async function syncClock(samples = 7): Promise<void> {
  const offsets: number[] = [];
  const rtts: number[] = [];

  for (let i = 0; i < samples; i++) {
    const sent = Date.now();
    const serverTime = await new Promise<number | null>((resolve) => {
      const timeout = setTimeout(() => resolve(null), 2000);
      socket.emit('timeSync', { clientSent: sent }, (ack: Ack<{ serverTime: number }>) => {
        clearTimeout(timeout);
        resolve(ack.ok && ack.data ? ack.data.serverTime : null);
      });
    });
    if (serverTime == null) continue;
    const received = Date.now();
    const rtt = received - sent;
    offsets.push(serverTime + rtt / 2 - received);
    rtts.push(rtt);
    await new Promise((r) => setTimeout(r, 40));
  }

  if (!offsets.length) return;
  offsets.sort((a, b) => a - b);
  rtts.sort((a, b) => a - b);
  clockOffset = offsets[Math.floor(offsets.length / 2)]!;
  lastRtt = rtts[Math.floor(rtts.length / 2)]!;
}

/* ------------------------------------------------------------------ */
/*  Промис-обёртки                                                     */
/* ------------------------------------------------------------------ */

function emitAck<T = unknown>(event: string, payload?: unknown): Promise<Ack<T>> {
  return new Promise((resolve) => {
    const timeout = setTimeout(
      () => resolve({ ok: false, errorKey: 'common.error' }),
      8000,
    );
    const done = (ack: Ack<T>) => {
      clearTimeout(timeout);
      resolve(ack ?? { ok: false, errorKey: 'common.error' });
    };
    if (payload === undefined) socket.emit(event, done);
    else socket.emit(event, payload, done);
  });
}

export const api = {
  auth: (code: string, lang?: string) => emitAck<{ player: unknown }>('auth', { code, lang }),
  logout: () => emitAck('logout'),
  setLang: (lang: string) => emitAck('setLang', { lang }),
  action: (action: PlayerAction) => emitAck('action', action),
  admin: <T = unknown>(command: AdminCommand) => emitAck<T>('admin', command),
  startReaction: (pressedAt: number) => emitAck('race:startReaction', { pressedAt }),
  qteResult: (payload: { challengeId: string; outcome: string; accuracy: number }) =>
    emitAck('race:qteResult', payload),
  pitResult: (payload: { challengeId: string; elapsedMs: number; mistakes: number }) =>
    emitAck('race:pitResult', payload),
  qualiAttempt: (sectors: number[]) => emitAck('quali:attempt', { sectors }),
  seriesRisk: (risk: [number, number, number]) => emitAck('series:risk', { risk }),
  seriesReact: (round: number, reactionMs: number) =>
    emitAck('series:react', { round, reactionMs }),
};
