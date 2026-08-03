import { AnimatePresence, motion } from 'framer-motion';
import { formatGap, formatLapTime, getTrack } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { useRaceCars, useRaceMeta, COMPOUND_COLOR, COMPOUND_LETTER } from '../../lib/raceView.js';
import { TrackMap } from '../../components/TrackMap.js';

/** Трансляция гонки на проектор: башня слева, трасса в центре, плашки событий. */
export function ScreenRace() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const race = state.race;
  const cars = useRaceCars();
  const meta = useRaceMeta();
  if (!race) return null;

  const track = getTrack(race.trackId);
  const lap = Math.min(race.totalLaps, meta.leaderLap + 1);

  return (
    <div className="flex min-h-0 flex-1 gap-6">
      {/* --- Тайминговая башня --- */}
      <div className="flex w-[430px] shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-surface/70">
        {/* Шапка башни: красная полоса и счётчик кругов — как в настоящей графике */}
        <div
          className="flex items-center justify-between px-4 py-2"
          style={{ background: 'linear-gradient(90deg, #e10600, rgba(225,6,0,0.15))' }}
        >
          <span className="display text-sm tracking-[0.2em] text-white">{t('phase.race')}</span>
          <span className="num text-xl font-black text-white">
            {lap}
            <span className="text-sm opacity-70">/{race.totalLaps}</span>
          </span>
        </div>
        <div className="flex items-center justify-between border-b border-line px-4 py-1">
          <span className="text-[11px] uppercase tracking-widest text-muted">{track.name}</span>
          <ProgressPips lap={lap} total={race.totalLaps} />
        </div>
        {/*
          Строки делят высоту поровну, поэтому весь пелотон помещается целиком.
          Раньше они были фиксированной высоты и хвост таблицы просто обрезался —
          на проекторе было видно пятнадцать пилотов из двадцати двух.
        */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {cars.map((car) => {
            const driver = state.drivers.find((d) => d.id === car.driverId);
            const team = state.teams.find((x) => x.id === car.teamId);
            if (!driver) return null;

            const retired = car.status === 'DNF';
            const inPit = car.status === 'PIT_LANE';
            // Отыгранные позиции считаем от стартовой решётки — фирменный элемент трансляции.
            const grid = race.cars[car.driverId]?.gridPosition ?? car.position;
            const delta = grid - car.position;
            const isFastest = meta.fastestLap?.driverId === car.driverId;
            // Меньше секунды до впереди идущего — это уже борьба, подсвечиваем.
            const battling =
              !retired && car.position > 1 && car.gapAheadMs > 0 && car.gapAheadMs < 1000;

            return (
              <motion.div
                key={car.driverId}
                layout
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className={`flex min-h-0 flex-1 items-center gap-2 border-b border-line/40 px-3 last:border-0 ${
                  retired ? 'opacity-30' : ''
                }`}
                style={{
                  background: battling
                    ? 'linear-gradient(90deg, rgba(225,6,0,0.18), transparent 60%)'
                    : undefined,
                }}
              >
                <span className="num w-6 text-right text-base font-bold text-muted">
                  {car.position}
                </span>

                <span
                  className="num w-6 text-center text-[11px] font-black"
                  style={{
                    color: delta > 0 ? '#24d07a' : delta < 0 ? '#ff4d4d' : 'transparent',
                  }}
                >
                  {delta > 0 ? `▲${delta}` : delta < 0 ? `▼${-delta}` : '·'}
                </span>

                <span
                  className="h-6 w-1.5 shrink-0 rounded"
                  style={{ background: team?.color ?? 'var(--color-line)' }}
                />
                <span className="num w-7 shrink-0 text-center text-sm font-black text-muted">
                  {driver.number}
                </span>
                <span
                  className="min-w-0 flex-1 truncate text-base font-bold uppercase tracking-tight"
                  style={{ color: isFastest ? '#c084fc' : undefined }}
                >
                  {driver.lastName}
                </span>

                {!retired && (
                  <span className="h-1 w-9 shrink-0 overflow-hidden rounded-full bg-line">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${car.battery}%`, background: '#00e0ff' }}
                    />
                  </span>
                )}

                {inPit && (
                  <span className="shrink-0 rounded bg-warn px-1.5 text-[10px] font-black text-black">
                    PIT
                  </span>
                )}

                <span
                  className="num shrink-0 text-xs font-black"
                  style={{ color: COMPOUND_COLOR[car.compound] }}
                >
                  {COMPOUND_LETTER[car.compound]}
                  <span className="ml-0.5 text-[10px] text-muted">{car.tyreAge}</span>
                </span>

                <span className="num w-[74px] shrink-0 text-right text-sm">
                  {retired
                    ? 'DNF'
                    : car.position === 1
                      ? 'LEADER'
                      : formatGap(car.gapLeaderMs) || '—'}
                </span>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* --- Трасса --- */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex items-baseline gap-4">
          <span className="display text-3xl">{track.name}</span>
          <span className="text-xl text-muted">{track.country}</span>
          {meta.fastestLap && (
            <span className="ml-auto rounded bg-[#a855f7]/20 px-3 py-1 text-lg font-bold text-[#c084fc]">
              {t('results.fastestLap')}{' '}
              {state.drivers.find((d) => d.id === meta.fastestLap?.driverId)?.lastName}{' '}
              {formatLapTime(meta.fastestLap.timeMs)}
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1">
          <TrackMap trackId={race.trackId} />
        </div>

        {/* Статусные плашки поверх картинки */}
        <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center gap-4">
          <AnimatePresence>
            {meta.weather === 'RAIN' && (
              <Flag key="rain" text={t('race.event.rainStart')} color="var(--color-accent)" />
            )}
            {meta.safetyCar === 'SC' && (
              <Flag key="sc" text={t('race.event.sc')} color="var(--color-warn)" />
            )}
            {meta.safetyCar === 'VSC' && (
              <Flag key="vsc" text={t('race.event.vsc')} color="var(--color-warn)" />
            )}
            {meta.status === 'RED_FLAG' && (
              <Flag key="red" text={t('race.event.redFlag')} color="var(--color-bad)" />
            )}
          </AnimatePresence>
        </div>

        <EventFeed />
      </div>
    </div>
  );
}

/** Полоска пройденной дистанции — мелочь, но сразу читается с проектора. */
function ProgressPips({ lap, total }: { lap: number; total: number }) {
  return (
    <span className="flex gap-[3px]">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className="h-1.5 w-2 rounded-sm"
          style={{ background: i < lap ? '#e10600' : 'var(--color-line)' }}
        />
      ))}
    </span>
  );
}

function Flag({ text, color }: { text: string; color: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="display rounded-lg px-6 py-2 text-2xl tracking-[0.14em] text-black"
      style={{ background: color }}
    >
      {text}
    </motion.div>
  );
}

/** Лента последних событий — то, что на трансляции читает комментатор. */
function EventFeed() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const events = useRaceMeta().events.slice(0, 4);
  if (!events.length) return null;

  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <AnimatePresence initial={false}>
        {events.map((event) => {
          const driver = state.drivers.find((d) => d.id === event.driverId);
          const other = state.drivers.find((d) => d.id === event.otherDriverId);
          return (
            <motion.div
              key={event.id}
              layout
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-3 rounded-lg bg-surface/80 px-4 py-1.5 text-lg"
            >
              <span className="display text-sm tracking-[0.14em] text-muted">
                {t(event.textKey)}
              </span>
              {driver && <span className="font-bold">{driver.lastName}</span>}
              {other && <span className="text-muted">← {other.lastName}</span>}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
