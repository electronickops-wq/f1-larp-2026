import { useMemo, useState } from 'react';
import { driverFullName } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { socket } from '../../lib/socket.js';
import { Section, Empty } from '../../components/ui.js';
import { SweepBar, type SweepResult } from '../../components/SweepBar.js';

/**
 * Сторонняя серия — Ле-Ман, Нюрбургринг, Инди 500.
 *
 * Та же мини-игра, что в квалификации: три сектора на бегущей полосе, решает
 * близость к центру зоны. Прежнюю схему со скрытой ставкой риска и раундами
 * реакции убрали — она была отдельной игрой внутри игры и требовала объяснений
 * посреди паддока, тогда как эта механика знакома всем с первой квалификации.
 */

const SECTOR_SWEEP_MS = [1500, 1350, 1200];

export function SeriesGame() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me);
  const pushToast = useApp((s) => s.pushToast);

  const [sector, setSector] = useState<number | null>(0);
  const [scores, setScores] = useState<number[]>([]);
  const [flash, setFlash] = useState<string | null>(null);

  const series = state.series;
  const driver = state.drivers.find((d) => d.id === me?.driverId);
  const team = state.teams.find((x) => x.id === driver?.teamId);
  const entrant = driver ? series?.entrants[driver.id] : undefined;

  // Зона уже, если болид не прокачан — ровно как в квалификации.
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
    [zoneWidth, scores.length],
  );

  if (!series) return null;

  const title = t(`paddock.series.${series.id}`);

  if (series.status === 'OPEN') {
    return (
      <Section title={title} subtitle={t('series.waitingStart')}>
        <Empty text={entrant ? t('series.entered') : t('series.notEntered')} />
      </Section>
    );
  }

  if (series.status === 'FINISHED') {
    return (
      <Section title={title} subtitle={t('series.finished')}>
        <div className="space-y-1.5">
          {series.standings.map((row) => {
            const d = state.drivers.find((x) => x.id === row.driverId);
            const isMe = row.driverId === driver?.id;
            return (
              <div
                key={row.driverId}
                className={`card-2 flex items-center gap-3 px-3 py-2 ${isMe ? 'border-accent' : ''}`}
              >
                <span className="num w-6 text-center text-sm font-black">{row.position}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {d ? driverFullName(d) : row.driverId}
                </span>
                <span className="num text-xs text-muted">{row.total}</span>
              </div>
            );
          })}
        </div>
      </Section>
    );
  }

  /* --- Заезд идёт --- */

  if (!entrant) {
    return (
      <Section title={title} subtitle={t('series.running')}>
        <Empty text={t('series.notEntered')} />
      </Section>
    );
  }

  if (entrant.submitted) {
    return (
      <Section title={title} subtitle={t('series.running')}>
        <Empty text={t('series.lapSubmitted')} />
      </Section>
    );
  }

  const handleSector = (result: SweepResult) => {
    // Внутри зоны цена хода идёт от 0.5 на краю до 1.0 в центре.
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
      socket.emit(
        'series:lap',
        { sectors: next },
        (ack: { ok: boolean; messageKey?: string; errorKey?: string }) => {
          pushToast({
            messageKey: ack.ok
              ? (ack.messageKey ?? 'series.lapDone')
              : (ack.errorKey ?? 'common.error'),
            tone: ack.ok ? 'success' : 'error',
          });
        },
      );
      return;
    }

    setScores(next);
    setSector(null);
    // Пауза между секторами, чтобы палец успел оторваться.
    setTimeout(() => setSector(next.length), 450);
  };

  return (
    <Section title={title} subtitle={t('series.hint')} accent={team?.color}>
      <div className="mb-3 flex gap-1.5">
        {SECTOR_SWEEP_MS.map((_, i) => (
          <div
            key={i}
            className="h-1.5 flex-1 rounded"
            style={{
              background:
                i < scores.length ? (team?.color ?? 'var(--color-accent)') : 'var(--color-line)',
            }}
          />
        ))}
      </div>

      {sector !== null ? (
        <SweepBar
          key={`${sector}-${scores.length}`}
          sweepMs={SECTOR_SWEEP_MS[sector] ?? 1400}
          targetFrom={zones[sector]?.from ?? 0.4}
          targetTo={zones[sector]?.to ?? 0.55}
          onStop={handleSector}
          color={team?.color}
          label={t('quali.sector', { n: sector + 1 })}
        />
      ) : (
        <div className="flex h-24 items-center justify-center text-sm text-muted">
          {flash ?? t('common.waiting')}
        </div>
      )}
    </Section>
  );
}
