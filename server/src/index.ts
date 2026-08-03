import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import express from 'express';
import { Server } from 'socket.io';
import { PHASES } from '@f1/shared';
import { store } from './state/store.js';
import { setupSocket, type TypedServer } from './socket.js';
import { startNewsTicker } from './news/ticker.js';
import { registerPhaseHooks } from './state/wiring.js';
import { resumeIfRunning } from './sim/race.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');
const clientDist = join(repoRoot, 'client', 'dist');

/**
 * SERVER_PORT имеет приоритет: в деве внешние обёртки любят подставлять PORT,
 * который на самом деле принадлежит Vite.
 */
const PORT = Number(process.env.SERVER_PORT ?? process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';

async function main(): Promise<void> {
  registerPhaseHooks();

  const restored = await store.restore();
  console.log(
    restored
      ? '[state] восстановлено из автосохранения'
      : '[state] создано новое состояние игры',
  );

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const state = store.get();
    res.json({
      ok: true,
      phase: PHASES[state.phaseIndex]?.kind,
      phaseIndex: state.phaseIndex,
      players: state.players.filter((p) => p.connected).length,
      updatedAt: state.updatedAt,
    });
  });

  /** Серверное время — резервный канал синхронизации часов, если сокет ещё не поднялся. */
  app.get('/api/time', (_req, res) => {
    res.json({ serverTime: Date.now() });
  });

  // В проде отдаём собранный клиент из того же процесса — один сервис на облаке.
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(join(clientDist, 'index.html'));
    });
    console.log('[http] клиент отдаётся из', clientDist);
  } else {
    console.log('[http] сборки клиента нет — режим разработки, клиент поднимает Vite');
  }

  const httpServer = createServer(app);
  const io: TypedServer = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    // Телеметрия гонки идёт часто и мелкими пакетами.
    perMessageDeflate: false,
    pingInterval: 10_000,
    pingTimeout: 20_000,
  });

  setupSocket(io);
  startNewsTicker();
  // Если процесс перезапустили посреди гонки — продолжаем с того же места.
  resumeIfRunning();

  httpServer.listen(PORT, HOST, () => {
    console.log(`[http] слушаю http://${HOST}:${PORT}`);
  });
}

/*
 * Игра идёт вживую, и падение процесса посреди гонки стоит дороже любой ошибки.
 * Одиночное исключение в обработчике сокета или в тике симуляции не должно
 * ронять сервер: логируем и работаем дальше, состояние всё равно на диске.
 */
process.on('uncaughtException', (err) => {
  console.error('[fatal] необработанное исключение:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[fatal] необработанный отказ промиса:', reason);
});

main().catch((err) => {
  console.error('Не удалось запустить сервер:', err);
  process.exit(1);
});
