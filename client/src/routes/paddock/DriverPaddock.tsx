import { useState } from 'react';
import {
  PROPERTY_OFFERS,
  driverFullName,
  formatMoney,
  type PropertyKind,
} from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { api } from '../../lib/socket.js';
import { Section, StatStrip, Empty } from '../../components/ui.js';

const KINDS: PropertyKind[] = ['REAL_ESTATE', 'CAR', 'YACHT'];

export function DriverPaddock() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const pushToast = useApp((s) => s.pushToast);
  const driver = state?.drivers.find((d) => d.id === me?.driverId);
  if (!state || !driver) return null;

  const team = state.teams.find((x) => x.id === driver.teamId);

  const run = async (
    fn: () => Promise<{
      ok: boolean;
      errorKey?: string;
      messageKey?: string;
      params?: Record<string, string | number>;
    }>,
  ) => {
    const ack = await fn();
    pushToast({
      messageKey: ack.ok ? (ack.messageKey ?? 'common.saved') : (ack.errorKey ?? 'common.error'),
      params: ack.params,
      tone: ack.ok ? 'success' : 'error',
    });
  };

  return (
    <div className="space-y-4 px-4 py-4">
      <StatStrip money={driver.money} reputation={driver.reputation} color={team?.color} />

      {/* Условия контракта — пилот должен знать, сколько ему платят. */}
      {team && (
        <div className="card-2 flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] uppercase tracking-widest text-muted">
              {t('common.salary')}
            </div>
            <div className="text-[11px] text-muted">
              {team.name} · {t('market.contractLeft', { n: driver.contract.racesLeft })}
            </div>
          </div>
          <span className="num shrink-0 text-base font-bold">
            {formatMoney(driver.contract.salaryPerRace)}
          </span>
        </div>
      )}

      {/* --- PR --- */}
      <Section title={t('paddock.driver.pr')} subtitle={t('paddock.driver.prHint')}>
        <p className="mb-3 text-xs text-muted">
          {t('paddock.pr.left', {
            n: Math.max(0, state.config.prMaxAttemptsPerPaddock - driver.prAttempts),
          })}
        </p>
        <button
          className="btn btn-primary w-full"
          disabled={driver.prAttempts >= state.config.prMaxAttemptsPerPaddock}
          onClick={() => run(() => api.action({ type: 'pr.driver' }))}
        >
          {t('paddock.pr.run')}
        </button>
      </Section>

      {/* --- Другие серии --- */}
      <SeriesSection onRun={run} />

      {/* --- Ставки --- */}
      <BettingSection onRun={run} />

      {/* --- Имущество --- */}
      <Section title={t('paddock.driver.assets')} accent={team?.color}>
        {driver.properties.length > 0 && (
          <div className="mb-4 space-y-1.5">
            {driver.properties.map((p, i) => (
              <div
                key={`${p.offerId}-${i}`}
                className="flex items-center justify-between rounded-lg bg-surface2 px-3 py-2 text-sm"
              >
                <span>{t(p.nameKey)}</span>
                <span className="num text-xs text-muted">{formatMoney(p.paid)}</span>
              </div>
            ))}
          </div>
        )}

        {KINDS.map((kind) => (
          <div key={kind} className="mb-4 last:mb-0">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted">
              {t(`prop.kind.${kind}`)}
            </div>
            <div className="space-y-2">
              {PROPERTY_OFFERS.filter((o) => o.kind === kind).map((offer) => (
                <div key={offer.id} className="card-2 flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{t(offer.nameKey)}</div>
                    <div className="text-[11px] text-muted">+{offer.reputation} {t('common.reputation').toLowerCase()}</div>
                  </div>
                  <button
                    className="btn btn-accent shrink-0 px-3 py-2 text-xs"
                    disabled={driver.money < offer.price}
                    onClick={() => run(() => api.action({ type: 'property.buy', offerId: offer.id }))}
                  >
                    {formatMoney(offer.price)}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </Section>
    </div>
  );
}

type Runner = (
  fn: () => Promise<{
    ok: boolean;
    errorKey?: string;
    messageKey?: string;
    params?: Record<string, string | number>;
  }>,
) => Promise<void>;

function SeriesSection({ onRun }: { onRun: Runner }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const driver = state.drivers.find((d) => d.id === me.driverId)!;
  const series = state.series;

  return (
    <Section title={t('paddock.driver.series')}>
      {!series ? (
        <Empty text={t('paddock.series.waiting')} />
      ) : (
        <>
          <div className="display mb-3 text-lg">{t(`paddock.series.${series.id}`)}</div>
          {driver.seriesEntered ? (
            <div className="rounded-lg border border-good/40 bg-good/10 px-3 py-2 text-sm text-good">
              {t('paddock.series.entered')}
            </div>
          ) : (
            <button
              className="btn btn-primary w-full"
              disabled={series.status !== 'OPEN'}
              onClick={() => onRun(() => api.action({ type: 'series.enter' }))}
            >
              {series.status === 'OPEN' ? t('paddock.series.enter') : t('paddock.series.closed')}
            </button>
          )}
        </>
      )}
    </Section>
  );
}

function BettingSection({ onRun }: { onRun: Runner }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const driver = state.drivers.find((d) => d.id === me.driverId)!;
  const [pick, setPick] = useState('');
  const [amount, setAmount] = useState(String(state.config.betMinAmount));

  const openBets = driver.bets.filter((b) => b.status === 'OPEN');
  const contenders = state.drivers
    .filter((d) => d.teamId && !d.careerEnded)
    .sort((a, b) => b.rating - a.rating);

  return (
    <Section title={t('paddock.bet.title')}>
      <p className="mb-3 text-[11px] leading-snug text-muted">
        {t('paddock.bet.hint', {
          odds: state.config.betOdds,
          risk: Math.round(state.config.betExposureChance * 100),
        })}
      </p>

      {openBets.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {openBets.map((b) => {
            const on = state.drivers.find((d) => d.id === b.onDriverId);
            return (
              <div
                key={b.id}
                className="flex items-center justify-between rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn"
              >
                <span>{on ? driverFullName(on) : b.onDriverId}</span>
                <span className="num">{formatMoney(b.amount)}</span>
              </div>
            );
          })}
        </div>
      )}

      <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-widest text-muted">
        {t('paddock.bet.pickDriver')}
      </label>
      <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">—</option>
        {contenders.map((d) => (
          <option key={d.id} value={d.id}>
            {driverFullName(d)}
          </option>
        ))}
      </select>

      <label className="mb-1.5 mt-3 block text-[11px] font-semibold uppercase tracking-widest text-muted">
        {t('paddock.bet.amount')}
      </label>
      <input
        className="input num"
        inputMode="numeric"
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
      />

      <button
        className="btn btn-danger mt-3 w-full"
        disabled={
          !pick ||
          Number(amount) < state.config.betMinAmount ||
          Number(amount) > driver.money ||
          driver.betsPlacedThisPaddock >= state.config.betMaxPerPaddock
        }
        onClick={() =>
          onRun(() => api.action({ type: 'bet.place', onDriverId: pick, amount: Number(amount) }))
        }
      >
        {t('paddock.bet.place')}
      </button>
    </Section>
  );
}
