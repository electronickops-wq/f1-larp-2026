import { useState } from 'react';
import { motion } from 'framer-motion';
import { driverFullName, formatGap, type Compound } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { api } from '../../lib/socket.js';
import { useRaceCars, useRaceMeta, COMPOUND_COLOR, COMPOUND_LETTER } from '../../lib/raceView.js';
import { TrackMap } from '../../components/TrackMap.js';
import { PitOverlay } from '../../components/PitOverlay.js';
import { Section, Empty } from '../../components/ui.js';

const REQUIRED_STOPS: Record<Compound, number> = { SOFT: 2, HARD: 1, WET: 1 };

export function RaceDirector() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const race = state?.race;
  const team = state?.teams.find((x) => x.id === me?.teamId);

  if (!state || !race || !team) {
    return (
      <div className="px-4 py-4">
        <Section title={t('phase.race')}>
          <Empty text={t('common.waiting')} />
        </Section>
      </div>
    );
  }

  return (
    <>
      {race.status === 'SETUP' ? <RaceSetup /> : <RaceLive />}
      <PitOverlay />
    </>
  );
}

/* ------------------------------------------------------------------ */

function RaceSetup() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const pushToast = useApp((s) => s.pushToast);
  const race = state.race!;
  const team = state.teams.find((x) => x.id === me.teamId)!;
  const drivers = state.drivers.filter((d) => d.teamId === team.id);
  const strategy = race.strategies[team.id];

  return (
    <div className="space-y-4 px-4 py-4">
      <Section title={t('race.setup')} accent={team.color}>
        <div className="space-y-5">
          {drivers.map((driver) => (
            <DriverStrategy key={driver.id} driverId={driver.id} />
          ))}
        </div>

        <button
          className="btn btn-primary mt-5 w-full py-3.5"
          disabled={strategy?.ready}
          onClick={async () => {
            const ack = await api.action({ type: 'strategy.ready' });
            pushToast({
              messageKey: ack.ok ? 'race.readyDone' : (ack.errorKey ?? 'common.error'),
              tone: ack.ok ? 'success' : 'error',
            });
          }}
        >
          {strategy?.ready ? t('race.readyDone') : t('race.ready')}
        </button>
      </Section>

      <Section title={t('race.waitingOthers')}>
        <div className="space-y-1.5">
          {state.teams
            .filter((x) => x.isPlayerTeam)
            .map((x) => (
              <div key={x.id} className="flex items-center gap-3 rounded-lg bg-surface2 px-3 py-2">
                <span
                  className={`size-2 rounded-full ${
                    race.strategies[x.id]?.ready ? 'bg-good' : 'bg-line'
                  }`}
                />
                <span className="text-sm">{x.name}</span>
              </div>
            ))}
        </div>
      </Section>
    </div>
  );
}

function DriverStrategy({ driverId }: { driverId: string }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const race = state.race!;
  const driver = state.drivers.find((d) => d.id === driverId)!;
  const team = state.teams.find((x) => x.id === me.teamId)!;
  const stored = race.strategies[team.id];

  const [compound, setCompound] = useState<Compound>(stored?.compound[driverId] ?? 'HARD');
  const [stops, setStops] = useState<number[]>(
    stored?.stops[driverId] ?? defaultStops('HARD', race.totalLaps),
  );

  const needed = REQUIRED_STOPS[compound];

  /** Внутри держим круги в порядке выбора, на сервер отправляем по возрастанию. */
  const commit = (nextCompound: Compound, nextStops: number[]) => {
    setCompound(nextCompound);
    setStops(nextStops);
    void api.action({
      type: 'strategy.set',
      driverId,
      compound: nextCompound,
      stops: [...nextStops].sort((a, b) => a - b),
    });
  };

  const toggleLap = (lap: number) => {
    if (stops.includes(lap)) {
      commit(compound, stops.filter((l) => l !== lap));
      return;
    }
    /*
     * Лишним считается самый давний выбор, а не самый ранний круг.
     * Раньше список сортировался и обрезался с конца, поэтому клик по раннему
     * кругу мгновенно отменялся сам собой — со стороны выглядело так,
     * будто ранние круги вообще не нажимаются.
     */
    const next = [...stops, lap];
    while (next.length > needed) next.shift();
    commit(compound, next);
  };

  return (
    <div className="card-2 p-3">
      <div className="mb-3 flex items-baseline gap-2">
        <span className="num text-lg font-black" style={{ color: team.color }}>
          {driver.number}
        </span>
        <span className="text-sm font-bold">{driverFullName(driver)}</span>
        {!driver.isPlayer && (
          <span className="rounded bg-bg px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted">
            AI
          </span>
        )}
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2">
        {(['SOFT', 'HARD'] as Compound[]).map((option) => (
          <button
            key={option}
            onClick={() => commit(option, defaultStops(option, race.totalLaps))}
            className="rounded-xl border-2 px-3 py-2.5 text-left transition-colors"
            style={{
              borderColor: compound === option ? COMPOUND_COLOR[option] : 'var(--color-line)',
              background:
                compound === option
                  ? `color-mix(in srgb, ${COMPOUND_COLOR[option]} 16%, transparent)`
                  : 'transparent',
            }}
          >
            <div className="text-sm font-bold" style={{ color: COMPOUND_COLOR[option] }}>
              {t(`race.compound.${option}`)}
            </div>
            <div className="text-[10px] leading-tight text-muted">
              {t(`race.compound.${option}.hint`)}
            </div>
          </button>
        ))}
      </div>

      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-muted">
          {t('race.stops')}
        </span>
        <span className="text-[11px] text-muted">{t('race.stopsHint', { n: needed })}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: race.totalLaps - 1 }, (_, i) => i + 1).map((lap) => (
          <button
            key={lap}
            onClick={() => toggleLap(lap)}
            className="num size-9 rounded-lg border text-sm font-bold transition-colors"
            style={{
              borderColor: stops.includes(lap) ? team.color : 'var(--color-line)',
              background: stops.includes(lap)
                ? `color-mix(in srgb, ${team.color} 30%, transparent)`
                : 'transparent',
            }}
          >
            {lap}
          </button>
        ))}
      </div>
    </div>
  );
}

