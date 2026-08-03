import type { GameState } from '@f1/shared';
import { createInitialState } from './init.js';
import { readAutosave, scheduleAutosave } from './persist.js';

type Listener = (state: GameState) => void;

/**
 * Единственный источник правды. Всё, что меняет игру, проходит через mutate().
 *
 * mutate() по умолчанию рассылает состояние всем клиентам. Гоночный цикл дёргает
 * состояние 20 раз в секунду — там используется silent, а телеметрия уходит
 * отдельным компактным каналом race:tick.
 */
class Store {
  private state: GameState = createInitialState();
  private listeners = new Set<Listener>();

  get(): GameState {
    return this.state;
  }

  /** Восстановление после перезапуска процесса. */
  async restore(): Promise<boolean> {
    const saved = await readAutosave();
    if (!saved) return false;

    const fresh = createInitialState();
    // Схема состояния менялась несовместимо — старое автосохранение не подхватываем,
    // иначе игра поднимется с половиной отсутствующих полей.
    if ((saved.version ?? 0) !== fresh.version) {
      console.warn(
        `[state] автосохранение версии ${saved.version ?? 0} несовместимо с ${fresh.version}, начинаю заново`,
      );
      return false;
    }

    // Конфиг мог пополниться новыми полями между версиями кода.
    this.state = { ...fresh, ...saved, config: { ...fresh.config, ...saved.config } };
    return true;
  }

  reset(): void {
    this.state = createInitialState();
    this.emit();
  }

  replace(next: GameState): void {
    this.state = next;
    this.emit();
  }

  mutate(fn: (state: GameState) => void, opts: { silent?: boolean } = {}): void {
    fn(this.state);
    this.state.updatedAt = Date.now();
    scheduleAutosave(this.state);
    if (!opts.silent) this.emit();
  }

  /** Принудительная рассылка — например, после серии silent-мутаций. */
  emit(): void {
    for (const listener of this.listeners) listener(this.state);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const store = new Store();
