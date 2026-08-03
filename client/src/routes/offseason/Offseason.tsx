import { useState } from 'react';
import { driverFullName, formatMoney, type Driver } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { api } from '../../lib/socket.js';
import { Section, Empty } from '../../components/ui.js';

type Ack = {
  ok: boolean;
  errorKey?: string;
  messageKey?: string;
  params?: Record<string, string | number>;
};

export function OffseasonScreen() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const pushToast = useApp((s) => s.pushToast);
  if (!state || !me) return null;

  const market = state.market;

  const run = async (fn: () => Promise<Ack>) => {
    const ack = await fn();
    pushToast({
      messageKey: ack.ok ? (ack.messageKey ?? 'common.saved') : (ack.errorKey ?? 'common.error'),
      params: ack.params,
      tone: ack.ok ? 'success' : 'error',
    });
  };

  return (
    <div className="space-y-4 px-4 py-4">
      <Section title={t('market.ceremony')} subtitle={t('market.ceremonyHint')}>
        <div className="space-y-2">
          {(market?.awards ?? []).map((award, i) => {
            const driver = state.drivers.find((d) => d.id === award.driverId);
            const team = state.teams.find((x) => x.id === award.teamId);
            return (
              <div key={i} className="card-2 flex items-center justify-between px-3 py-2.5">
                <span className="text-xs uppercase tracking-widest text-muted">
                  {t(award.titleKey)}
                </span>
                <span className="text-sm font-bold">
                  {driver ? driverFullName(driver) : (team?.name ?? '—')}
                </span>
              </div>
            );
          })}
        </div>
      </Section>

      <IncomingOffers onRun={run} />

      {!market?.open ? (
        <Section title={t('market.title')}>
          <Empty text={t('market.closed')} />
        </Section>
      ) : me.role === 'director' ? (
        <DirectorMarket onRun={run} />
      ) : (
        <DriverMarket onRun={run} />
      )}
    </div>
  );
}

type Runner = (fn: () => Promise<Ack>) => Promise<void>;

/* ------------------------------------------------------------------ */

