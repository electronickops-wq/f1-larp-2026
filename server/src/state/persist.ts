import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameState } from '@f1/shared';

const here = dirname(fileURLToPath(import.meta.url));
/**
 * server/src/state → корень репозитория.
 * DATA_DIR переопределяется переменной окружения — на облаке это точка монтирования диска.
 */
export const DATA_DIR = process.env.DATA_DIR
  ? resolve(process.env.DATA_DIR)
  : resolve(here, '..', '..', '..', 'data');
export const SNAPSHOT_DIR = join(DATA_DIR, 'snapshots');
export const AUTOSAVE_FILE = join(DATA_DIR, 'autosave.json');

async function ensureDirs(): Promise<void> {
  await mkdir(SNAPSHOT_DIR, { recursive: true });
}

/**
 * Автосохранение после каждой мутации, с дебаунсом.
 * Игра идёт один вечер — потеря состояния из-за перезапуска процесса недопустима.
 */
let pending: NodeJS.Timeout | null = null;
let latest: GameState | null = null;

export function scheduleAutosave(state: GameState, delayMs = 400): void {
  latest = state;
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    const snapshot = latest;
    latest = null;
    if (snapshot) void writeAutosave(snapshot);
  }, delayMs);
}

export async function writeAutosave(state: GameState): Promise<void> {
  try {
    await ensureDirs();
    await writeFile(AUTOSAVE_FILE, JSON.stringify(state), 'utf8');
  } catch (err) {
    console.error('[persist] autosave failed:', err);
  }
}

export async function readAutosave(): Promise<GameState | null> {
  try {
    const raw = await readFile(AUTOSAVE_FILE, 'utf8');
    return JSON.parse(raw) as GameState;
  } catch {
    return null;
  }
}

export async function saveSnapshot(state: GameState, label?: string): Promise<string> {
  await ensureDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeLabel = (label ?? 'manual').replace(/[^a-zA-Z0-9а-яА-Я_-]/g, '_').slice(0, 40);
  const file = `${stamp}__${safeLabel}.json`;
  await writeFile(join(SNAPSHOT_DIR, file), JSON.stringify(state, null, 2), 'utf8');
  return file;
}

export async function loadSnapshot(file: string): Promise<GameState | null> {
  // Только имя файла — никаких путей наружу.
  const safe = file.replace(/[\\/]/g, '');
  try {
    const raw = await readFile(join(SNAPSHOT_DIR, safe), 'utf8');
    return JSON.parse(raw) as GameState;
  } catch {
    return null;
  }
}

export async function listSnapshots(): Promise<{ file: string; size: number; mtime: number }[]> {
  await ensureDirs();
  try {
    const files = await readdir(SNAPSHOT_DIR);
    const out = await Promise.all(
      files
        .filter((f) => f.endsWith('.json'))
        .map(async (f) => {
          const s = await stat(join(SNAPSHOT_DIR, f));
          return { file: f, size: s.size, mtime: s.mtimeMs };
        }),
    );
    return out.sort((a, b) => b.mtime - a.mtime);
  } catch {
    return [];
  }
}
