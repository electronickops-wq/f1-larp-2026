import type { Server, Socket } from 'socket.io';
import {
  ROOMS,
  type AckFn,
  type AdminCommand,
  type ClientToServer,
  type GameState,
  type Lang,
  type Player,
  type PlayerAction,
  type ServerToClient,
} from '@f1/shared';
import type { QteResult } from '@f1/shared';
import { store } from './state/store.js';
import { syncSeatFlags } from './state/init.js';
import { projectState, type Audience } from './state/project.js';
import { handlePlayerAction } from './actions/index.js';
import { handleAdminCommand } from './admin/commands.js';
import { submitQualiAttempt } from './sim/quali.js';
import { applyPitResult, registerStartReaction } from './sim/race.js';
import { submitQteResult } from './sim/qte.js';
import { submitReaction, submitRisk } from './series/index.js';
import { sendRaceInitTo } from './sim/broadcast.js';

/** Код, по которому подключается ноутбук с проектором. */
export const SCREEN_CODE = 'SCREEN';

export type TypedServer = Server<ClientToServer, ServerToClient>;
export type TypedSocket = Socket<ClientToServer, ServerToClient>;

interface Session {
  playerId: string | null;
  isScreen: boolean;
}

const sessions = new Map<string, Session>();

let ioRef: TypedServer | null = null;

export function getIo(): TypedServer {
  if (!ioRef) throw new Error('Socket.IO не инициализирован');
  return ioRef;
}

/** Приводит введённый код к каноническому виду: регистр и пробелы игрока не подводят. */
function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function findPlayerByCode(state: GameState, code: string): Player | undefined {
  const normalized = normalizeCode(code);
  return state.players.find((p) => normalizeCode(p.code) === normalized);
}

function audienceFor(session: Session | undefined, state: GameState): Audience {
  if (!session) return { kind: 'anon' };
  if (session.isScreen) return { kind: 'screen' };
  const player = state.players.find((p) => p.id === session.playerId);
  if (!player) return { kind: 'anon' };
  if (player.role === 'admin') return { kind: 'admin' };
  return { kind: 'player', player };
}

/**
 * Отправляет одному сокету его личную проекцию состояния.
 * Если гонка уже идёт, следом уходит состав участников — иначе поздно
 * подключившийся проектор или переподключившийся телефон не расшифруют телеметрию.
 */
export function pushState(socket: TypedSocket, state = store.get()): void {
  const session = sessions.get(socket.id);
  socket.emit('state', projectState(state, audienceFor(session, state)));
  if (state.race) sendRaceInitTo(socket, state);
}

/** Рассылка всем — каждому своя проекция. */
export function broadcastState(state = store.get()): void {
  if (!ioRef) return;
  for (const [socketId, session] of sessions) {
    const socket = ioRef.sockets.sockets.get(socketId);
    if (!socket) continue;
    socket.emit('state', projectState(state, audienceFor(session, state)));
  }
}

export function toastPlayer(
  playerId: string,
  messageKey: string,
  tone: 'info' | 'success' | 'warn' | 'error' = 'info',
  params?: Record<string, string | number>,
): void {
  ioRef?.to(ROOMS.player(playerId)).emit('toast', { messageKey, params, tone });
}

export function toastAll(
  messageKey: string,
  tone: 'info' | 'success' | 'warn' | 'error' = 'info',
  params?: Record<string, string | number>,
): void {
  ioRef?.emit('toast', { messageKey, params, tone });
}

function joinRooms(socket: TypedSocket, player: Player): void {
  socket.join(ROOMS.all);
  socket.join(ROOMS.player(player.id));
  if (player.role === 'admin') socket.join(ROOMS.admin);
  if (player.role === 'director') socket.join(ROOMS.directors);
  if (player.role === 'driver') socket.join(ROOMS.drivers);
}

function leaveRooms(socket: TypedSocket): void {
  for (const room of socket.rooms) {
    if (room !== socket.id) socket.leave(room);
  }
}

function markConnection(playerId: string, connected: boolean): void {
  store.mutate((state) => {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return;
    player.connected = connected;
    player.lastSeen = Date.now();
  });
}

/** Игрок, привязанный к сокету, из актуального состояния. */
function playerOf(socket: TypedSocket): Player | undefined {
  const session = sessions.get(socket.id);
  if (!session?.playerId) return undefined;
  return store.get().players.find((p) => p.id === session.playerId);
}

/** Игрок всё ещё держит хотя бы один сокет? */
function hasOtherSocket(playerId: string, exceptSocketId: string): boolean {
  for (const [socketId, session] of sessions) {
    if (socketId === exceptSocketId) continue;
    if (session.playerId === playerId) return true;
  }
  return false;
}

