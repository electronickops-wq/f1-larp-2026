import { motion } from 'framer-motion';
import { formatGap, formatLapTime } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { useRaceCars, COMPOUND_COLOR, COMPOUND_LETTER } from '../../lib/raceView.js';
import { TrackMap } from '../../components/TrackMap.js';
import { QteOverlay } from '../../components/QteOverlay.js';
import { Section, Empty } from '../../components/ui.js';
import { StartLights } from './StartLights.js';

export function RaceDriver() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const cars = useRaceCars();

  const race = state?.race;
  const driver = state?.drivers.find((d) => d.id === me?.driverId);
  const team = state?.teams.find((x) => x.id === driver?.teamId);
  const myCar = cars.find((c) => c.driverId === driver?.id);
  const serverCar = driver ? race?.cars[driver.id] : undefined;

  if (!state || !race || !driver) {
    return (
      <div className="px-4 py-4">
        <Section title={t('phase.race')}>
          <Empty text={t('common.waiting')} />
        </Section>
      </div>
    );
  }

  if (race.status === 'SETUP') {
    return (
      <div className="px-4 py-4">
        <Section title={t('phase.race')} accent={team?.color}>
          <Empty text={t('race.waitingOthers')} />
        </Section>
      </div>
    );
  }

  if (race.status === 'GRID' || race.status === 'LIGHTS' || race.status === 'RED_FLAG') {
    return <StartLights />;
  }

  const position = myCar?.position ?? serverCar?.position ?? 0;
  const retired = serverCar?.status === 'DNF';

  return (
    <div className="space-y-3 px-3 pb-40 pt-3">
      <RaceConditions />
      <div className="card overflow-hidden">
        <div className="h-1.5" style={{ background: team?.color }} />
        <div className="grid grid-cols-3 divide-x divide-line">
          <Stat label={t('race.position')} value={retired ? '—' : `P${position}`} />
          <Stat
            label={t('common.lap')}
            value={`${Math.min(race.totalLaps, (myCar?.lap ?? 0) + 1)}/${race.totalLaps}`}
          />
          <Stat
            label={t('race.tyre')}
            value={
              <span style={{ color: COMPOUND_COLOR[myCar?.compound ?? 'HARD'] }}>
                {COMPOUND_LETTER[myCar?.compound ?? 'HARD']}
                <span className="ml-1 text-xs text-muted">{myCar?.tyreAge ?? 0}</span>
              </span>
            }
          />
        </div>
      </div>

      {retired ? (
        <div className="card border-bad/50 p-5 text-center">
          <div className="display text-2xl text-bad">{t('race.retired')}</div>
          <p className="mt-1 text-sm text-muted">{t(serverCar?.dnfReasonKey ?? 'race.dnf.mechanical')}</p>
        </div>
      ) : (
        <>
          <BatteryBar value={myCar?.battery ?? 0} />

          <div className="card overflow-hidden">
            <div className="aspect-[5/3] w-full">
              <TrackMap trackId={race.trackId} highlightDriverId={driver.id} compact />
            </div>
          </div>

          <div className="card-2 flex items-center justify-between px-3 py-2 text-sm">
            <span className="text-muted">{t('common.gap')}</span>
            <span className="num font-bold">
              {myCar?.gapAheadMs ? formatGap(myCar.gapAheadMs) : '—'}
            </span>
          </div>

          {serverCar?.bestLapMs ? (
            <div className="card-2 flex items-center justify-between px-3 py-2 text-sm">
              <span className="text-muted">{t('quali.best')}</span>
              <span className="num font-bold">{formatLapTime(serverCar.bestLapMs)}</span>
            </div>
          ) : null}
        </>
      )}

      <MiniTower />
      <QteOverlay />
    </div>
  );
}

/**
 * Полоса условий на трассе.
 *
 * Пилот смотрит в телефон урывками, поэтому дождь и жёлтые флаги должны быть
 * видны постоянно, а не только всплывающим уведомлением, которое легко пропустить.
 */
function RaceConditions() {
  const t = useT();
  const tick = useApp((s) => s.tick);
  if (!tick) return null;

  const raining = tick.weather === 1;
  const sc = tick.safetyCar;
  if (!raining && sc === 0) return null;

  return (
    <div className="flex gap-2">
      {sc > 0 && (
        <motion.div
          animate={{ opacity: [1, 0.55, 1] }}
          transition={{ duration: 1.4, repeat: Infinity }}
          className="flex-1 rounded-lg px-3 py-2 text-center text-sm font-extrabold uppercase tracking-widest text-black"
          style={{ background: '#ffd21e' }}
        >
          {sc === 2 ? t('race.notify.sc') : t('race.notify.vsc')}
        </motion.div>
      )}
      {raining && (
        <div
          className="flex-1 rounded-lg px-3 py-2 text-center text-sm font-extrabold uppercase tracking-widest text-white"
          style={{ background: '#2f9bff' }}
        >
          {t('race.notify.rainStart')}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="px-3 py-2.5 text-center">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-muted">{label}</div>
      <div className="num mt-0.5 text-2xl font-black">{value}</div>
    </div>
  );
}

function BatteryBar({ value }: { value: number }) {
  const t = useT();
  return (
    <div className="card-2 px-3 py-2.5">
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted">
          {t('race.battery')}
        </span>
        <span className="num text-sm font-bold">{Math.round(value)}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-bg">
        <div
          className="h-full rounded-full transition-[width] duration-200"
          style={{
            width: `${Math.max(0, Math.min(100, value))}%`,
            background: value > 30 ? 'var(--color-accent)' : 'var(--color-warn)',
          }}
        />
      </div>
    </div>
  );
}

/** Компактная башня: три позиции вокруг тебя — большего на телефоне не нужно. */
function MiniTower() {
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me);
  const cars = useRaceCars();
  const myIndex = cars.findIndex((c) => c.driverId === me?.driverId);
  if (myIndex < 0) return null;

  const slice = cars.slice(Math.max(0, myIndex - 2), myIndex + 3);

  return (
    <div className="card overflow-hidden">
      {slice.map((car) => {
        const driver = state.drivers.find((d) => d.id === car.driverId);
        const team = state.teams.find((x) => x.id === car.teamId);
        const mine = car.driverId === me?.driverId;
        return (
          <motion.div
            key={car.driverId}
            layout
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className={`flex items-center gap-2.5 border-b border-line/50 px-3 py-2 last:border-0 ${
              mine ? 'bg-surface2' : ''
            }`}
          >
            <span className="num w-6 text-right text-sm font-bold text-muted">{car.position}</span>
            <span className="h-4 w-1 rounded" style={{ background: team?.color }} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{driver?.lastName}</span>
            <span
              className="num text-[10px] font-bold"
              style={{ color: COMPOUND_COLOR[car.compound] }}
            >
              {COMPOUND_LETTER[car.compound]}
            </span>
            <span className="num w-16 text-right text-xs text-muted">
              {car.gapAheadMs ? formatGap(car.gapAheadMs) : ''}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
}
