/**
 * Проверка гоночного узла: финиш, красный флаг, протокол, влияние рейтинга.
 *
 * Эти вещи ломались тише всего — гонка «заканчивалась» на третьем финишировавшем,
 * красный флаг воскрешал разбитые машины, а порядок в протоколе менялся между
 * пересчётами. Тест ловит именно их.
 *
 *   node scripts/racecheck.mjs [http://localhost:3000]
 */
import { io } from 'socket.io-client';

const URL = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:3000';
const FIA_CODE = 'FIA-2026';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (c, l) => {
  console.log(`${c ? '  ✓' : '  ✗'} ${l}`);
  if (!c) bad++;
};

function connect(code) {
  return new Promise((res, rej) => {
    const s = io(URL, { transports: ['websocket', 'polling'] });
    s.on('state', (st) => (s.state = st));
    s.on('me', (p) => (s.me = p));
    s.on('connect', () =>
      s.emit('auth', { code }, (a) => (a?.ok ? res(s) : rej(new Error(a?.errorKey)))),
    );
    s.on('connect_error', rej);
    setTimeout(() => rej(new Error(`timeout ${code}`)), 20000);
  });
}

const emit = (s, ev, p) => new Promise((r) => s.emit(ev, p, (a) => r(a ?? { ok: false })));
const admin = (s, c) => emit(s, 'admin', c);

async function until(s, pred, ms, label) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (s.state && pred(s.state)) return true;
    await sleep(150);
  }
  console.error(`  ! таймаут: ${label}`);
  bad++;
  return false;
}

async function main() {
  const fia = await connect(FIA_CODE);
  await sleep(400);

  await admin(fia, { type: 'game.reset' });
  await sleep(500);
  for (const seat of (fia.state?.players ?? []).filter((p) => p.claimed && p.role !== 'admin')) {
    await admin(fia, { type: 'seat.release', playerId: seat.id });
  }
  await sleep(300);

  /* --- Расклад сил должен различаться уже к первой гонке --- */
  await admin(fia, { type: 'phase.jump', index: 1 });
  await sleep(600);
  const upg = fia.state.teams.map((t) => ({
    n: t.shortName,
    car: t.baseCarLevel,
    p: t.upgrades.pace + t.upgrades.reliability + t.upgrades.reaction + t.upgrades.experimental,
    money: t.money,
  }));
  ok(new Set(upg.map((u) => u.p)).size > 1, 'ИИ-команды прокачаны по-разному');
  ok(new Set(upg.map((u) => u.money)).size > 1, 'бюджеты различаются по уровню команды');
  const top = upg.find((u) => u.n === 'MCL');
  const bottom = upg.find((u) => u.n === 'CAD');
  ok(top.p > bottom.p, `лидер прокачан сильнее аутсайдера (${top.p} против ${bottom.p})`);
  ok(top.money > bottom.money, 'у лидера бюджет больше');

  await admin(fia, {
    type: 'debug.patchConfig',
    patch: { totalLaps: 3, lapDurationMs: 6000 },
  });
  await sleep(200);

  /* --- Гонка --- */
  await admin(fia, { type: 'phase.jump', index: 3 });
  await sleep(600);
  const fieldSize = Object.keys(fia.state.race.cars).length;
  ok(fieldSize === 22, `на старте ${fieldSize} машин`);

  await admin(fia, { type: 'race.arm' });
  await sleep(300);
  await admin(fia, { type: 'race.start' });
  await until(fia, (s) => s.race?.status === 'RUNNING', 20000, 'старт');

  // Снимаем две машины, чтобы проверить, что красный флаг их не воскресит.
  await sleep(2500);
  const victims = Object.values(fia.state.race.cars)
    .filter((c) => c.status === 'RUNNING')
    .slice(0, 2)
    .map((c) => c.driverId);
  for (const id of victims) await admin(fia, { type: 'race.forceDnf', driverId: id });
  await sleep(400);
  ok(
    victims.every((id) => fia.state.race.cars[id].status === 'DNF'),
    'две машины сняты с гонки',
  );

  await admin(fia, { type: 'race.redFlag' });
  await sleep(500);
  ok(
    victims.every((id) => fia.state.race.cars[id].status === 'DNF'),
    'красный флаг не воскресил сошедших',
  );

  await admin(fia, { type: 'race.restart' });
  await until(fia, (s) => s.race?.status === 'RUNNING', 20000, 'рестарт');
  await sleep(1200);
  ok(
    victims.every((id) => fia.state.race.cars[id].status === 'DNF'),
    'после рестарта сошедшие остались сошедшими',
  );

  /* --- Финиш: должны доехать все, а не первые --- */
  await until(fia, (s) => s.race?.status === 'FINISHED', 180000, 'финиш гонки');

  const cars = Object.values(fia.state.race.cars);
  const finishers = cars.filter((c) => c.status === 'FINISHED');
  const retired = cars.filter((c) => c.status === 'DNF');
  const wentDistance = finishers.filter((c) => c.lap >= fia.state.race.totalLaps);

  // Сверх снятых руками кто-то может сойти по технике — это штатно.
  ok(finishers.length + retired.length === fieldSize, 'ни одна машина не потерялась');
  ok(
    finishers.length >= fieldSize - victims.length - 3,
    `доехало ${finishers.length} из ${fieldSize} — гонка дождалась пелотона, а не первых`,
  );
  ok(
    wentDistance.length === finishers.length,
    `все классифицированные реально проехали дистанцию (${wentDistance.length})`,
  );

  /* --- Протокол должен быть один и тот же при пересчёте --- */
  await admin(fia, { type: 'phase.jump', index: 4 });
  await sleep(600);
  const first = fia.state.results.find((r) => r.season === 1 && r.race === 1);
  const orderA = first.entries.map((e) => e.driverId).join(',');

  await admin(fia, { type: 'results.stage' });
  await sleep(500);
  const orderB = fia.state.results
    .find((r) => r.season === 1 && r.race === 1)
    .entries.map((e) => e.driverId)
    .join(',');
  ok(orderA === orderB, 'пересчёт протокола даёт тот же порядок');

  const dnfEntries = first.entries.filter((e) => e.status === 'DNF');
  ok(
    victims.every((id) => dnfEntries.some((e) => e.driverId === id)),
    'снятые ФИА машины помечены сходом в протоколе',
  );
  const dnfPositions = dnfEntries.map((e) => e.position);
  ok(
    dnfPositions.every((p) => p > first.entries.length - dnfEntries.length),
    `сошедшие стоят в конце протокола (позиции ${dnfPositions.join(', ')})`,
  );

  /* --- Ручная перестановка --- */
  const second = first.entries[1].driverId;
  await admin(fia, { type: 'results.move', driverId: second, delta: -1 });
  await sleep(400);
  const edited = fia.state.results.find((r) => r.season === 1 && r.race === 1);
  ok(edited.entries[0].driverId === second, 'ФИА переставил пилота на первое место');
  ok(edited.entries[0].points >= edited.entries[1].points, 'очки пересчитаны под новый порядок');
  ok(edited.manuallyEdited === true, 'протокол помечен как правленый');

  await admin(fia, { type: 'results.stage' });
  await sleep(400);
  ok(
    fia.state.results.find((r) => r.season === 1 && r.race === 1).entries[0].driverId === second,
    'пересбор не затирает ручную правку',
  );

  fia.close();
  console.log(bad === 0 ? '\nГОНОЧНЫЙ УЗЕЛ В ПОРЯДКЕ' : `\nПРОБЛЕМ: ${bad}`);
  process.exit(bad ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
