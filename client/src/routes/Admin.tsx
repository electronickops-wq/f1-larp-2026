import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  PHASES,
  driverFullName,
  formatCountdown,
  formatMoney,
  getPhase,
  type AdminCommand,
  type Player,
} from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { api } from '../lib/socket.js';
import { usePhaseRemaining } from '../components/PhaseHeader.js';
import { LangSwitch } from '../components/LangSwitch.js';
import { Section, Empty } from '../components/ui.js';
import { RaceControl } from './admin/RaceControl.js';

type Tab = 'phase' | 'race' | 'pending' | 'players' | 'debug' | 'codes';

const TABS: { id: Tab; labelKey: string }[] = [
  { id: 'phase', labelKey: 'admin.phase' },
  { id: 'race', labelKey: 'admin.race' },
  { id: 'pending', labelKey: 'admin.pending' },
  { id: 'players', labelKey: 'admin.players' },
  { id: 'debug', labelKey: 'admin.debug' },
  { id: 'codes', labelKey: 'admin.codes' },
];

export function Admin() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('phase');
  const state = useApp((s) => s.state);
  const pushToast = useApp((s) => s.pushToast);

  if (!state) return null;

  const send = async (command: AdminCommand) => {
    const ack = await api.admin(command);
    pushToast({
      messageKey: ack.ok ? (ack.messageKey ?? 'common.saved') : (ack.errorKey ?? 'common.error'),
      tone: ack.ok ? 'success' : 'error',
    });
    return ack;
  };

  return (
    <div className="min-h-dvh pb-8">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-3">
          <div>
            <div className="display text-base">{t('admin.title')}</div>
            <div className="text-[11px] text-muted">
              {getPhase(state.phaseIndex).index + 1} / {PHASES.length} ·{' '}
              {t(getPhase(state.phaseIndex).titleKey)}
            </div>
          </div>
          <LangSwitch compact />
        </div>
        <nav className="flex overflow-x-auto border-t border-line">
          {TABS.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`shrink-0 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
                tab === item.id
                  ? 'border-b-2 border-brand text-text'
                  : 'border-b-2 border-transparent text-muted'
              }`}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </nav>
      </header>

      <div className="space-y-4 px-4 py-4">
        {tab === 'phase' && <PhaseTab send={send} />}
        {tab === 'race' && <RaceControl send={send} />}
        {tab === 'pending' && <PendingTab send={send} />}
        {tab === 'players' && <PlayersTab send={send} />}
        {tab === 'debug' && <DebugTab send={send} />}
        {tab === 'codes' && <CodesTab send={send} />}
      </div>
    </div>
  );
}

type Send = (command: AdminCommand) => Promise<{ ok: boolean }>;

/* ------------------------------------------------------------------ */

