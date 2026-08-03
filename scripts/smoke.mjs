/**
 * Прогон полного гоночного уик-энда без людей.
 *
 * Коды не зашиты: скрипт входит как ФИА, забирает список мест из состояния
 * и занимает столько, сколько попросили. Так проверяется главное свойство игры —
 * она не зависит от числа пришедших.
 *
 *   node scripts/smoke.mjs [http://localhost:3000] [--directors 2] [--drivers 3]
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

const WANT_DIRECTORS = numberArg('--directors', 2);
const WANT_DRIVERS = numberArg('--drivers', 3);
const FIA_CODE = 'FIA-2026';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('·', ...a);

let failures = 0;
function check(condition, label) {
  if (condition) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
}

function connect(code) {
  return new Promise((resolve, reject) => {
    const socket = io(URL, { transports: ['websocket'] });
    socket.state = null;
    socket.me = null;
    socket.on('state', (s) => (socket.state = s));
    socket.on('me', (p) => (socket.me = p));
    socket.on('connect', () =>
      socket.emit('auth', { code, lang: 'ru' }, (ack) =>
        ack?.ok ? resolve(socket) : reject(new Error(`auth ${code}: ${ack?.errorKey}`)),
      ),
    );
    socket.on('connect_error', reject);
    setTimeout(() => reject(new Error(`timeout ${code}`)), 8000);
  });
}

const emit = (socket, event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, (ack) => resolve(ack ?? { ok: false })));

const admin = (socket, command) => emit(socket, 'admin', command);
const act = (socket, action) => emit(socket, 'action', action);

async function until(socket, predicate, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (socket.state && predicate(socket.state)) return true;
    await sleep(120);
  }
  console.error(`  ! таймаут ожидания: ${label}`);
  failures += 1;
  return false;
}

function phaseIndexOf(kind, season, race) {
  const perRace = ['PADDOCK', 'QUALIFYING', 'RACE', 'RACE_RESULTS'];
  const offset = season === 1 ? 1 : 14;
  return offset + (race - 1) * 4 + perRace.indexOf(kind);
}

async function main() {
  log(`подключаюсь к ${URL}`);
  const fia = await connect(FIA_CODE);
  await sleep(400);

  log('сбрасываю игру');
  await admin(fia, { type: 'game.reset' });
  await sleep(500);

  // Сброс намеренно сохраняет занятые места, поэтому для чистоты прогона
  // освобождаем всё, что осталось от предыдущего запуска.
  for (const seat of (fia.state?.players ?? []).filter((p) => p.claimed && p.role !== 'admin')) {
    await admin(fia, { type: 'seat.release', playerId: seat.id });
  }
  await sleep(300);

  /* --- Разбор мест: коды берём из состояния, а не из константы --- */
  const seats = fia.state?.players ?? [];
  const directorSeats = seats.filter((p) => p.role === 'director');
  const seatedDriverSeats = seats.filter(
    (p) => p.role === 'driver' && fia.state.drivers.find((d) => d.id === p.driverId)?.teamId,
  );
  check(directorSeats.length === 11, `директорских мест: ${directorSeats.length}`);
  check(seatedDriverSeats.length === 22, `пилотских мест в пелотоне: ${seatedDriverSeats.length}`);
  check(
    seats.every((p) => p.role === 'admin' || p.claimed === false),
    'все места изначально за ИИ',
  );
  check(
    new Set(seats.map((s) => s.code)).size === seats.length,
    'коды уникальны',
  );

  // Берём директоров из разных команд, а пилотов — и из их команд, и из ботовских.
  const chosenDirectors = directorSeats.slice(0, WANT_DIRECTORS);
  const directorTeamIds = new Set(chosenDirectors.map((s) => s.teamId));
  const fromDirectorTeams = seatedDriverSeats.filter((s) => directorTeamIds.has(s.teamId));
  const fromBotTeams = seatedDriverSeats.filter((s) => !directorTeamIds.has(s.teamId));
  const chosenDrivers = [...fromDirectorTeams, ...fromBotTeams].slice(0, WANT_DRIVERS);

  log(`занимаю мест: директоров ${chosenDirectors.length}, пилотов ${chosenDrivers.length}`);

  // Соединения открываем вразнобой: залпом из трёх десятков сокетов упирается
  // не игра, а лимит на темп подключений в окружении.
  const directors = [];
  for (const seat of chosenDirectors) {
    directors.push(await connect(seat.code));
    await sleep(60);
  }
  const drivers = [];
  for (const seat of chosenDrivers) {
    drivers.push(await connect(seat.code));
    await sleep(60);
  }
  await sleep(400);

  check(
    (fia.state?.teams ?? []).filter((t) => t.isPlayerTeam).length === chosenDirectors.length,
    'вход по коду сделал команды игровыми',
  );
  check(
    (fia.state?.drivers ?? []).filter((d) => d.isPlayer).length === chosenDrivers.length,
    'вход по коду посадил игроков за руль',
  );

  /* --- Автоматика за игроков --- */
  for (const socket of drivers) {
    socket.on('race:lights', ({ lightsOutAt }) => {
      const jitter = Math.random() < 0.15 ? -120 : 180 + Math.random() * 220;
      setTimeout(
        () => socket.emit('race:startReaction', { pressedAt: Date.now() }, () => {}),
        Math.max(0, lightsOutAt - Date.now() + jitter),
      );
    });
    socket.on('race:qte', (c) => {
      setTimeout(
        () => {
          const roll = Math.random();
          socket.emit(
            'race:qteResult',
            {
              challengeId: c.id,
              outcome: roll < 0.45 ? 'PERFECT' : roll < 0.8 ? 'GOOD' : 'MISS',
              accuracy: Math.random(),
            },
            () => {},
          );
        },
        Math.max(0, c.activeAt - Date.now() + 120 + Math.random() * 260),
      );
    });
  }
  for (const socket of directors) {
    socket.on('race:pit', (c) =>
      setTimeout(
        () =>
          socket.emit(
            'race:pitResult',
            {
              challengeId: c.id,
              elapsedMs: 1800 + Math.random() * 1500,
              mistakes: Math.random() < 0.3 ? 1 : 0,
            },
            () => {},
          ),
        900 + Math.random() * 900,
      ),
    );
  }

  await admin(fia, {
    type: 'debug.patchConfig',
    patch: { totalLaps: 4, lapDurationMs: 7000, qteIntervalMinMs: 1200, qteIntervalMaxMs: 2200 },
  });
  await sleep(200);

  /* ------------------------- Паддок -------------------------- */
  log('паддок');
  await admin(fia, { type: 'phase.jump', index: phaseIndexOf('PADDOCK', 1, 1) });
  await sleep(400);

  const balance = await admin(fia, { type: 'seat.balance' });
  check(balance.ok, 'состав выровнен одной кнопкой');
  if (directors.length > 1) {
    const levels = new Set(
      fia.state.teams.filter((t) => t.isPlayerTeam).map((t) => t.baseCarLevel),
    );
    check(levels.size === 1, 'у игровых команд одинаковый уровень болида');
  }
  if (drivers.length > 1) {
    const ratings = new Set(fia.state.drivers.filter((d) => d.isPlayer).map((d) => d.rating));
    check(ratings.size === 1, 'у игроков-пилотов одинаковый рейтинг');
  }

  if (directors.length) {
    check((await act(directors[0], { type: 'upgrade.car', branch: 'pace' })).ok, 'апгрейд болида');
    check((await act(directors[0], { type: 'sponsor.search' })).ok, 'поиск спонсора');

    const target = fia.state.teams.find((t) => t.id !== directors[0].me.teamId);
    check(
      (await act(directors[0], { type: 'covert.espionage', targetTeamId: target.id })).ok,
      'заявка на шпионаж',
    );
    await sleep(300);
    const pendingId = fia.state?.pending?.find((p) => p.status === 'PENDING')?.id;
    check(Boolean(pendingId), 'заявка видна ФИА');
    if (pendingId) {
      check(
        (await admin(fia, { type: 'pending.resolve', id: pendingId, success: true })).ok,
        'ФИА разрешает шпионаж',
      );
    }
  }

  if (drivers.length) {
    check((await act(drivers[0], { type: 'pr.driver' })).ok, 'PR-акция пилота');

    for (const socket of drivers) await act(socket, { type: 'series.enter' });
    check((await admin(fia, { type: 'series.start', series: 'LE_MANS' })).ok, 'старт серии');
    await sleep(300);
    for (const socket of drivers) await emit(socket, 'series:risk', { risk: [4, 3, 3] });
    for (const socket of drivers) {
      socket.on('series:flash', ({ round, flashAt }) =>
        setTimeout(
          () => socket.emit('series:react', { round, reactionMs: 150 + Math.random() * 400 }, () => {}),
          Math.max(0, flashAt - Date.now() + 150 + Math.random() * 400),
        ),
      );
    }
    await admin(fia, { type: 'series.nextRound' });
    await until(fia, (s) => s.series?.status === 'FINISHED', 40_000, 'итоги серии');
    check((fia.state?.series?.standings?.length ?? 0) > 0, 'протокол серии заполнен');
  }

  /* ---------------------- Квалификация ----------------------- */
  log('квалификация');
  await admin(fia, { type: 'phase.jump', index: phaseIndexOf('QUALIFYING', 1, 1) });
  await sleep(300);
  await admin(fia, { type: 'quali.start' });
  for (const socket of drivers) {
    for (let attempt = 0; attempt < 2; attempt++) {
      await emit(socket, 'quali:attempt', {
        sectors: [Math.random(), Math.random(), Math.random()],
      });
      await sleep(120);
    }
  }
  await sleep(4_000);
  await admin(fia, { type: 'quali.finish' });
  await sleep(400);

  check((fia.state?.quali?.grid ?? []).length === 22, 'решётка из 22 болидов');
  check(Object.keys(fia.state?.quali?.best ?? {}).length === 22, 'у всех есть время круга');

  /* --------------------------- Гонка -------------------------- */
  log('гонка');
  await admin(fia, { type: 'phase.jump', index: phaseIndexOf('RACE', 1, 1) });
  await sleep(400);
  check(Object.keys(fia.state?.race?.cars ?? {}).length === 22, 'на старте 22 машины');

  // Ботовские команды готовы сами — ждать надо только людей.
  const botTeamsReady = Object.entries(fia.state.race.strategies).every(([teamId, s]) => {
    const team = fia.state.teams.find((t) => t.id === teamId);
    return team?.isPlayerTeam ? true : s.ready;
  });
  check(botTeamsReady, 'команды без директора-человека готовы автоматически');

  for (const socket of directors) {
    const mine = (socket.state?.drivers ?? []).filter((d) => d.teamId === socket.me?.teamId);
    for (const driver of mine) {
      await act(socket, {
        type: 'strategy.set',
        driverId: driver.id,
        compound: Math.random() < 0.5 ? 'SOFT' : 'HARD',
        stops: [2],
      });
    }
    await act(socket, { type: 'strategy.ready' });
  }
  await sleep(300);
  check(
    Object.values(fia.state?.race?.strategies ?? {}).every((s) => s.ready),
    'все команды подтвердили готовность',
  );

  await admin(fia, { type: 'race.arm' });
  await sleep(300);
  await admin(fia, { type: 'race.start' });
  await until(fia, (s) => s.race?.status === 'RUNNING', 20_000, 'старт гонки');
  log('поехали');

  let ticks = 0;
  let gapOrderBroken = 0;
  fia.on('race:tick', (tick) => {
    ticks += 1;
    const running = tick.cars
      .filter((c) => c[4] === 1 || c[4] === 2 || c[4] === 4)
      .sort((a, b) => a[3] - b[3]);
    for (let i = 1; i < running.length; i++) {
      if (running[i][8] + 1 < running[i - 1][8]) gapOrderBroken += 1;
    }
  });

  await sleep(5_000);
  const lapsBeforeRedFlag = fia.state?.race?.leaderLap ?? 0;
  await admin(fia, { type: 'race.redFlag' });
  await sleep(500);
  check(fia.state?.race?.status === 'RED_FLAG', 'гонка остановлена красными флагами');
  check((fia.state?.race?.restartFromLap ?? -1) === lapsBeforeRedFlag, 'пройденные круги сохранены');
  await admin(fia, { type: 'race.restart' });
  await until(fia, (s) => s.race?.status === 'RUNNING', 20_000, 'рестарт после красных флагов');
  check((fia.state?.race?.leaderLap ?? 0) >= lapsBeforeRedFlag, 'после рестарта круги не обнулились');

  setTimeout(() => void admin(fia, { type: 'race.rain', on: true }), 4_000);
  setTimeout(() => void admin(fia, { type: 'race.safetyCar', mode: 'VSC' }), 7_000);
  setTimeout(() => void admin(fia, { type: 'race.safetyCar', mode: 'NONE' }), 11_000);

  await until(fia, (s) => s.race?.status === 'FINISHED', 180_000, 'финиш гонки');
  check(ticks > 50, `телеметрия шла потоком (${ticks} тиков)`);
  check(gapOrderBroken === 0, `интервалы монотонны по позициям (нарушений: ${gapOrderBroken})`);

  const cars = Object.values(fia.state?.race?.cars ?? {});
  check(
    cars.every((c) => Number.isFinite(c.distance) && c.distance >= 0),
    'дистанции без NaN',
  );
  check(cars.filter((c) => c.status === 'FINISHED').length > 0, 'кто-то доехал до финиша');
  const positions = cars.map((c) => c.position).sort((a, b) => a - b);
  check(positions.every((p, i) => p === i + 1), 'позиции пронумерованы без дыр');

  /* -------------------------- Итоги --------------------------- */
  log('итоги');
  await admin(fia, { type: 'phase.jump', index: phaseIndexOf('RACE_RESULTS', 1, 1) });
  await sleep(500);

  const result = fia.state?.results?.find((r) => r.season === 1 && r.race === 1);
  check(result?.entries?.length === 22, 'в протоколе 22 строки');

  const sampleTeamId = fia.state.teams[0].id;
  const moneyBefore = fia.state.teams.find((t) => t.id === sampleTeamId)?.money ?? 0;
  check((await admin(fia, { type: 'results.approve' })).ok, 'ФИА утверждает результаты');
  await sleep(500);

  const approvedResult = fia.state?.results?.find((r) => r.season === 1 && r.race === 1);
  check(approvedResult?.approved === true, 'протокол помечен утверждённым');
  const totalPoints = (approvedResult?.entries ?? []).reduce((s, e) => s + e.points, 0);
  check(totalPoints > 0, `очки начислены (${totalPoints})`);
  check(
    (fia.state.teams.find((t) => t.id === sampleTeamId)?.money ?? 0) !== moneyBefore,
    'призовые и зарплаты проведены',
  );

  /* ------------------------ Межсезонье ------------------------ */
  log('межсезонье');
  await admin(fia, { type: 'phase.jump', index: 13 });
  await sleep(400);
  check(Boolean(fia.state?.market), 'рынок открыт');
  await admin(fia, { type: 'market.open', open: true });
  await sleep(200);

  if (directors.length) {
    const bot = fia.state.drivers.find(
      (d) => d.teamId === directors[0].me.teamId && !d.isPlayer,
    );
    if (bot) {
      check(
        (await act(directors[0], { type: 'market.releaseDriver', driverId: bot.id })).ok,
        'директор расторгает контракт с ботом',
      );
    }
  }

  // Пилот уходит в никуда — движок обязан посадить его обратно к началу сезона.
  if (drivers.length) {
    check((await act(drivers[0], { type: 'market.leaveTeam' })).ok, 'пилот уходит из команды');
    await sleep(300);
  }

  await admin(fia, { type: 'phase.jump', index: 14 });
  await sleep(600);

  let seatingOk = true;
  for (const team of fia.state?.teams ?? []) {
    const count = (fia.state?.drivers ?? []).filter(
      (d) => d.teamId === team.id && !d.careerEnded,
    ).length;
    if (count !== 2) {
      seatingOk = false;
      console.error(`    ${team.shortName}: занято мест ${count}`);
    }
  }
  check(seatingOk, 'после закрытия рынка все места заполнены');
  check(
    (fia.state?.drivers ?? []).every((d) => !d.isPlayer || d.teamId || d.careerEnded),
    'ни один живой пилот не остался без команды',
  );

  for (const socket of [fia, ...directors, ...drivers]) socket.close();

  console.log('');
  console.log(failures === 0 ? 'ВСЁ ЗЕЛЁНОЕ' : `ПРОВАЛОВ: ${failures}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
