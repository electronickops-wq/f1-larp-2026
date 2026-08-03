/**
 * Репетиция: поднимает гонку, за игроков играют боты и не останавливаются.
 * Нужно, чтобы посмотреть, как выглядит трансляция на проекторе, без живых людей.
 *
 * Коды берутся из состояния, так что репетировать можно любой состав:
 *
 *   node scripts/rehearse.mjs [http://localhost:3000] [--laps 10] [--directors 4] [--drivers 5]
 *
 * Останавливается по Ctrl+C. После репетиции: node scripts/reset.mjs
 */
import { io } from 'socket.io-client';

const args = process.argv.slice(2);
const URL = args.find((a) => a.startsWith('http')) ?? 'http://localhost:3000';
const numberArg = (flag, fallback) => {
  const i = args.indexOf(flag);
  if (i < 0) return fallback;
  const value = Number(args[i + 1]);
  return Number.isFinite(value) ? value : fallback;
};

const LAPS = numberArg('--laps', 10);
const WANT_DIRECTORS = numberArg('--directors', 4);
const WANT_DRIVERS = numberArg('--drivers', 5);
const FIA_CODE = 'FIA-2026';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(code) {
  return new Promise((resolve, reject) => {
    const socket = io(URL, { transports: ['websocket'] });
    socket.state = null;
    socket.me = null;
    socket.on('state', (s) => (socket.state = s));
    socket.on('me', (p) => (socket.me = p));
    socket.on('connect', () =>
      socket.emit('auth', { code }, (ack) =>
        ack?.ok ? resolve(socket) : reject(new Error(`auth ${code}: ${ack?.errorKey}`)),
      ),
    );
    socket.on('connect_error', reject);
  });
}

const emit = (socket, event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, (ack) => resolve(ack ?? { ok: false })));

async function main() {
  const fia = await connect(FIA_CODE);
  await sleep(400);

  // Сброс до входа игроков: иначе он снимет занятость с только что занятых мест.
  await emit(fia, 'admin', { type: 'game.reset' });
  await sleep(500);
  for (const seat of (fia.state?.players ?? []).filter((p) => p.claimed && p.role !== 'admin')) {
    await emit(fia, 'admin', { type: 'seat.release', playerId: seat.id });
  }
  await sleep(300);

  // Занимаем места по списку из состояния: сколько попросили, столько и займём.
  const seats = fia.state?.players ?? [];
  const directorSeats = seats.filter((p) => p.role === 'director').slice(0, WANT_DIRECTORS);
  const teamIds = new Set(directorSeats.map((s) => s.teamId));
  const driverSeats = seats
    .filter((p) => p.role === 'driver' && fia.state.drivers.find((d) => d.id === p.driverId)?.teamId)
    .sort((a, b) => Number(teamIds.has(b.teamId)) - Number(teamIds.has(a.teamId)))
    .slice(0, WANT_DRIVERS);

  const directors = [];
  for (const seat of directorSeats) {
    directors.push(await connect(seat.code));
    await sleep(60);
  }
  const drivers = [];
  for (const seat of driverSeats) {
    drivers.push(await connect(seat.code));
    await sleep(60);
  }
  console.log(`репетиция: директоров ${directors.length}, пилотов ${drivers.length}`);

  // Боты за игроков: старт, QTE, пит-стопы.
  for (const socket of drivers) {
    socket.on('race:lights', ({ lightsOutAt }) =>
      setTimeout(
        () => socket.emit('race:startReaction', { pressedAt: Date.now() }, () => {}),
        Math.max(0, lightsOutAt - Date.now() + 200 + Math.random() * 200),
      ),
    );
    socket.on('race:qte', (c) =>
      setTimeout(
        () => {
          const roll = Math.random();
          socket.emit(
            'race:qteResult',
            {
              challengeId: c.id,
              outcome: roll < 0.5 ? 'PERFECT' : roll < 0.85 ? 'GOOD' : 'MISS',
              accuracy: Math.random(),
            },
            () => {},
          );
        },
        Math.max(0, c.activeAt - Date.now() + 150 + Math.random() * 250),
      ),
    );
  }
  for (const socket of directors) {
    socket.on('race:pit', (c) =>
      setTimeout(
        () =>
          socket.emit(
            'race:pitResult',
            { challengeId: c.id, elapsedMs: 1900 + Math.random() * 1200, mistakes: 0 },
            () => {},
          ),
        1000,
      ),
    );
  }

  await emit(fia, 'admin', { type: 'debug.patchConfig', patch: { totalLaps: LAPS } });

  console.log('· квалификация');
  await emit(fia, 'admin', { type: 'phase.jump', index: 2 });
  await sleep(300);
  await emit(fia, 'admin', { type: 'quali.start' });
  for (const socket of drivers) {
    await emit(socket, 'quali:attempt', {
      sectors: [0.6 + Math.random() * 0.4, 0.6 + Math.random() * 0.4, 0.6 + Math.random() * 0.4],
    });
  }
  await sleep(6_000);
  await emit(fia, 'admin', { type: 'quali.finish' });
  await sleep(600);

  console.log('· гонка');
  await emit(fia, 'admin', { type: 'phase.jump', index: 3 });
  await sleep(500);
  for (const socket of directors) {
    const mine = (socket.state?.drivers ?? []).filter((d) => d.teamId === socket.me?.teamId);
    for (const driver of mine) {
      await emit(socket, 'action', {
        type: 'strategy.set',
        driverId: driver.id,
        compound: Math.random() < 0.5 ? 'SOFT' : 'HARD',
        stops: [Math.round(LAPS / 2)],
      });
    }
    await emit(socket, 'action', { type: 'strategy.ready' });
  }
  await emit(fia, 'admin', { type: 'race.arm' });
  await sleep(500);
  await emit(fia, 'admin', { type: 'race.start' });

  console.log(`· поехали, ${LAPS} кругов. Смотрите /screen. Ctrl+C — выход.`);

  const keepAlive = setInterval(() => {
    const status = fia.state?.race?.status;
    if (status === 'FINISHED') {
      console.log('· финиш');
      clearInterval(keepAlive);
      void emit(fia, 'admin', { type: 'phase.jump', index: 4 });
    }
  }, 2_000);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
