import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatLapTime } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { api } from '../../lib/socket.js';
import { SweepBar, type SweepResult } from '../../components/SweepBar.js';
import { Section, Empty } from '../../components/ui.js';

const SECTOR_SWEEP_MS = [1500, 1300, 1150];

/** Квалификационный круг игрока: три сектора подряд, каждый — попадание в зону. */
export function QualiDriver() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const pushToast = useApp((s) => s.pushToast);

  const [sector, setSector] = useState<number | null>(null);
  const [scores, setScores] = useState<number[]>([]);
  const [flash, setFlash] = useState<string | null>(null);

  const quali = state?.quali;
  const driver = state?.drivers.find((d) => d.id === me?.driverId);
  const team = state?.teams.find((x) => x.id === driver?.teamId);

  /*
   * Ширина зелёной зоны зависит от эргономики кокпита. Диапазон сдвинут вниз:
   * прежняя зона в треть полосы прощала почти любой промах, и прокачка ничего
   * не меняла. Теперь без вложений в болид целиться приходится всерьёз.
   */
  const zoneWidth = useMemo(() => {
    const level = Math.max(0, team?.upgrades.reaction ?? 0);
    return Math.min(0.22, 0.08 + level * 0.028);
  }, [team?.upgrades.reaction]);

  const zones = useMemo(
    () =>
      SECTOR_SWEEP_MS.map(() => {
        const from = 0.18 + Math.random() * (0.78 - zoneWidth);
        return { from, to: from + zoneWidth };
      }),
    // Новая раскладка зон на каждую попытку.
    [zoneWidth, scores.length === 0 ? sector : null],
  );

  if (!state || !driver) return null;

  if (!quali || quali.status === 'IDLE') {
    return (
      <div className="px-4 py-4">
        <Section title={t('quali.title')}>
          <Empty text={t('quali.waiting')} />
        </Section>
      </div>
    );
  }

  const used = quali.attemptsUsed[driver.id] ?? 0;
  const left = Math.max(0, quali.maxAttempts - used);
  const best = quali.best[driver.id];

  const handleSector = (result: SweepResult) => {
    /*
     * Решает близость к центру зоны, а не сам факт попадания.
     * Раньше любое попадание давало минимум 0.7, поэтому край зоны и её середина
     * стоили почти одинаково и круг превращался в формальность. Теперь внутри
     * зоны цена хода плавно идёт от 0.5 на краю до 1.0 в центре.
     */
    const value = result.inside ? result.accuracy : result.accuracy * 0.45;
    const next = [...scores, value];
    setFlash(
      result.timedOut
        ? t('qte.timeout')
        : !result.inside
          ? t('qte.miss')
          : result.accuracy >= 0.85
            ? t('qte.perfect')
            : t('qte.good'),
    );
    setTimeout(() => setFlash(null), 700);

    if (next.length >= 3) {
      setScores([]);
      setSector(null);
      void api.qualiAttempt(next).then((ack) => {
        pushToast({
          messageKey: ack.ok ? (ack.messageKey ?? 'quali.lapDone') : (ack.errorKey ?? 'common.error'),
          tone: ack.ok ? 'success' : 'error',
        });
      });
      return;
    }
    setScores(next);
    // Небольшая пауза между секторами, чтобы палец успел оторваться.
    setSector(null);
    setTimeout(() => setSector(next.length), 450);
  };

  return (
    <div className="space-y-4 px-4 py-4">
      <Section title={t('quali.title')} subtitle={t('quali.attemptsLeft', { n: left })} accent={team?.color}>
        <p className="mb-4 text-[11px] leading-snug text-muted">{t('quali.hint')}</p>

        <div className="mb-4 flex items-baseline justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-muted">
            {t('quali.best')}
          </span>
          <span className="num text-2xl font-black">
            {best ? formatLapTime(best.timeMs) : t('quali.noLap')}
          </span>
        </div>

        {sector === null && scores.length === 0 ? (
          <button
            className="btn btn-primary w-full py-4 text-base"
            disabled={quali.status !== 'RUNNING' || left <= 0}
            onClick={() => {
              setScores([]);
              setSector(0);
            }}
          >
            {quali.status === 'FINISHED' ? t('quali.finished') : t('quali.start')}
          </button>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-1.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-1.5 flex-1 rounded-full"
                  style={{
                    background:
                      i < scores.length
                        ? scores[i]! > 0.65
                          ? 'var(--color-good)'
                          : 'var(--color-warn)'
                        : 'var(--color-line)',
                  }}
                />
              ))}
            </div>

            <div className="display text-center text-sm text-muted">
              {t('quali.sector', { n: (sector ?? scores.length) + 1 })}
            </div>

            {sector !== null && (
              <SweepBar
                key={`sector-${sector}`}
                sweepMs={SECTOR_SWEEP_MS[sector] ?? 1300}
                targetFrom={zones[sector]?.from ?? 0.4}
                targetTo={zones[sector]?.to ?? 0.6}
                onStop={handleSector}
                label={t('quali.stop')}
                color={team?.color ?? 'var(--color-accent)'}
              />
            )}
          </div>
        )}

        <AnimatePresence>
          {flash && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="display mt-3 text-center text-2xl"
            >
              {flash}
            </motion.div>
          )}
        </AnimatePresence>
      </Section>

      <QualiBoard />
    </div>
  );
}

/** Провизорный протокол — тот же, что крутится на проекторе. */
export function QualiBoard() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const quali = state.quali;
  if (!quali) return null;

  const order = quali.grid.length
    ? quali.grid
    : Object.values(quali.best)
        .sort((a, b) => a.timeMs - b.timeMs)
        .map((lap) => lap.driverId);

  const leader = order[0] ? quali.best[order[0]]?.timeMs : undefined;

  return (
    <Section title={quali.grid.length ? t('quali.grid') : t('quali.provisional')}>
      <div className="space-y-1">
        {order.map((driverId, index) => {
          const driver = state.drivers.find((d) => d.id === driverId);
          const team = state.teams.find((x) => x.id === driver?.teamId);
          const lap = quali.best[driverId];
          if (!driver) return null;
          return (
            <motion.div
              key={driverId}
              layout
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="flex items-center gap-2.5 rounded-lg bg-surface2 px-2.5 py-1.5"
            >
              <span className="num w-5 text-right text-sm font-bold text-muted">{index + 1}</span>
              <span className="h-4 w-1 rounded" style={{ background: team?.color ?? 'var(--color-line)' }} />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{driver.lastName}</span>
              <span className="num text-xs">
                {lap
                  ? index === 0 || !leader
                    ? formatLapTime(lap.timeMs)
                    : `+${((lap.timeMs - leader) / 1000).toFixed(3)}`
                  : '—'}
              </span>
            </motion.div>
          );
        })}
      </div>
    </Section>
  );
}
