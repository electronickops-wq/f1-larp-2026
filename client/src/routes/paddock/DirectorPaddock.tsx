import { useState } from 'react';
import {
  UPGRADE_BRANCHES,
  formatMoney,
  driverFullName,
  upgradeCost,
  type Team,
  type UpgradeBranch,
} from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { api } from '../../lib/socket.js';
import { Section, StatStrip, Empty } from '../../components/ui.js';

/** Потолок рейтинга ИИ-пилота — совпадает с серверным. */
const BOT_RATING_CAP = 99;

export function DirectorPaddock() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const pushToast = useApp((s) => s.pushToast);
  const team = state?.teams.find((x) => x.id === me?.teamId);
  if (!state || !team) return null;

  const run = async (fn: () => Promise<{ ok: boolean; errorKey?: string; messageKey?: string; params?: Record<string, string | number> }>) => {
    const ack = await fn();
    pushToast({
      messageKey: ack.ok ? (ack.messageKey ?? 'common.saved') : (ack.errorKey ?? 'common.error'),
      params: ack.params,
      tone: ack.ok ? 'success' : 'error',
    });
  };

  const drivers = state.drivers.filter((d) => d.teamId === team.id);
  const botDrivers = drivers.filter((d) => !d.isPlayer);
  const reputationSum = team.reputation + drivers.reduce((s, d) => s + d.reputation, 0);

  // Фонд оплаты труда за гонку — директор должен видеть, во что обходится состав.
  const payroll = drivers.reduce((sum, d) => sum + d.contract.salaryPerRace, 0);
  const payrollHint = `${formatMoney(payroll)} ${t('common.perRace')}`;
  const sponsorChance = Math.round(
    Math.min(
      95,
      Math.max(
        2,
        (state.config.sponsorBaseChance +
          (reputationSum / 300) * state.config.sponsorReputationWeight) *
          100,
      ),
    ),
  );

  return (
    <div className="space-y-4 px-4 py-4">
      <StatStrip money={team.money} reputation={team.reputation} color={team.color} />

      {/* --- Разработка болида --- */}
      <Section title={t('paddock.director.car')} accent={team.color}>
        <div className="space-y-2.5">
          {UPGRADE_BRANCHES.map((branch) => (
            <UpgradeRow
              key={branch}
              branch={branch}
              team={team}
              maxLevel={state.config.maxUpgradeLevel}
              cost={upgradeCost(team.upgrades[branch], state.config)}
              onBuy={() => run(() => api.action({ type: 'upgrade.car', branch }))}
            />
          ))}
        </div>
        {team.stolenTech.length > 0 && (
          <p className="mt-3 text-[11px] text-accent">
            +{team.stolenTech.length} · {team.stolenTech.join(', ')}
          </p>
        )}
      </Section>

      {/* --- Работа с ИИ-пилотом --- */}
      <Section
        title={t('paddock.director.bot')}
        subtitle={t('paddock.bot.hint', {
          chance: Math.round(state.config.botUpgradeChance * 100),
          gain: state.config.botUpgradeGain,
        })}
      >
        {botDrivers.length === 0 ? (
          <Empty text={t('paddock.bot.onlyAi')} />
        ) : (
          <div className="space-y-2">
            {botDrivers.map((d) => (
              <div key={d.id} className="card-2 flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{driverFullName(d)}</div>
                  <div className="text-[11px] text-muted">
                    {t('common.rating')} {d.rating} · {formatMoney(d.contract.salaryPerRace)}{' '}
                    {t('common.perRace')}
                  </div>
                </div>
                <button
                  className="btn btn-accent px-3 py-2 text-xs"
                  disabled={
                    team.money < state.config.botUpgradeCost || d.rating >= BOT_RATING_CAP
                  }
                  onClick={() => run(() => api.action({ type: 'upgrade.bot', driverId: d.id }))}
                >
                  {d.rating >= BOT_RATING_CAP
                    ? t('upgrade.maxed')
                    : formatMoney(state.config.botUpgradeCost)}
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* --- Контракты состава: зарплаты видит и директор, и пилот --- */}
      <Section title={t('paddock.director.payroll')} subtitle={payrollHint}>
        <div className="space-y-2">
          {drivers.map((d) => (
            <div key={d.id} className="card-2 flex items-center gap-3 px-3 py-2.5">
              <span className="num w-7 text-center text-sm font-black" style={{ color: team.color }}>
                {d.number}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{driverFullName(d)}</div>
                <div className="text-[11px] text-muted">
                  {t('market.contractLeft', { n: d.contract.racesLeft })}
                </div>
              </div>
              <span className="num shrink-0 text-sm font-bold">
                {formatMoney(d.contract.salaryPerRace)}
              </span>
            </div>
          ))}
        </div>
      </Section>

      {/* --- Спонсоры --- */}
      <Section
        title={t('paddock.director.sponsors')}
        subtitle={t('paddock.sponsor.chance', { n: sponsorChance })}
      >
        {team.sponsors.length === 0 ? (
          <Empty text={t('paddock.sponsor.none')} />
        ) : (
          <div className="mb-3 space-y-2">
            {team.sponsors.map((s) => (
              <div key={s.id} className="card-2 px-3 py-2">
                <div className="text-sm font-semibold">{s.name}</div>
                <div className="text-[11px] text-muted">
                  {t('paddock.sponsor.terms', {
                    perRace: formatMoney(s.perRace),
                    perPoint: formatMoney(s.perPoint),
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        <button
          className="btn btn-primary w-full"
          disabled={team.sponsorAttempts >= state.config.sponsorMaxAttemptsPerPaddock}
          onClick={() => run(() => api.action({ type: 'sponsor.search' }))}
        >
          {t('paddock.sponsor.search')}
        </button>
      </Section>

      {/* --- PR --- */}
      <Section title={t('paddock.director.pr')} subtitle={t('paddock.pr.hint')}>
        <p className="mb-3 text-xs text-muted">
          {t('paddock.pr.left', {
            n: Math.max(0, state.config.prMaxAttemptsPerPaddock - team.prAttempts),
          })}
        </p>
        <button
          className="btn btn-primary w-full"
          disabled={
            team.prAttempts >= state.config.prMaxAttemptsPerPaddock ||
            team.money < state.config.prCostDirector
          }
          onClick={() => run(() => api.action({ type: 'pr.director' }))}
        >
          {t('paddock.pr.run')} · {formatMoney(state.config.prCostDirector)}
        </button>
      </Section>

      <CovertSection teamId={team.id} onRun={run} />
    </div>
  );
}

function UpgradeRow({
  branch,
  team,
  maxLevel,
  cost,
  onBuy,
}: {
  branch: UpgradeBranch;
  team: Team;
  maxLevel: number;
  cost: number;
  onBuy: () => void;
}) {
  const t = useT();
  const level = team.upgrades[branch];
  const maxed = level >= maxLevel;

  return (
    <div className="card-2 px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold">{t(`upgrade.${branch}`)}</div>
          <div className="text-[11px] leading-snug text-muted">{t(`upgrade.${branch}.desc`)}</div>
        </div>
        <button
          className="btn btn-accent shrink-0 px-3 py-2 text-xs"
          disabled={maxed || team.money < cost}
          onClick={onBuy}
        >
          {maxed ? t('upgrade.maxed') : formatMoney(cost)}
        </button>
      </div>
      <div className="mt-2 flex gap-1">
        {Array.from({ length: maxLevel }, (_, i) => (
          <div
            key={i}
            className="h-1.5 flex-1 rounded-full"
            style={{ background: i < level ? team.color : 'var(--color-line)' }}
          />
        ))}
      </div>
    </div>
  );
}

type Runner = (
  fn: () => Promise<{ ok: boolean; errorKey?: string; messageKey?: string; params?: Record<string, string | number> }>,
) => Promise<void>;

function CovertSection({ teamId, onRun }: { teamId: string; onRun: Runner }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const [target, setTarget] = useState('');
  const [accused, setAccused] = useState('');

  const team = state.teams.find((x) => x.id === teamId)!;
  const rivals = state.teams.filter((x) => x.id !== teamId);
  const pendingOf = (kind: string) =>
    state.pending.some((p) => p.kind === kind && p.status === 'PENDING');

  return (
    <Section title={t('paddock.director.covert')}>
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-widest text-muted">
            {t('paddock.covert.pickTarget')}
          </label>
          <select
            className="input"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">—</option>
            {rivals.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              className="btn btn-ghost text-xs"
              disabled={!target || pendingOf('ESPIONAGE') || team.money < state.config.espionageCost}
              onClick={() =>
                onRun(() => api.action({ type: 'covert.espionage', targetTeamId: target }))
              }
            >
              {t('paddock.covert.espionage')} · {formatMoney(state.config.espionageCost)}
            </button>
            <button
              className="btn btn-ghost text-xs"
              disabled={!target || pendingOf('SABOTAGE') || team.money < state.config.sabotageCost}
              onClick={() =>
                onRun(() => api.action({ type: 'covert.sabotage', targetTeamId: target }))
              }
            >
              {t('paddock.covert.sabotage')} · {formatMoney(state.config.sabotageCost)}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-muted">
            {t('paddock.covert.espionageHint')} · {t('paddock.covert.sabotageHint')}
          </p>
        </div>

        <div className="border-t border-line pt-3">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-widest text-muted">
            {t('paddock.covert.pickAccused')}
          </label>
          <select
            className="input"
            value={accused}
            onChange={(e) => setAccused(e.target.value)}
          >
            <option value="">—</option>
            {rivals.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button
            className="btn btn-danger mt-2 w-full text-xs"
            disabled={!accused || pendingOf('APPEAL')}
            onClick={() =>
              onRun(() => api.action({ type: 'covert.appeal', accusedTeamId: accused }))
            }
          >
            {t('paddock.covert.appeal')}
          </button>
          <p className="mt-1.5 text-[11px] leading-snug text-muted">
            {t('paddock.covert.appealHint', { fee: formatMoney(state.config.appealLegalFees) })}
          </p>
        </div>

        {state.pending.filter((p) => p.status === 'PENDING').length > 0 && (
          <div className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
            {t('paddock.covert.goToFia')}
          </div>
        )}
      </div>
    </Section>
  );
}
