/**
 * Сброс игры в исходное состояние (в том числе после тестового прогона).
 *
 *   node scripts/reset.mjs [http://localhost:3000]
 */
import { io } from 'socket.io-client';

const URL = process.argv[2] ?? 'http://localhost:3000';
const socket = io(URL, { transports: ['websocket'] });

socket.on('connect', () => {
  socket.emit('auth', { code: 'FIA-2026' }, (ack) => {
    if (!ack?.ok) {
      console.error('не удалось войти как ФИА:', ack?.errorKey);
      process.exit(1);
    }
    socket.emit('admin', { type: 'game.reset' }, (reset) => {
      console.log(reset?.ok ? 'состояние сброшено' : `ошибка: ${reset?.errorKey}`);
      socket.close();
      process.exit(reset?.ok ? 0 : 1);
    });
  });
});

socket.on('connect_error', (err) => {
  console.error('сервер недоступен:', err.message);
  process.exit(1);
});
