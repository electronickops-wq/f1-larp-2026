/**
 * Адреса для игры по локальной сети.
 *
 * Самый надёжный способ провести игру: сервер поднят на том же ноутбуке,
 * который показывает картинку на проектор, телефоны заходят по Wi-Fi.
 * Ни облака, ни засыпающих бесплатных инстансов, ни зависимости от интернета.
 *
 *   node scripts/lan.mjs [порт]
 */
import { networkInterfaces } from 'node:os';

const PORT = Number(process.argv[2]) || 3000;

const addresses = Object.entries(networkInterfaces())
  .flatMap(([name, list]) => (list ?? []).map((entry) => ({ ...entry, name })))
  .filter((entry) => entry.family === 'IPv4' && !entry.internal);

if (addresses.length === 0) {
  console.error('Не нашёл ни одного сетевого адреса — ноутбук не в сети?');
  process.exit(1);
}

// Домашний Wi-Fi почти всегда 192.168.*, его и показываем первым.
addresses.sort((a, b) => Number(b.address.startsWith('192.168.')) - Number(a.address.startsWith('192.168.')));

console.log('');
console.log('  Телефоны игроков открывают:');
for (const entry of addresses) {
  console.log(`    http://${entry.address}:${PORT}      (${entry.name})`);
}
console.log('');
console.log(`  Проектор:  http://${addresses[0].address}:${PORT}/screen`);
console.log('');
console.log('  Все устройства должны быть в одной сети Wi-Fi.');
console.log('  Если телефоны не открывают страницу — Windows блокирует порт:');
console.log('  разрешите Node.js в брандмауэре для частной сети, либо разово выполните');
console.log('  в PowerShell от администратора:');
console.log('');
console.log(
  `    New-NetFirewallRule -DisplayName "F1 LARP" -Direction Inbound -Protocol TCP -LocalPort ${PORT} -Action Allow -Profile Private`,
);
console.log('');
console.log('  QR-код с этим адресом откроется сам во вкладке «Коды» в админке.');
console.log('');
