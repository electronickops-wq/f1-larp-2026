import { useState } from 'react';
import {
  driverFullName,
  formatMoney,
  getPhase,
  type AdminCommand,
  type RaceResult,
} from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { Section, Empty } from '../../components/ui.js';
import { ResultsTable } from '../../components/ResultsTable.js';

type Send = (command: AdminCommand) => Promise<{ ok: boolean }>;

/**
 * Пульт ведущего на гоночный уик-энд: квалификация, старт, драматургия,
 * штрафы, утверждение протокола и мини-игра сторонних серий.
 */
export function RaceControl({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const phase = getPhase(state.phaseIndex);

  return (
    <>
      {phase.kind === 'PADDOCK' && <SeriesControl send={send} />}
      {phase.kind === 'PADDOCK' && <PressControl send={send} />}
      {phase.kind === 'QUALIFYING' && <QualiControl send={send} />}
      {phase.kind === 'RACE' && <RaceLiveControl send={send} />}
      {phase.kind === 'RACE_RESULTS' && <ResultsControl send={send} />}
      {phase.kind === 'OFFSEASON' && <MarketControl send={send} />}
      {['LOBBY', 'FINALE'].includes(phase.kind) && (
        <Section title={t('admin.race')}>
          <Empty text={t('common.unavailable')} />
        </Section>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

function QualiControl({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const quali = state.quali;

  return (
    <Section title={t('quali.title')} subtitle={quali?.status ?? '—'}>
      <div className="grid grid-cols-2 gap-2">
        <button
          className="btn btn-accent"
          disabled={quali?.status === 'RUNNING'}
          onClick={() => void send({ type: 'quali.start' })}
        >
          {t('admin.quali.start')}
        </button>
        <button
          className="btn btn-primary"
          disabled={quali?.status === 'FINISHED'}
          onClick={() => void send({ type: 'quali.finish' })}
        >
          {t('admin.quali.finish')}
        </button>
      </div>
      <p className="mt-3 text-[11px] text-muted">
        {Object.keys(quali?.best ?? {}).length} / {state.drivers.filter((d) => d.teamId).length}
      </p>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function RaceLiveControl({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const race = state.race;
  const [penaltyDriver, setPenaltyDriver] = useState('');
  const [penaltyPositions, setPenaltyPositions] = useState('3');

  if (!race) return <Empty text={t('common.waiting')} />;

  const notReady = state.teams
    .filter((x) => x.isPlayerTeam)
    .filter((x) => !race.strategies[x.id]?.ready);

  return (
    <>
      <Section title={t('phase.race')} subtitle={race.status}>
        <div className="grid grid-cols-2 gap-2">
          <button
            className="btn btn-accent"
            disabled={race.status === 'RUNNING'}
            onClick={() => void send({ type: 'race.arm' })}
          >
            {t('admin.race.arm')}
          </button>
          <button
            className="btn btn-primary"
            disabled={race.status === 'RUNNING' || race.status === 'SETUP'}
            onClick={() => void send({ type: 'race.start' })}
          >
            {t('admin.race.start')}
          </button>
        </div>

        {notReady.length > 0 && race.status === 'SETUP' && (
          <p className="mt-3 text-[11px] text-warn">
            {t('race.waitingOthers')}: {notReady.map((x) => x.shortName).join(', ')}
          </p>
        )}
      </Section>

      <Section title={t('admin.race.rainOn')}>
        <div className="grid grid-cols-2 gap-2">
          <button
            className="btn"
            disabled={race.weather === 'RAIN'}
            onClick={() => void send({ type: 'race.rain', on: true })}
          >
            {t('admin.race.rainOn')}
          </button>
          <button
            className="btn"
            disabled={race.weather === 'DRY'}
            onClick={() => void send({ type: 'race.rain', on: false })}
          >
            {t('admin.race.rainOff')}
          </button>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-2">
          <button
            className="btn text-xs"
            onClick={() => void send({ type: 'race.safetyCar', mode: 'SC' })}
          >
            {t('admin.race.sc')}
          </button>
          <button
            className="btn text-xs"
            onClick={() => void send({ type: 'race.safetyCar', mode: 'VSC' })}
          >
            {t('admin.race.vsc')}
          </button>
          <button
            className="btn text-xs"
            onClick={() => void send({ type: 'race.safetyCar', mode: 'NONE' })}
          >
            {t('admin.race.green')}
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            className="btn btn-danger"
            disabled={race.status !== 'RUNNING'}
            onClick={() => void send({ type: 'race.redFlag' })}
          >
            {t('admin.race.redFlag')}
          </button>
          <button
            className="btn"
            disabled={race.status !== 'RED_FLAG'}
            onClick={() => void send({ type: 'race.restart' })}
          >
            {t('admin.race.restart')}
          </button>
        </div>

        <button
          className="btn btn-danger mt-2 w-full"
          onClick={() => void send({ type: 'race.finish' })}
        >
          {t('admin.race.finish')}
        </button>
      </Section>

      <Section title={t('admin.race.penalty')}>
        <select
          className="input"
          value={penaltyDriver}
          onChange={(e) => setPenaltyDriver(e.target.value)}
        >
          <option value="">—</option>
          {Object.values(race.cars).map((car) => {
            const driver = state.drivers.find((d) => d.id === car.driverId);
            return (
              <option key={car.driverId} value={car.driverId}>
                P{car.position} · {driver ? driverFullName(driver) : car.driverId}
              </option>
            );
          })}
        </select>
        <div className="mt-2 flex gap-2">
          <input
            className="input num"
            inputMode="numeric"
            value={penaltyPositions}
            onChange={(e) => setPenaltyPositions(e.target.value.replace(/\D/g, ''))}
          />
          <button
            className="btn shrink-0"
            disabled={!penaltyDriver}
            onClick={() =>
              void send({
                type: 'race.penalty',
                driverId: penaltyDriver,
                positions: Number(penaltyPositions) || 1,
              })
            }
          >
            {t('common.apply')}
          </button>
        </div>
        <button
          className="btn btn-danger mt-2 w-full text-xs"
          disabled={!penaltyDriver}
          onClick={() => void send({ type: 'race.forceDnf', driverId: penaltyDriver })}
        >
          {t('admin.race.dnf')}
        </button>
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */

function ResultsControl({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const phase = getPhase(state.phaseIndex);
  const result = state.results.find((r) => r.season === phase.season && r.race === phase.race);

  return (
    <Section
      title={t('results.title')}
      subtitle={result?.approved ? t('results.approved') : t('results.pending')}
    >
      {result ? (
        <>
          {!result.approved && <ResultsReorder result={result} send={send} />}
          {result.approved && <ResultsTable result={result} />}
          <button
            className="btn btn-primary mt-4 w-full"
            disabled={result.approved}
            onClick={() => void send({ type: 'results.approve' })}
          >
            {t('results.approve')}
          </button>
        </>
      ) : (
        <Empty text={t('common.waiting')} />
      )}
    </Section>
  );
}

/**
 * Протокол с возможностью переставить пилота до утверждения.
 * Нужен как страховка: если движок ошибётся, ведущий поправит порядок руками,
 * а не будет объяснять гостям, почему победил не тот.
 */
function ResultsReorder({ result, send }: { result: RaceResult; send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;

  return (
    <div className="space-y-1">
      {result.manuallyEdited && (
        <p className="mb-2 text-[11px] text-warn">{t('results.edited')}</p>
      )}
      {result.entries.map((entry, index) => {
        const driver = state.drivers.find((d) => d.id === entry.driverId);
        const team = state.teams.find((tm) => tm.id === entry.teamId);
        return (
          <div
            key={entry.driverId}
            className="card-2 flex items-center gap-2 px-2 py-1.5"
            style={{ borderLeft: `3px solid ${team?.color ?? 'var(--color-line)'}` }}
          >
            <span className="num w-6 shrink-0 text-center text-sm font-bold">{entry.position}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold">
                {driver ? driverFullName(driver) : entry.driverId}
              </div>
              <div className="text-[10px] text-muted">
                {entry.status === 'DNF' ? t('results.dnf') : `+${(entry.gapMs / 1000).toFixed(1)}`}
                {entry.points > 0 && ` · ${entry.points}`}
              </div>
            </div>
            <button
              className="btn shrink-0 px-2 py-1 text-[11px]"
              disabled={index === 0}
              onClick={() => void send({ type: 'results.move', driverId: entry.driverId, delta: -1 })}
            >
              ↑
            </button>
            <button
              className="btn shrink-0 px-2 py-1 text-[11px]"
              disabled={index === result.entries.length - 1}
              onClick={() => void send({ type: 'results.move', driverId: entry.driverId, delta: 1 })}
            >
              ↓
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function SeriesControl({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const series = state.series;
  if (!series) return null;

  const entered = Object.keys(series.entrants).length;

  return (
    <Section
      title={t(`paddock.series.${series.id}`)}
      subtitle={`${series.status} · ${entered}`}
    >
      <div className="grid grid-cols-3 gap-2">
        <button
          className="btn btn-accent text-xs"
          disabled={series.status !== 'OPEN' || entered === 0}
          onClick={() => void send({ type: 'series.start', series: series.id })}
        >
          {t('admin.series.start')}
        </button>
        <button
          className="btn text-xs"
          disabled={series.status === 'OPEN' || series.status === 'FINISHED'}
          onClick={() => void send({ type: 'series.nextRound' })}
        >
          {t('admin.series.next')}
        </button>
        <button
          className="btn text-xs"
          disabled={series.status === 'FINISHED'}
          onClick={() => void send({ type: 'series.finish' })}
        >
          {t('admin.series.finish')}
        </button>
      </div>

      {series.standings.length > 0 && (
        <div className="mt-3 space-y-1">
          {series.standings.map((row) => {
            const driver = state.drivers.find((d) => d.id === row.driverId);
            return (
              <div
                key={row.driverId}
                className="flex justify-between rounded bg-surface2 px-2.5 py-1.5 text-sm"
              >
                <span>
                  {row.position}. {driver?.lastName}
                </span>
                <span className="num">{row.total}</span>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function PressControl({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const [driverId, setDriverId] = useState('');
  const [reputation, setReputation] = useState('8');
  const [money, setMoney] = useState('3000000');

  const playerDrivers = state.drivers.filter((d) => d.isPlayer && !d.careerEnded);

  return (
    <Section title={t('admin.press.title')}>
      <select className="input" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
        <option value="">—</option>
        {playerDrivers.map((d) => (
          <option key={d.id} value={d.id}>
            {driverFullName(d)}
          </option>
        ))}
      </select>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input
          className="input num"
          inputMode="numeric"
          value={reputation}
          onChange={(e) => setReputation(e.target.value.replace(/[^\d-]/g, ''))}
        />
        <input
          className="input num"
          inputMode="numeric"
          value={money}
          onChange={(e) => setMoney(e.target.value.replace(/\D/g, ''))}
        />
      </div>
      <p className="mt-1 text-[11px] text-muted">
        {t('common.reputation')} · {formatMoney(Number(money) || 0)}
      </p>
      <button
        className="btn btn-primary mt-2 w-full"
        disabled={!driverId}
        onClick={() =>
          void send({
            type: 'press.reward',
            driverId,
            reputation: Number(reputation) || 0,
            money: Number(money) || 0,
          })
        }
      >
        {t('admin.press.reward')}
      </button>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function MarketControl({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const open = state.market?.open ?? false;

  return (
    <Section title={t('market.title')} subtitle={open ? '●' : '○'}>
      <div className="grid grid-cols-2 gap-2">
        <button
          className="btn btn-accent"
          disabled={open}
          onClick={() => void send({ type: 'market.open', open: true })}
        >
          {t('admin.timerStart')}
        </button>
        <button
          className="btn"
          disabled={!open}
          onClick={() => void send({ type: 'market.open', open: false })}
        >
          {t('admin.timerPause')}
        </button>
      </div>
      <div className="mt-3 space-y-1.5">
        {state.teams.map((team) => {
          const drivers = state.drivers.filter((d) => d.teamId === team.id && !d.careerEnded);
          return (
            <div key={team.id} className="flex items-center gap-2 rounded bg-surface2 px-2.5 py-1.5">
              <span className="h-4 w-1 rounded" style={{ background: team.color }} />
              <span className="flex-1 text-xs font-semibold">{team.shortName}</span>
              <span className={`text-[11px] ${drivers.length === 2 ? 'text-muted' : 'text-warn'}`}>
                {drivers.map((d) => d.lastName).join(', ') || '—'}
              </span>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
