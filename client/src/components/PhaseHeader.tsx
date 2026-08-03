import { useEffect, useState } from 'react';
import { formatCountdown, getPhase } from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { serverNow } from '../lib/socket.js';
import { LangSwitch } from './LangSwitch.js';

/** Обратный отсчёт фазы. Считается от серверного времени, поэтому одинаков на всех телефонах. */
export function usePhaseRemaining(): number {
  const timer = useApp((s) => s.state?.timer);
  const [, force] = useState(0);

  useEffect(() => {
    if (!timer?.running) return;
    const id = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [timer?.running]);

  if (!timer) return 0;
  if (!timer.running) return timer.durationMs;
  return Math.max(0, timer.durationMs - (serverNow() - timer.startedAt));
}

export function PhaseHeader({ right }: { right?: React.ReactNode }) {
  const t = useT();
  const state = useApp((s) => s.state);
  const connected = useApp((s) => s.connected);
  const remaining = usePhaseRemaining();

  if (!state) return null;
  const phase = getPhase(state.phaseIndex);
  const showTimer = phase.kind === 'PADDOCK';

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="flex items-center gap-3 px-4 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={`size-2 shrink-0 rounded-full ${connected ? 'bg-good live-dot' : 'bg-bad'}`}
            title={connected ? t('common.connected') : t('common.disconnected')}
          />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold uppercase tracking-tight">
              {t(phase.titleKey)}
            </div>
            {phase.season > 0 && (
              <div className="text-[11px] font-medium text-muted">
                {t('common.season')} {phase.season} · {t('common.race')} {phase.race}
              </div>
            )}
          </div>
        </div>

        {showTimer && (
          <div
            className={`num rounded-lg px-2.5 py-1 text-lg font-bold tabular-nums ${
              remaining < 60_000 ? 'bg-bad/15 text-bad' : 'bg-surface2 text-text'
            }`}
          >
            {formatCountdown(remaining)}
          </div>
        )}

        {right ?? <LangSwitch compact />}
      </div>
    </header>
  );
}
