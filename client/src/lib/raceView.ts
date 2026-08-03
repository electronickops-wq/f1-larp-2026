import { useMemo } from 'react';
import type { Compound, CarStatus } from '@f1/shared';
import { useApp } from './store.js';

export interface ViewCar {
  driverId: string;
  teamId: string | null;
  lap: number;
  progress: number;
  position: number;
  status: CarStatus;
  compound: Compound;
  battery: number;
  gapAheadMs: number;
  gapLeaderMs: number;
  tyreAge: number;
  /** Прогресс по пит-лейну 0..1. */
  pitProgress: number;
}

const STATUS: CarStatus[] = ['GRID', 'RUNNING', 'PIT_LANE', 'DNF', 'FINISHED'];
const COMPOUND: Compound[] = ['SOFT', 'HARD', 'WET'];

/** Распаковывает компактный тик в объекты и сортирует по позиции. */
export function useRaceCars(): ViewCar[] {
  const init = useApp((s) => s.raceInit);
  const tick = useApp((s) => s.tick);

  return useMemo(() => {
    if (!init || !tick) return [];
    const cars: ViewCar[] = [];
    for (const row of tick.cars) {
      const [idx, lap, progress, position, status, compound, battery, gapAhead, gapLeader, tyreAge, pitProgress] =
        row;
      const driverId = init.driverIds[idx];
      if (!driverId) continue;
      cars.push({
        driverId,
        teamId: init.teamIds[idx] ?? null,
        lap,
        progress,
        position,
        status: STATUS[status] ?? 'RUNNING',
        compound: COMPOUND[compound] ?? 'HARD',
        battery,
        gapAheadMs: gapAhead,
        gapLeaderMs: gapLeader,
        tyreAge,
        pitProgress,
      });
    }
    return cars.sort((a, b) => a.position - b.position);
  }, [init, tick]);
}

export interface RaceMeta {
  leaderLap: number;
  weather: 'DRY' | 'RAIN';
  safetyCar: 'NONE' | 'VSC' | 'SC';
  status: string;
  fastestLap: { driverId: string; timeMs: number } | null;
  events: { id: string; textKey: string; driverId?: string; otherDriverId?: string }[];
}

/**
 * Живые метаданные гонки берутся из телеметрии, а не из общего состояния:
 * во время заезда полный стейт клиентам не рассылается и успел бы устареть.
 */
export function useRaceMeta(): RaceMeta {
  const init = useApp((s) => s.raceInit);
  const tick = useApp((s) => s.tick);
  const race = useApp((s) => s.state?.race);

  return useMemo(() => {
    if (!tick || !init) {
      return {
        leaderLap: race?.leaderLap ?? 0,
        weather: race?.weather ?? 'DRY',
        safetyCar: race?.safetyCar ?? 'NONE',
        status: race?.status ?? 'SETUP',
        fastestLap: race?.fastestLap ?? null,
        events: (race?.events ?? []).slice(0, 6).map((e) => ({
          id: e.id,
          textKey: e.textKey,
          driverId: e.driverId,
          otherDriverId: e.otherDriverId,
        })),
      };
    }
    return {
      leaderLap: tick.leaderLap,
      weather: tick.weather === 1 ? 'RAIN' : 'DRY',
      safetyCar: tick.safetyCar === 2 ? 'SC' : tick.safetyCar === 1 ? 'VSC' : 'NONE',
      status: tick.status,
      fastestLap:
        tick.fastestLap && init.driverIds[tick.fastestLap[0]]
          ? { driverId: init.driverIds[tick.fastestLap[0]]!, timeMs: tick.fastestLap[1] }
          : null,
      events: tick.events.map((e) => ({
        id: e.id,
        textKey: e.textKey,
        driverId: e.d != null ? init.driverIds[e.d] : undefined,
        otherDriverId: e.o != null ? init.driverIds[e.o] : undefined,
      })),
    };
  }, [tick, init, race]);
}

export const COMPOUND_COLOR: Record<Compound, string> = {
  SOFT: '#ff2d55',
  HARD: '#e9ecf5',
  WET: '#2f9bff',
};

export const COMPOUND_LETTER: Record<Compound, string> = {
  SOFT: 'S',
  HARD: 'H',
  WET: 'W',
};
