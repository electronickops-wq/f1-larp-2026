import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { driverFullName } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { api, serverNow } from '../../lib/socket.js';
import { Section, Empty } from '../../components/ui.js';

/**
 * Мини-игра сторонних серий: сначала тайная ставка риска на три стинта,
 * затем три синхронных раунда реакции. Промах на высоком риске — сход.
 */
export function SeriesGame() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const series = state?.series;
  const driver = state?.drivers.find((d) => d.id === me?.driverId);

  if (!series || !driver) return null;
  const entrant = series.entrants[driver.id];

  if (series.status === 'OPEN') return null;

  if (!entrant) {
    return (
      <Section title={t('series.title')}>
        <Empty text={t('series.notEntered')} />
      </Section>
    );
  }

  if (entrant.crashed) {
    return (
      <Section title={t('series.title')}>
        <div className="py-6 text-center">
          <div className="display text-2xl text-bad">{t('series.crashed')}</div>
        </div>
      </Section>
    );
  }

  if (series.status === 'RISK_PHASE') return <RiskPhase />;
  if (series.status === 'ROUND') return <ReactionRound />;
  return <SeriesResults />;
}

function RiskPhase() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const pushToast = useApp((s) => s.pushToast);
  const series = state.series!;
  const entrant = series.entrants[me.driverId ?? ''];
  const [risk, setRisk] = useState<[number, number, number]>(entrant?.risk ?? [4, 3, 3]);

  const total = risk[0] + risk[1] + risk[2];
  const remaining = 10 - total;

  const set = (index: number, value: number) => {
    const next = [...risk] as [number, number, number];
    next[index] = Math.max(0, Math.min(10, value));
    setRisk(next);
  };

  return (
    <Section title={t('series.risk.title')} subtitle={`${total} / 10`}>
      <p className="mb-4 text-[11px] leading-snug text-muted">
        {t('series.risk.hint', { n: state.config.seriesCrashRiskThreshold })}
      </p>

      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card-2 flex items-center gap-3 px-3 py-2.5">
            <span className="flex-1 text-sm font-semibold">
              {t('series.risk.stint', { n: i + 1 })}
            </span>
            <button className="btn size-9 px-0 py-0" onClick={() => set(i, risk[i]! - 1)}>
              −
            </button>
            <span className="num w-8 text-center text-xl font-black">{risk[i]}</span>
            <button
              className="btn size-9 px-0 py-0"
              disabled={remaining <= 0}
              onClick={() => set(i, risk[i]! + 1)}
            >
              +
            </button>
          </div>
        ))}
      </div>

      <button
        className="btn btn-primary mt-4 w-full"
        disabled={total !== 10 || entrant?.submitted}
        onClick={async () => {
          const ack = await api.seriesRisk(risk);
          pushToast({
            messageKey: ack.ok ? 'common.saved' : (ack.errorKey ?? 'common.error'),
            tone: ack.ok ? 'success' : 'error',
          });
        }}
      >
        {entrant?.submitted ? t('common.saved') : t('series.risk.submit')}
      </button>
    </Section>
  );
}

function ReactionRound() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const flash = useApp((s) => s.seriesFlashAt);
  const series = state.series!;

  const [live, setLive] = useState(false);
  const [verdict, setVerdict] = useState<string | null>(null);
  const pressed = useRef(false);

  useEffect(() => {
    pressed.current = false;
    setVerdict(null);
    setLive(false);
    if (!flash) return;
    const id = setTimeout(() => setLive(true), Math.max(0, flash.flashAt - serverNow()));
    return () => clearTimeout(id);
  }, [flash?.round, flash?.flashAt]);

  const press = async () => {
    if (pressed.current || !flash) return;
    pressed.current = true;
    const reaction = serverNow() - flash.flashAt;
    if (reaction < 0) {
      setVerdict(t('qte.miss'));
      return;
    }
    const ack = await api.seriesReact(flash.round, reaction);
    setVerdict(ack.ok ? t(ack.messageKey ?? 'series.roundScore', ack.params) : t('qte.miss'));
  };

  const risk = series.entrants[me.driverId ?? '']?.risk ?? [0, 0, 0];

  return (
    <Section
      title={t('series.title')}
      subtitle={`${t('series.risk.stint', { n: series.round + 1 })} · ${t('common.rating')} ${risk[series.round] ?? 0}`}
    >
      <motion.button
        onPointerDown={press}
        animate={live ? { scale: [1, 1.05, 1] } : {}}
        className="flex h-44 w-full items-center justify-center rounded-2xl border-4 transition-colors"
        style={{
          borderColor: live ? 'var(--color-good)' : 'var(--color-line)',
          background: live
            ? 'color-mix(in srgb, var(--color-good) 30%, transparent)'
            : 'var(--color-surface2)',
        }}
      >
        <span className="display text-3xl">{live ? t('series.press') : t('series.wait')}</span>
      </motion.button>
      {verdict && <div className="display mt-3 text-center text-xl">{verdict}</div>}
    </Section>
  );
}

function SeriesResults() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const series = state.series!;

  return (
    <Section title={t('series.results')} subtitle={t(`paddock.series.${series.id}`)}>
      <div className="space-y-1.5">
        {series.standings.map((row) => {
          const driver = state.drivers.find((d) => d.id === row.driverId);
          const entrant = series.entrants[row.driverId];
          if (!driver) return null;
          return (
            <div
              key={row.driverId}
              className="flex items-center gap-3 rounded-lg bg-surface2 px-3 py-2"
            >
              <span className="num w-5 text-right text-sm font-bold text-muted">
                {row.position}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {driverFullName(driver)}
              </span>
              <span className={`num text-sm font-bold ${entrant?.crashed ? 'text-bad' : ''}`}>
                {entrant?.crashed ? 'DNF' : row.total}
              </span>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