export function setupSocket(io: TypedServer): void {
  ioRef = io;

  store.subscribe((state) => broadcastState(state));

  io.on('connection', (socket: TypedSocket) => {
    sessions.set(socket.id, { playerId: null, isScreen: false });

    socket.on('auth', ({ code, lang }, ack: AckFn<{ player: Player }>) => {
      const state = store.get();

      if (normalizeCode(code) === SCREEN_CODE) {
        leaveRooms(socket);
        sessions.set(socket.id, { playerId: null, isScreen: true });
        socket.join(ROOMS.screen);
        pushState(socket);
        socket.emit('me', null);
        ack({ ok: true });
        return;
      }

      const player = findPlayerByCode(state, code);
      if (!player) {
        ack({ ok: false, errorKey: 'join.invalidCode' });
        return;
      }

      leaveRooms(socket);
      sessions.set(socket.id, { playerId: player.id, isScreen: false });
      joinRooms(socket, player);

      store.mutate((s) => {
        const p = s.players.find((x) => x.id === player.id);
        if (!p) return;
        // Первый вход по коду забирает место у ИИ и делает его игровым.
        p.claimed = true;
        p.connected = true;
        p.lastSeen = Date.now();
        if (lang) p.lang = lang;
        syncSeatFlags(s);
      });

      const fresh = store.get().players.find((p) => p.id === player.id)!;
      socket.emit('me', fresh);
      pushState(socket);
      ack({ ok: true, data: { player: fresh } });
    });

    socket.on('logout', (ack: AckFn) => {
      const session = sessions.get(socket.id);
      if (session?.playerId && !hasOtherSocket(session.playerId, socket.id)) {
        markConnection(session.playerId, false);
      }
      leaveRooms(socket);
      sessions.set(socket.id, { playerId: null, isScreen: false });
      socket.emit('me', null);
      ack({ ok: true });
    });

    socket.on('setLang', ({ lang }: { lang: Lang }, ack: AckFn) => {
      const session = sessions.get(socket.id);
      if (!session?.playerId) {
        ack({ ok: true });
        return;
      }
      store.mutate((state) => {
        const player = state.players.find((p) => p.id === session.playerId);
        if (player) player.lang = lang;
      });
      ack({ ok: true });
    });

    /**
     * Мини-NTP. Реакционные QTE считаются по абсолютному серверному времени,
     * поэтому клиенту нужно знать свой сдвиг часов относительно сервера.
     */
    socket.on('timeSync', (_p, ack: AckFn<{ serverTime: number }>) => {
      ack({ ok: true, data: { serverTime: Date.now() } });
    });

    socket.on('action', (action: PlayerAction, ack: AckFn) => {
      const session = sessions.get(socket.id);
      const state = store.get();
      const player = state.players.find((p) => p.id === session?.playerId);
      if (!player) {
        ack({ ok: false, errorKey: 'err.forbidden' });
        return;
      }
      ack(handlePlayerAction(player, action));
    });

    socket.on('admin', (command: AdminCommand, ack: AckFn) => {
      const session = sessions.get(socket.id);
      const state = store.get();
      const player = state.players.find((p) => p.id === session?.playerId);
      if (!player || player.role !== 'admin') {
        ack({ ok: false, errorKey: 'err.forbidden' });
        return;
      }
      void Promise.resolve(handleAdminCommand(command)).then(ack);
    });

    /* ---------------------- Квалификация ---------------------- */
    socket.on('quali:attempt', ({ sectors }: { sectors: number[] }, ack: AckFn) => {
      const player = playerOf(socket);
      if (!player) {
        ack({ ok: false, errorKey: 'err.forbidden' });
        return;
      }
      ack(submitQualiAttempt(player, sectors));
    });

    /* --------------------------- Гонка ------------------------- */
    socket.on('race:startReaction', ({ pressedAt }: { pressedAt: number }, ack: AckFn) => {
      const player = playerOf(socket);
      if (!player?.driverId) {
        ack({ ok: false, errorKey: 'err.forbidden' });
        return;
      }
      ack(registerStartReaction(player.driverId, pressedAt));
    });

    socket.on('race:qteResult', (result: QteResult, ack: AckFn) => {
      const player = playerOf(socket);
      if (!player?.driverId) {
        ack({ ok: false, errorKey: 'err.forbidden' });
        return;
      }
      const accepted = submitQteResult(player.driverId, result);
      ack(accepted ? { ok: true } : { ok: false, errorKey: 'err.notFound' });
    });

    socket.on(
      'race:pitResult',
      (
        { challengeId, elapsedMs, mistakes }: { challengeId: string; elapsedMs: number; mistakes: number },
        ack: AckFn,
      ) => {
        const player = playerOf(socket);
        if (!player?.teamId) {
          ack({ ok: false, errorKey: 'err.forbidden' });
          return;
        }
        const state = store.get();
        const car = Object.values(state.race?.cars ?? {}).find(
          (c) => c.teamId === player.teamId && c.status === 'PIT_LANE',
        );
        if (!car) {
          ack({ ok: false, errorKey: 'err.notFound' });
          return;
        }
        // Каждая ошибка стоит времени вдобавок к самому темпу прохождения.
        const lost = Math.max(0, elapsedMs - 1_800) + mistakes * 900;
        applyPitResult(car.driverId, challengeId, lost);
        ack({ ok: true, data: { lostMs: lost } });
      },
    );

    /* ---------------------- Сторонние серии -------------------- */
    socket.on('series:risk', ({ risk }: { risk: [number, number, number] }, ack: AckFn) => {
      const player = playerOf(socket);
      if (!player?.driverId) {
        ack({ ok: false, errorKey: 'err.forbidden' });
        return;
      }
      ack(submitRisk(player.driverId, risk));
    });

    socket.on(
      'series:react',
      ({ round, reactionMs }: { round: number; reactionMs: number }, ack: AckFn) => {
        const player = playerOf(socket);
        if (!player?.driverId) {
          ack({ ok: false, errorKey: 'err.forbidden' });
          return;
        }
        ack(submitReaction(player.driverId, round, reactionMs));
      },
    );

    socket.on('disconnect', () => {
      const session = sessions.get(socket.id);
      sessions.delete(socket.id);
      if (session?.playerId && !hasOtherSocket(session.playerId, socket.id)) {
        markConnection(session.playerId, false);
      }
    });
  });
}

/** Сокеты конкретного игрока — нужно QTE-рассылке. */
export function socketsOfPlayer(playerId: string): TypedSocket[] {
  if (!ioRef) return [];
  const out: TypedSocket[] = [];
  for (const [socketId, session] of sessions) {
    if (session.playerId !== playerId) continue;
    const socket = ioRef.sockets.sockets.get(socketId);
    if (socket) out.push(socket);
  }
  return out;
}
