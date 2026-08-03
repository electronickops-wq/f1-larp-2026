/**
 * Коды персонажей.
 *
 * Место существует для каждого директора и каждого пилота, и у каждого места
 * есть постоянный код. Пока код никто не ввёл, местом управляет ИИ.
 * Поэтому коды печатаются один раз и не зависят от того, сколько людей придёт.
 *
 * Цифры выводятся детерминированно из идентификатора: перегенерация состояния
 * не обесценивает уже распечатанные карточки.
 */

export const FIA_CODE = 'FIA-2026';

/** FNV-1a → четыре цифры. */
function hash4(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 1000 + (h % 9000);
}

/**
 * Выдаёт уникальный код вида `FER-8823`.
 * При маловероятном совпадении цифр подмешивает соль, пока код не станет уникальным.
 */
export function makeCode(prefix: string, seed: string, taken: Set<string>): string {
  const cleanPrefix = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'XXX';
  for (let salt = 0; salt < 50; salt++) {
    const code = `${cleanPrefix}-${hash4(salt ? `${seed}#${salt}` : seed)}`;
    if (!taken.has(code)) {
      taken.add(code);
      return code;
    }
  }
  // Практически недостижимо, но пустой код ломал бы вход.
  const fallback = `${cleanPrefix}-${1000 + taken.size}`;
  taken.add(fallback);
  return fallback;
}