function defaultStops(compound: Compound, totalLaps: number): number[] {
  if (REQUIRED_STOPS[compound] === 1) return [Math.round(totalLaps / 2)];
  return [Math.round(totalLaps / 3), Math.round((totalLaps * 2) / 3)];
}

/* ------------------------------------------------------------------ */

function RaceLive() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const cars = useRaceCars();
  const meta = useRaceMeta();
  const race = state.race!;
  const team = state.teams.find((x) => x.id === me.teamId)!;
  const myDrivers = state.drivers.filter((d) => d.teamId === team.id).map((d) => d.id);

  return (
    <div className="space-y-3 px-3 pb-8 pt-3">
      <div className="card overflow-hidden">
        <div className="aspect-[5/3] w-full">
          <TrackMap trackId={race.trackId} />
        </div>
        <div className="flex items-center justify-between border-t border-line px-3 py-2 text-sm">
          <span className="text-muted">
            {t('race.lapOf', {
              lap: Math.min(race.totalLaps, meta.leaderLap + 1),
              total: race.totalLaps,
            })}
          </span>
          <div className="flex gap-2">
            {meta.weather === 'RAIN' && (
              <span className="rounded bg-accent/20 px-2 py-0.5 text-xs font-bold text-accent">
                RAIN
              </span>
            )}
            {meta.safetyCar !== 'NONE' && (
              <span className="rounded bg-warn/20 px-2 py-0.5 text-xs font-bold text-warn">
                {meta.safetyCar}
              </span>
            )}
          </div>
        </div>
      </div>

      <UnscheduledPit myDrivers={myDrivers} />

      <TimingTower highlight={myDrivers} />
    </div>
  );
}

/**
 * Внеплановый заезд в боксы.
 *
 * Кнопка живёт только тогда, когда для заезда есть законный повод: пошёл дождь
 * или вывесили нейтрализацию. В сухую гонку под зелёными флагами вызывать пилота
 * нельзя — иначе выбор кругов остановки на этапе стратегии не имел бы смысла.
 * Состав шин не выбирается: дождь диктует дождевые, нейтрализация — мягкие.
 */
function UnscheduledPit({ myDrivers }: { myDrivers: string[] }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const cars = useRaceCars();
  const tick = useApp((s) => s.tick);
  const race = state.race!;

  const raining = tick?.weather === 1;
  const neutralised = (tick?.safetyCar ?? 0) > 0;
  const allowed = race.status === 'RUNNING' && (raining || neutralised);

  return (
    <Section
      title={t('race.pitNow')}
      subtitle={
        allowed
          ? raining
            ? t('race.pitReasonRain')
            : t('race.pitReasonSc')
          : t('race.pitLocked')
      }
    >
      <div className="space-y-2">
        {myDrivers.map((driverId) => {
          const driver = state.drivers.find((d) => d.id === driverId)!;
          const car = cars.find((c) => c.driverId === driverId);
          const serverCar = race.cars[driverId];
          const done = serverCar?.mandatoryStopsWaived;
          // Под дождём на дождевой резине ехать в боксы уже незачем.
          const pointless = raining && car?.compound === 'WET';

          return (
            <div key={driverId} className="card-2 px-3 py-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold">{driver.lastName}</span>
                <span
                  className="num text-xs font-bold"
                  style={{ color: COMPOUND_COLOR[car?.compound ?? 'HARD'] }}
                >
                  {COMPOUND_LETTER[car?.compound ?? 'HARD']} · {car?.tyreAge ?? 0}
                </span>
              </div>
              <button
                className="btn btn-accent w-full py-2 text-xs"
                disabled={!allowed || car?.status !== 'RUNNING' || pointless}
                onClick={() => void api.action({ type: 'pit.now', driverId })}
              >
                {raining ? t('race.compound.WET') : t('race.compound.SOFT')}
              </button>
              {done && <p className="mt-1.5 text-[10px] text-good">{t('race.stopsDone')}</p>}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function TimingTower({ highlight }: { highlight: string[] }) {
  const state = useApp((s) => s.state)!;
  const cars = useRaceCars();

  return (
    <div className="card overflow-hidden">
      {cars.map((car) => {
        const driver = state.drivers.find((d) => d.id === car.driverId);
        const team = state.teams.find((x) => x.id === car.teamId);
        const mine = highlight.includes(car.driverId);
        return (
          <motion.div
            key={car.driverId}
            layout
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className={`flex items-center gap-2.5 border-b border-line/40 px-3 py-1.5 last:border-0 ${
              mine ? 'bg-surface2' : ''
            } ${car.status === 'DNF' ? 'opacity-40' : ''}`}
          >
            <span className="num w-5 text-right text-xs font-bold text-muted">{car.position}</span>
            <span className="h-4 w-1 rounded" style={{ background: team?.color }} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
              {driver?.lastName}
            </span>
            <span
              className="num text-[10px] font-bold"
              style={{ color: COMPOUND_COLOR[car.compound] }}
            >
              {COMPOUND_LETTER[car.compound]}
            </span>
            <span className="num w-16 text-right text-[11px] text-muted">
              {car.status === 'PIT_LANE' ? 'PIT' : car.gapLeaderMs ? formatGap(car.gapLeaderMs) : '—'}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
}
