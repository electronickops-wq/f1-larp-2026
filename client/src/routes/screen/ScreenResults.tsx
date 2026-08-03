import { motion } from 'framer-motion';
import { driverFullName, getPhase, getTrack } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { ResultsTable } from '../../components/ResultsTable.js';

const PODIUM_HEIGHTS = ['h-56', 'h-40', 'h-32'];
const PODIUM_ORDER = [1, 0, 2];

/** Подиум и протокол. Очки начисляются только после утверждения ФИА. */
export function ScreenResults() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const phase = getPhase(state.phaseIndex);
  const result = state.results.find((r) => r.season === phase.season && r.race === phase.race);

  if (!result) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <span className="display text-4xl text-muted">{t('common.waiting')}</span>
      </div>
    );
  }

  const podium = result.entries.slice(0, 3);
  const track = getTrack(result.trackId);

  return (
    <div className="flex min-h-0 flex-1 gap-8">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-2 flex items-baseline gap-4">
          <span className="display text-4xl">{t('results.podium')}</span>
          <span className="text-2xl text-muted">{track.name}</span>
          {!result.approved && (
            <span className="ml-auto rounded bg-warn/20 px-3 py-1 text-lg font-bold text-warn">
              {t('results.pending')}
            </span>
          )}
        </div>

        <div className="flex flex-1 items-end justify-center gap-6 pb-6">
          {PODIUM_ORDER.map((entryIndex, slot) => {
            const entry = podium[entryIndex];
            if (!entry) return <div key={slot} className="w-56" />;
            const driver = state.drivers.find((d) => d.id === entry.driverId);
            const team = state.teams.find((x) => x.id === entry.teamId);
            return (
              <motion.div
                key={entry.driverId}
                initial={{ y: 60, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: slot * 0.15, type: 'spring', stiffness: 200, damping: 22 }}
                className="flex w-56 flex-col items-center"
              >
                <div className="mb-3 text-center">
                  <div className="text-xl font-bold leading-tight">
                    {driver ? driverFullName(driver) : ''}
                  </div>
                  <div className="text-sm text-muted">{team?.name}</div>
                </div>
                <div
                  className={`flex w-full items-start justify-center rounded-t-xl pt-4 ${
                    PODIUM_HEIGHTS[entryIndex]
                  }`}
                  style={{
                    background: `linear-gradient(180deg, ${team?.color ?? '#333'} 0%, transparent 160%)`,
                  }}
                >
                  <span className="display text-6xl">{entry.position}</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      <div className="w-[520px] shrink-0 overflow-hidden rounded-xl border border-line bg-surface/70">
        <div className="border-b border-line px-4 py-2">
          <span className="display text-sm tracking-[0.16em] text-muted">{t('results.title')}</span>
        </div>
        <ResultsTable result={result} big />
      </div>
    </div>
  );
}
