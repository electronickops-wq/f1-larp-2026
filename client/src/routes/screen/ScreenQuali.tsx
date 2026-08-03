import { motion } from 'framer-motion';
import { formatLapTime, getTrack } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';

/** Живой протокол квалификации: строки прыгают вверх по мере появления времён. */
export function ScreenQuali() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const quali = state.quali;
  if (!quali) return null;

  const track = getTrack(quali.trackId);
  const order = quali.grid.length
    ? quali.grid
    : Object.values(quali.best)
        .sort((a, b) => a.timeMs - b.timeMs)
        .map((lap) => lap.driverId);

  const leaderTime = order[0] ? quali.best[order[0]]?.timeMs : undefined;
  const half = Math.ceil(order.length / 2);
  const columns = [order.slice(0, half), order.slice(half)];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-4 flex items-baseline gap-4">
        <span className="display text-4xl">
          {quali.grid.length ? t('quali.grid') : t('quali.provisional')}
        </span>
        <span className="text-2xl text-muted">
          {track.name} · {track.country}
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-6">
        {columns.map((column, columnIndex) => (
          <div key={columnIndex} className="overflow-hidden rounded-xl border border-line bg-surface/70">
            {column.map((driverId, index) => {
              const position = columnIndex * half + index + 1;
              const driver = state.drivers.find((d) => d.id === driverId);
              const team = state.teams.find((x) => x.id === driver?.teamId);
              const lap = quali.best[driverId];
              if (!driver) return null;
              return (
                <motion.div
                  key={driverId}
                  layout
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  className="flex items-center gap-3 border-b border-line/40 px-4 py-2 last:border-0"
                >
                  <span className="num w-8 text-right text-xl font-bold text-muted">{position}</span>
                  <span
                    className="h-6 w-1.5 rounded"
                    style={{ background: team?.color ?? 'var(--color-line)' }}
                  />
                  <span className="num w-8 text-center text-base font-black text-muted">
                    {driver.number}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xl font-bold uppercase tracking-tight">
                    {driver.lastName}
                  </span>
                  <span className="num text-lg">
                    {lap
                      ? position === 1 || !leaderTime
                        ? formatLapTime(lap.timeMs)
                        : `+${((lap.timeMs - leaderTime) / 1000).toFixed(3)}`
                      : '—'}
                  </span>
                </motion.div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
