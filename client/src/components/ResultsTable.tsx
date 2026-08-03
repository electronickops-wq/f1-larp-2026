import { motion } from 'framer-motion';
import { formatGap, type RaceResult } from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';

export function ResultsTable({ result, big = false }: { result: RaceResult; big?: boolean }) {
  const t = useT();
  const state = useApp((s) => s.state)!;

  return (
    <div className="overflow-hidden">
      {result.entries.map((entry) => {
        const driver = state.drivers.find((d) => d.id === entry.driverId);
        const team = state.teams.find((x) => x.id === entry.teamId);
        if (!driver) return null;
        const retired = entry.status !== 'FINISHED';
        return (
          <motion.div
            key={entry.driverId}
            layout
            className={`flex items-center gap-3 border-b border-line/50 px-3 ${
              big ? 'py-2.5' : 'py-1.5'
            } last:border-0 ${retired ? 'opacity-45' : ''}`}
          >
            <span
              className={`num w-7 text-right font-bold text-muted ${big ? 'text-xl' : 'text-sm'}`}
            >
              {entry.position}
            </span>
            <span
              className={`w-1 rounded ${big ? 'h-6' : 'h-4'}`}
              style={{ background: team?.color ?? 'var(--color-line)' }}
            />
            <span
              className={`min-w-0 flex-1 truncate font-semibold ${big ? 'text-lg' : 'text-sm'}`}
            >
              {big ? `${driver.firstName} ${driver.lastName}` : driver.lastName}
            </span>

            {entry.fastestLap && (
              <span className="rounded bg-[#a855f7]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#c084fc]">
                {t('results.fastestLap')}
              </span>
            )}
            {entry.penaltyPositions > 0 && (
              <span className="rounded bg-bad/20 px-1.5 py-0.5 text-[10px] font-bold text-bad">
                +{entry.penaltyPositions}
              </span>
            )}

            <span className={`num w-20 text-right text-muted ${big ? 'text-base' : 'text-[11px]'}`}>
              {retired ? t('race.retired') : entry.position === 1 ? '—' : formatGap(entry.gapMs)}
            </span>
            <span className={`num w-8 text-right font-bold ${big ? 'text-xl' : 'text-sm'}`}>
              {entry.points || ''}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
}
