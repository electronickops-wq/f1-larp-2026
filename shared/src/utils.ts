import type { Lang, GameState, StandingRow, Driver, Team } from './types.js';
import { POINTS_BY_POSITION, FASTEST_LAP_POINT } from './config.js';

/* ------------------------------------------------------------------ */
/*  Форматирование                                                     */
/* ------------------------------------------------------------------ */

/** €12.5M / €740K — коротко, чтобы влезало в мобильные карточки. */
export function formatMoney(value: number): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(Math.round(value));
  if (abs >= 1_000_000_000) return `${sign}€${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}€${m >= 100 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (abs >= 1_000) return `${sign}€${Math.round(abs / 1_000)}K`;
  return `${sign}€${abs}`;
}

/** 1:23.456 — как в протоколе. */
export function formatLapTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '--:--.---';
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** +1.234 — отрыв. */
export function formatGap(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  if (ms >= 60_000) return `+${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;
  return `+${(ms / 1000).toFixed(3)}`;
}

/** 09:41 — обратный отсчёт таймера фазы. */
export function formatCountdown(ms: number): string {
  const clamped = Math.max(0, ms);
  const minutes = Math.floor(clamped / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1000);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function driverFullName(d: Driver): string {
  return `${d.firstName} ${d.lastName}`;
}

export function ordinal(n: number, lang: Lang): string {
  if (lang === 'ru') return `${n}-й`;
  const rem10 = n % 10;
  const rem100 = n % 100;
  if (rem10 === 1 && rem100 !== 11) return `${n}st`;
  if (rem10 === 2 && rem100 !== 12) return `${n}nd`;
  if (rem10 === 3 && rem100 !== 13) return `${n}rd`;
  return `${n}th`;
}

/* ------------------------------------------------------------------ */
/*  Математика                                                         */
/* ------------------------------------------------------------------ */

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Нормальное распределение через Бокса–Мюллера — для «формы» ботов. */
export function gaussian(mean = 0, stdDev = 1): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + stdDev * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

export function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

let idCounter = 0;
export function makeId(prefix = 'id'): string {
  idCounter = (idCounter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

/* ------------------------------------------------------------------ */
/*  Зачёты                                                             */
/* ------------------------------------------------------------------ */

export function pointsForPosition(position: number): number {
  return POINTS_BY_POSITION[position - 1] ?? 0;
}

/**
 * Личный зачёт за сезон. Учитываются только утверждённые ФИА результаты.
 * Обнулённые ставками очки вычитаются на этапе применения санкции — здесь
 * читаются готовые записи результатов.
 */
export function driverStandings(state: GameState, season: number): StandingRow[] {
  const rows = new Map<string, StandingRow>();

  for (const d of state.drivers) {
    rows.set(d.id, { id: d.id, points: 0, wins: 0, podiums: 0, positionsByRace: [] });
  }

  const results = state.results
    .filter((r) => r.season === season && r.approved)
    .sort((a, b) => a.race - b.race);

  for (const result of results) {
    for (const entry of result.entries) {
      const row = rows.get(entry.driverId);
      if (!row) continue;
      row.points += entry.points;
      if (entry.status === 'FINISHED') {
        if (entry.position === 1) row.wins += 1;
        if (entry.position <= 3) row.podiums += 1;
      }
      row.positionsByRace[result.race - 1] = entry.position;
    }
  }

  return sortStandings([...rows.values()]);
}

/** Кубок конструкторов — сумма очков обоих пилотов команды. */
export function constructorStandings(state: GameState, season: number): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const team of state.teams) {
    rows.set(team.id, { id: team.id, points: 0, wins: 0, podiums: 0, positionsByRace: [] });
  }

  const results = state.results
    .filter((r) => r.season === season && r.approved)
    .sort((a, b) => a.race - b.race);

  for (const result of results) {
    for (const entry of result.entries) {
      if (!entry.teamId) continue;
      const row = rows.get(entry.teamId);
      if (!row) continue;
      row.points += entry.points;
      if (entry.status === 'FINISHED') {
        if (entry.position === 1) row.wins += 1;
        if (entry.position <= 3) row.podiums += 1;
      }
    }
  }

  return sortStandings([...rows.values()]);
}

/** Больше очков → больше побед → больше подиумов → лучшая одиночная позиция. */
function sortStandings(rows: StandingRow[]): StandingRow[] {
  return rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.podiums !== a.podiums) return b.podiums - a.podiums;
    const bestA = Math.min(...(a.positionsByRace.filter(Boolean) as number[]), 99);
    const bestB = Math.min(...(b.positionsByRace.filter(Boolean) as number[]), 99);
    return bestA - bestB;
  });
}

/** Сумма очков за сезон по обоим сезонам — для финального экрана. */
export function totalPoints(state: GameState, driverId: string): number {
  let sum = 0;
  for (const r of state.results) {
    if (!r.approved) continue;
    for (const e of r.entries) if (e.driverId === driverId) sum += e.points;
  }
  return sum;
}

export { POINTS_BY_POSITION, FASTEST_LAP_POINT };

/* ------------------------------------------------------------------ */
/*  Поиск                                                              */
/* ------------------------------------------------------------------ */

export function findDriver(state: GameState, id: string | null | undefined): Driver | undefined {
  if (!id) return undefined;
  return state.drivers.find((d) => d.id === id);
}

export function findTeam(state: GameState, id: string | null | undefined): Team | undefined {
  if (!id) return undefined;
  return state.teams.find((t) => t.id === id);
}

export function teamDrivers(state: GameState, teamId: string): Driver[] {
  return state.drivers.filter((d) => d.teamId === teamId && !d.careerEnded);
}