function IncomingOffers({ onRun }: { onRun: Runner }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;

  const offers = (state.market?.offers ?? []).filter((offer) => {
    if (offer.status !== 'PENDING') return false;
    return offer.direction === 'TEAM_TO_DRIVER'
      ? offer.driverId === me.driverId
      : offer.teamId === me.teamId;
  });

  if (!offers.length) return null;

  return (
    <Section title={t('market.incoming')}>
      <div className="space-y-2">
        {offers.map((offer) => {
          const team = state.teams.find((x) => x.id === offer.teamId);
          const driver = state.drivers.find((d) => d.id === offer.driverId);
          return (
            <div key={offer.id} className="card-2 p-3">
              <div className="text-sm font-bold">
                {offer.direction === 'TEAM_TO_DRIVER' ? team?.name : driverFullName(driver!)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                {formatMoney(offer.salaryPerRace)} · {offer.races} {t('common.race').toLowerCase()}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  className="btn btn-accent text-xs"
                  onClick={() =>
                    onRun(() =>
                      api.action({ type: 'market.respondOffer', offerId: offer.id, accept: true }),
                    )
                  }
                >
                  {t('market.accept')}
                </button>
                <button
                  className="btn text-xs"
                  onClick={() =>
                    onRun(() =>
                      api.action({ type: 'market.respondOffer', offerId: offer.id, accept: false }),
                    )
                  }
                >
                  {t('market.decline')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function DirectorMarket({ onRun }: { onRun: Runner }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const team = state.teams.find((x) => x.id === me.teamId)!;

  const mine = state.drivers.filter((d) => d.teamId === team.id && !d.careerEnded);
  const freeAgents = state.drivers.filter((d) => !d.teamId && !d.careerEnded);
  const rivals = state.drivers.filter(
    (d) => d.teamId && d.teamId !== team.id && !d.careerEnded,
  );

  return (
    <>
      <Section title={t('market.myTeam')} accent={team.color}>
        <div className="space-y-2">
          {mine.map((driver) => (
            <OfferCard
              key={driver.id}
              driver={driver}
              onRun={onRun}
              extra={
                <button
                  className="btn btn-danger w-full text-xs"
                  onClick={() =>
                    onRun(() => api.action({ type: 'market.releaseDriver', driverId: driver.id }))
                  }
                >
                  {t('market.release')}
                </button>
              }
            />
          ))}
        </div>
      </Section>

      <Section title={t('market.freeAgents')}>
        {freeAgents.length === 0 ? (
          <Empty text={t('common.none')} />
        ) : (
          <div className="space-y-2">
            {freeAgents.map((driver) => (
              <OfferCard key={driver.id} driver={driver} onRun={onRun} />
            ))}
          </div>
        )}
      </Section>

      <Section title={t('market.rivals')}>
        <div className="space-y-2">
          {rivals.map((driver) => (
            <OfferCard key={driver.id} driver={driver} onRun={onRun} />
          ))}
        </div>
      </Section>
    </>
  );
}

function OfferCard({
  driver,
  onRun,
  extra,
}: {
  driver: Driver;
  onRun: Runner;
  extra?: React.ReactNode;
}) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const team = state.teams.find((x) => x.id === driver.teamId);
  const [salary, setSalary] = useState(String(driver.salaryExpectation));
  const [races, setRaces] = useState('3');
  const [open, setOpen] = useState(false);

  return (
    <div className="card-2 p-3">
      <div className="flex items-center gap-2">
        <span className="num text-base font-black" style={{ color: team?.color ?? 'var(--color-muted)' }}>
          {driver.number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{driverFullName(driver)}</div>
          <div className="text-[11px] text-muted">
            {t('common.rating')} {driver.rating} · {team?.shortName ?? t('market.freeAgents')}
          </div>
        </div>
        <button className="btn px-3 py-1.5 text-xs" onClick={() => setOpen((v) => !v)}>
          {t('market.offer')}
        </button>
      </div>

      {!driver.isPlayer && (
        <div className="mt-1.5 text-[11px] text-muted">
          {t('market.expects', { sum: formatMoney(driver.salaryExpectation) })}
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-2">
          <label className="block text-[11px] font-semibold uppercase tracking-widest text-muted">
            {t('market.salary')}
          </label>
          <input
            className="input num"
            inputMode="numeric"
            value={salary}
            onChange={(e) => setSalary(e.target.value.replace(/\D/g, ''))}
          />
          <label className="block text-[11px] font-semibold uppercase tracking-widest text-muted">
            {t('market.races')}
          </label>
          <input
            className="input num"
            inputMode="numeric"
            value={races}
            onChange={(e) => setRaces(e.target.value.replace(/\D/g, ''))}
          />
          <button
            className="btn btn-primary w-full text-xs"
            onClick={() =>
              onRun(() =>
                api.action({
                  type: 'market.offerToDriver',
                  driverId: driver.id,
                  salaryPerRace: Number(salary),
                  races: Number(races) || 3,
                }),
              )
            }
          >
            {t('market.send')}
          </button>
        </div>
      )}

      {extra && <div className="mt-2">{extra}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function DriverMarket({ onRun }: { onRun: Runner }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const me = useApp((s) => s.me)!;
  const driver = state.drivers.find((d) => d.id === me.driverId)!;
  const [teamId, setTeamId] = useState('');
  const [salary, setSalary] = useState(String(driver.contract.salaryPerRace));
  const [races, setRaces] = useState('3');

  return (
    <>
      <Section title={t('market.apply')}>
        <select className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">—</option>
          {state.teams
            .filter((x) => x.id !== driver.teamId)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>

        <label className="mb-1.5 mt-3 block text-[11px] font-semibold uppercase tracking-widest text-muted">
          {t('market.salary')}
        </label>
        <input
          className="input num"
          inputMode="numeric"
          value={salary}
          onChange={(e) => setSalary(e.target.value.replace(/\D/g, ''))}
        />

        <label className="mb-1.5 mt-3 block text-[11px] font-semibold uppercase tracking-widest text-muted">
          {t('market.races')}
        </label>
        <input
          className="input num"
          inputMode="numeric"
          value={races}
          onChange={(e) => setRaces(e.target.value.replace(/\D/g, ''))}
        />

        <button
          className="btn btn-primary mt-3 w-full"
          disabled={!teamId}
          onClick={() =>
            onRun(() =>
              api.action({
                type: 'market.applyToTeam',
                teamId,
                salaryPerRace: Number(salary),
                races: Number(races) || 3,
              }),
            )
          }
        >
          {t('market.send')}
        </button>
      </Section>

      <Section title={t('common.driver')}>
        <button
          className="btn w-full"
          disabled={!driver.teamId}
          onClick={() => onRun(() => api.action({ type: 'market.leaveTeam' }))}
        >
          {t('market.leaveTeam')}
        </button>
        <button
          className="btn btn-danger mt-2 w-full"
          disabled={driver.careerEnded}
          onClick={() => {
            if (confirm(t('market.retireConfirm'))) {
              void onRun(() => api.action({ type: 'market.retire' }));
            }
          }}
        >
          {t('market.retire')}
        </button>
      </Section>
    </>
  );
}