function PhaseTab({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const remaining = usePhaseRemaining();
  const phase = getPhase(state.phaseIndex);

  return (
    <>
      <Section title={t('admin.phase')} subtitle={t(phase.titleKey)}>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={() => void send({ type: 'phase.prev' })}>
            ← {t('admin.prevPhase')}
          </button>
          <button className="btn btn-primary" onClick={() => void send({ type: 'phase.next' })}>
            {t('admin.nextPhase')} →
          </button>
        </div>

        <label className="mb-1.5 mt-4 block text-[11px] font-semibold uppercase tracking-widest text-muted">
          {t('admin.jumpPhase')}
        </label>
        <select
          className="input"
          value={state.phaseIndex}
          onChange={(e) => void send({ type: 'phase.jump', index: Number(e.target.value) })}
        >
          {PHASES.map((p) => (
            <option key={p.index} value={p.index}>
              {p.index + 1}. {t(p.titleKey)}
              {p.season ? ` · S${p.season} R${p.race}` : ''}
            </option>
          ))}
        </select>
      </Section>

      <Section title={t('admin.timer')}>
        <div className="num mb-3 text-center text-4xl font-black tabular-nums">
          {formatCountdown(remaining)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button className="btn btn-accent" onClick={() => void send({ type: 'timer.start' })}>
            {t('admin.timerStart')}
          </button>
          <button className="btn" onClick={() => void send({ type: 'timer.pause' })}>
            {t('admin.timerPause')}
          </button>
          <button className="btn" onClick={() => void send({ type: 'timer.reset' })}>
            {t('admin.timerReset')}
          </button>
        </div>
      </Section>

      <ScreenMessage send={send} />
      <SnapshotSection send={send} />
    </>
  );
}

function ScreenMessage({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const [text, setText] = useState(state.screenMessage ?? '');

  return (
    <Section title={t('admin.screenMessage')}>
      <textarea
        className="input min-h-20 resize-y"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          className="btn btn-primary"
          onClick={() => void send({ type: 'screen.message', text: text.trim() || null })}
        >
          {t('common.apply')}
        </button>
        <button
          className="btn"
          onClick={() => {
            setText('');
            void send({ type: 'screen.message', text: null });
          }}
        >
          {t('common.close')}
        </button>
      </div>
    </Section>
  );
}

function SnapshotSection({ send }: { send: Send }) {
  const t = useT();
  const [files, setFiles] = useState<{ file: string; mtime: number }[]>([]);

  const refresh = async () => {
    const ack = await api.admin<{ files: { file: string; mtime: number }[] }>({
      type: 'snapshot.list',
    });
    if (ack.ok && ack.data) setFiles(ack.data.files);
  };

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <Section title={t('admin.snapshot')}>
      <button
        className="btn btn-accent w-full"
        onClick={async () => {
          await send({ type: 'snapshot.save' });
          await refresh();
        }}
      >
        {t('common.saved')}
      </button>
      <div className="mt-3 space-y-1.5">
        {files.slice(0, 8).map((f) => (
          <button
            key={f.file}
            className="w-full rounded-lg bg-surface2 px-3 py-2 text-left text-[11px] text-muted hover:text-text"
            onClick={() => void send({ type: 'snapshot.load', file: f.file })}
          >
            {f.file}
          </button>
        ))}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function PendingTab({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const queue = state.pending.filter((p) => p.status === 'PENDING');

  if (!queue.length) {
    return (
      <Section title={t('admin.pending')}>
        <Empty text={t('admin.noPending')} />
      </Section>
    );
  }

  return (
    <>
      {queue.map((p) => {
        const from = state.teams.find((x) => x.id === p.fromTeamId);
        const target = state.teams.find((x) => x.id === (p.targetTeamId ?? p.accusedTeamId));
        return (
          <Section
            key={p.id}
            title={t(`paddock.covert.${p.kind.toLowerCase()}`)}
            subtitle={new Date(p.ts).toLocaleTimeString()}
            accent={from?.color}
          >
            <div className="mb-3 text-sm">
              <div className="font-semibold">{from?.name}</div>
              <div className="text-muted">→ {target?.name ?? '—'}</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                className="btn btn-accent"
                onClick={() => void send({ type: 'pending.resolve', id: p.id, success: true })}
              >
                {t('admin.resolveSuccess')}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => void send({ type: 'pending.resolve', id: p.id, success: false })}
              >
                {t('admin.resolveFail')}
              </button>
            </div>
          </Section>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Занятые места. Ведущий видит, кто реально в игре, и может освободить место,
 * если человек ушёл, либо занять его вручную, не дожидаясь входа по коду.
 */
function PlayersTab({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const claimed = state.players.filter((p) => p.claimed && p.role !== 'admin');

  return (
    <>
      <Section
        title={t('admin.players')}
        subtitle={t('lobby.connectedCount', {
          n: claimed.length,
          online: claimed.filter((p) => p.connected).length,
        })}
      >
        {claimed.length === 0 ? (
          <Empty text={t('lobby.noPlayers')} />
        ) : (
          <div className="space-y-2">
            {claimed.map((p) => {
              const team = state.teams.find((x) => x.id === p.teamId);
              return (
                <div
                  key={p.id}
                  className="card-2 flex items-center gap-3 px-3 py-2.5"
                  style={{ borderLeft: `3px solid ${team?.color ?? 'var(--color-line)'}` }}
                >
                  <span className={`size-2 rounded-full ${p.connected ? 'bg-good' : 'bg-line'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{p.name}</div>
                    <div className="text-[11px] text-muted">
                      {t(`role.${p.role}`)} · {p.lang.toUpperCase()}
                    </div>
                  </div>
                  <button
                    className="btn btn-danger px-2.5 py-1.5 text-[11px]"
                    onClick={() => void send({ type: 'seat.release', playerId: p.id })}
                  >
                    {t('admin.seat.release')}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title={t('admin.seat.balance')}>
        <p className="mb-3 text-[11px] leading-snug text-muted">{t('admin.seat.balanceHint')}</p>
        <button className="btn btn-accent w-full" onClick={() => void send({ type: 'seat.balance' })}>
          {t('admin.seat.balance')}
        </button>
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */

function DebugTab({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const [teamId, setTeamId] = useState(state.teams[0]?.id ?? '');
  const [driverId, setDriverId] = useState(state.drivers[0]?.id ?? '');

  const team = state.teams.find((x) => x.id === teamId);
  const driver = state.drivers.find((d) => d.id === driverId);

  return (
    <>
      <Section title={t('common.team')}>
        <select className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          {state.teams.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        {team && (
          <div className="mt-3 space-y-2">
            <NumberField
              label={t('common.money')}
              value={team.money}
              hint={formatMoney(team.money)}
              onCommit={(v) => void send({ type: 'debug.patchTeam', teamId, patch: { money: v } })}
            />
            <NumberField
              label={t('common.reputation')}
              value={team.reputation}
              onCommit={(v) =>
                void send({ type: 'debug.patchTeam', teamId, patch: { reputation: v } })
              }
            />
            <NumberField
              label="baseCarLevel"
              value={team.baseCarLevel}
              onCommit={(v) =>
                void send({ type: 'debug.patchTeam', teamId, patch: { baseCarLevel: v } })
              }
            />
          </div>
        )}
      </Section>

      <Section title={t('common.driver')}>
        <select className="input" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
          {state.drivers.map((d) => (
            <option key={d.id} value={d.id}>
              {driverFullName(d)}
            </option>
          ))}
        </select>
        {driver && (
          <div className="mt-3 space-y-2">
            <NumberField
              label={t('common.rating')}
              value={driver.rating}
              onCommit={(v) =>
                void send({ type: 'debug.patchDriver', driverId, patch: { rating: v } })
              }
            />
            <NumberField
              label={t('common.money')}
              value={driver.money}
              hint={formatMoney(driver.money)}
              onCommit={(v) =>
                void send({ type: 'debug.patchDriver', driverId, patch: { money: v } })
              }
            />
            <NumberField
              label={t('common.reputation')}
              value={driver.reputation}
              onCommit={(v) =>
                void send({ type: 'debug.patchDriver', driverId, patch: { reputation: v } })
              }
            />
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-widest text-muted">
                {t('common.team')}
              </label>
              <select
                className="input"
                value={driver.teamId ?? ''}
                onChange={(e) =>
                  void send({
                    type: 'debug.reseat',
                    driverId,
                    teamId: e.target.value || null,
                  })
                }
              >
                <option value="">— {t('nav.market')} —</option>
                {state.teams.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </Section>

      <ConfigSection send={send} />

      <Section title="Reset">
        <button
          className="btn btn-danger w-full"
          onClick={() => {
            if (confirm('Сбросить всю игру?')) void send({ type: 'game.reset' });
          }}
        >
          game.reset
        </button>
      </Section>
    </>
  );
}

/**
 * Тайминги на ходу. Прогонять репетицию на боевых числах невозможно — одна гонка
 * это десять кругов по минуте, — поэтому здесь же лежит переключатель тестового
 * режима, ужимающий уик-энд до нескольких минут.
 */
function ConfigSection({ send }: { send: Send }) {
  const t = useT();
  const config = useApp((s) => s.state!.config);

  const patch = (p: Record<string, number>) => void send({ type: 'debug.patchConfig', patch: p });

  const testing = config.totalLaps <= 4;

  return (
    <Section title={t('admin.timings')} subtitle={t('admin.timingsHint')}>
      <div className="space-y-2">
        <NumberField
          label={t('admin.cfg.totalLaps')}
          value={config.totalLaps}
          onCommit={(v) => patch({ totalLaps: Math.max(1, v) })}
        />
        <NumberField
          label={t('admin.cfg.lapSeconds')}
          value={Math.round(config.lapDurationMs / 1000)}
          onCommit={(v) => patch({ lapDurationMs: Math.max(5, v) * 1000 })}
        />
        <NumberField
          label={t('admin.cfg.paddockMinutes')}
          value={Math.round(config.paddockDurationMs / 60_000)}
          onCommit={(v) => patch({ paddockDurationMs: Math.max(1, v) * 60_000 })}
        />
        <NumberField
          label={t('admin.cfg.qteMin')}
          value={Math.round(config.qteIntervalMinMs / 1000)}
          onCommit={(v) => patch({ qteIntervalMinMs: Math.max(1, v) * 1000 })}
        />
        <NumberField
          label={t('admin.cfg.qteMax')}
          value={Math.round(config.qteIntervalMaxMs / 1000)}
          onCommit={(v) => patch({ qteIntervalMaxMs: Math.max(2, v) * 1000 })}
        />
      </div>

      <button
        className={`btn mt-3 w-full ${testing ? 'btn-danger' : 'btn-accent'}`}
        onClick={() =>
          patch(
            testing
              ? {
                  totalLaps: 10,
                  lapDurationMs: 60_000,
                  paddockDurationMs: 10 * 60_000,
                  qteIntervalMinMs: 5_000,
                  qteIntervalMaxMs: 8_000,
                }
              : {
                  totalLaps: 3,
                  lapDurationMs: 15_000,
                  paddockDurationMs: 3 * 60_000,
                  qteIntervalMinMs: 2_000,
                  qteIntervalMaxMs: 4_000,
                },
          )
        }
      >
        {testing ? t('admin.cfg.toBattle') : t('admin.cfg.toTesting')}
      </button>
    </Section>
  );
}

function NumberField({
  label,
  value,
  hint,
  onCommit,
}: {
  label: string;
  value: number;
  hint?: string;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  return (
    <div>
      <label className="mb-1 flex items-baseline justify-between text-[11px] font-semibold uppercase tracking-widest text-muted">
        <span>{label}</span>
        {hint && <span className="normal-case tracking-normal">{hint}</span>}
      </label>
      <div className="flex gap-2">
        <input
          className="input num"
          inputMode="numeric"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button className="btn shrink-0 px-3" onClick={() => onCommit(Number(draft))}>
          ✓
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Все коды разом, сгруппированные по командам — эту вкладку удобно распечатать.
 * Здесь же видно, какое место уже занято живым игроком, а какое ведёт ИИ.
 */
function CodesTab({ send }: { send: Send }) {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const origin = window.location.origin;

  const admin = state.players.find((p) => p.role === 'admin');
  const freeAgentSeats = state.players.filter(
    (p) => p.role === 'driver' && !state.drivers.find((d) => d.id === p.driverId)?.teamId,
  );

  return (
    <>
      <Section title={t('admin.codes')} subtitle={origin}>
        <div className="mb-4 flex flex-col items-center gap-2 rounded-xl bg-white p-4">
          <QRCodeSVG value={origin} size={148} />
          <div className="text-xs font-semibold text-black">{origin}</div>
        </div>
        <p className="mb-2 text-[11px] leading-snug text-muted">{t('admin.codes.hint')}</p>
        <p className="text-[11px] text-muted">
          Ноутбук с проектором — код <span className="num font-bold">SCREEN</span> или адрес{' '}
          <span className="num font-bold">/screen</span>.
        </p>

        {admin && (
          <div className="mt-4">
            <SeatRow seat={admin} send={send} />
          </div>
        )}
      </Section>

      {state.teams.map((team) => {
        const director = state.players.find((p) => p.id === team.directorPlayerId);
        const driverSeats = state.players.filter((p) =>
          state.drivers.some((d) => d.id === p.driverId && d.teamId === team.id),
        );
        return (
          <Section key={team.id} title={team.name} accent={team.color}>
            <div className="space-y-2">
              {director && <SeatRow seat={director} send={send} />}
              {driverSeats.map((seat) => (
                <SeatRow key={seat.id} seat={seat} send={send} />
              ))}
            </div>
          </Section>
        );
      })}

      {freeAgentSeats.length > 0 && (
        <Section title={t('admin.codes.freeAgents')}>
          <div className="space-y-2">
            {freeAgentSeats.map((seat) => (
              <SeatRow key={seat.id} seat={seat} send={send} />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function SeatRow({ seat, send }: { seat: Player; send: Send }) {
  const t = useT();
  const isAdmin = seat.role === 'admin';

  return (
    <div className="card-2 flex items-center gap-2 px-3 py-2.5">
      <span
        className={`size-2 shrink-0 rounded-full ${
          seat.connected ? 'bg-good' : seat.claimed ? 'bg-warn' : 'bg-line'
        }`}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{seat.name}</div>
        <div className="text-[11px] text-muted">
          {t(`role.${seat.role}`)} ·{' '}
          {seat.claimed ? t('admin.seat.taken') : t('admin.seat.free')}
        </div>
      </div>
      <div className="num shrink-0 rounded bg-bg px-2 py-1 text-sm font-bold tracking-widest">
        {seat.code || '••••'}
      </div>
      {!isAdmin && (
        <button
          className={`btn shrink-0 px-2 py-1.5 text-[11px] ${seat.claimed ? 'btn-danger' : ''}`}
          onClick={() =>
            void send({
              type: seat.claimed ? 'seat.release' : 'seat.claim',
              playerId: seat.id,
            })
          }
        >
          {seat.claimed ? t('admin.seat.release') : t('admin.seat.claim')}
        </button>
      )}
    </div>
  );
}
