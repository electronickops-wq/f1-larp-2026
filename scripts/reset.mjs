/**
 * Сброс игры в исходное состояние (в том числе после тестового прогона).
 *
 * Команда `game.reset` из админки занятые места намеренно сохраняет — чтобы гостям
 * не пришлось заново вводить коды. Этот скрипт сбрасывает всё полностью,
 * включая занятость мест: им снова управляет ИИ.
 *
 *   node scripts/reset.mjs [http://localhost:3000] [--keep-seats]
 */
import { io } from 'socket.io-client';

const args = process.argv.slice(2);
const URL = args.find((a) => a.startsWith('http')) ?? 'http://localhost:3000';
const KEEP_SEATS = args.includes('--keep-seats');

const socket = io(URL, { transports: ['websocket'] });
const emit = (event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, (ack) => resolve(ack ?? { ok: false })));

let state = null;
socket.on('state', (s) => (state = s));

socket.on('connect', async () => {
  const auth = await emit('auth', { code: 'FIA-2026' });
  if (!auth.ok) {
    console.error('не удалось войти как ФИА:', auth.errorKey);
    process.exit(1);
  }

  const reset = await emit('admin', { type: 'game.reset' });
  if (!reset.ok) {
    console.error(`ошибка: ${reset.errorKey}`);
    process.exit(1);
  }

  let released = 0;
  if (!KEEP_SEATS) {
    for (const seat of (state?.players ?? []).filter((p) => p.claimed && p.role !== 'admin')) {
      const ack = await emit('admin', { type: 'seat.release', playerId: seat.id });
      if (ack.ok) released += 1;
    }
  }

  console.log(
    KEEP_SEATS
      ? 'состояние сброшено, занятые места сохранены'
      : `состояние сброшено, освобождено мест: ${released}`,
  );
  socket.close();
  process.exit(0);
});

socket.on('connect_error', (err) => {
  console.error('сервер недоступен:', err.message);
  process.exit(1);
});
