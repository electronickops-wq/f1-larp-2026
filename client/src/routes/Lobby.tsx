import { motion } from 'framer-motion';
import { driverFullName } from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';

export function Lobby() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  if (!state || !me) return null;

  // Мест заготовлено больше, чем гостей: в лобби показываем только занятые.
  const seats = state.players.filter((p) => p.role !== 'admin');
  const players = seats.filter((p) => p.claimed);
  const connectedCount = players.filter((p) => p.connected).length;
  const myTeam = state.teams.find((tm) => tm.id === me.teamId);
  const myDriver = state.drivers.find((d) => d.id === me.driverId);
  const teammate = myTeam
    ? state.drivers.find((d) => d.teamId === myTeam.id && d.id !== me.driverId)
    : undefined;

  return (
    <div className="px-4 py-5">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="card overflow-hidden"
      >
        <div
          className="h-1.5 w-full"
          style={{ background: myTeam?.color ?? 'var(--color-brand)' }}
        />
        <div className="p-5">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-muted">
            {t('lobby.yourRole')}
          </div>
          <div className="display mt-1 text-2xl">{t(`role.${me.role}`)}</div>

          {myTeam && (
            <div className="mt-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                {t('lobby.yourTeam')}
              </div>
              <div className="mt-0.5 text-lg font-bold">{myTeam.name}</div>
            </div>
          )}

          {myDriver && (
            <div className="mt-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                {t('lobby.yourDriver')}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="num text-2xl font-black" style={{ color: myTeam?.color }}>
                  {myDriver.number}
                </span>
                <span className="text-lg font-bold">{driverFullName(myDriver)}</span>
              </div>
            </div>
          )}

          {teammate && (
            <div className="mt-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                {t('lobby.teammate')}
              </div>
              <div className="mt-0.5 text-base">
                {driverFullName(teammate)}
                {!teammate.isPlayer && (
                  <span className="ml-2 rounded bg-surface2 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted">
                    AI · {teammate.rating}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>

      <div className="mt-6">
        <h2 className="display text-sm text-muted">{t('lobby.title')}</h2>
        <p className="mt-1 text-xs text-muted">{t('lobby.subtitle')}</p>
        <p className="mt-2 text-sm font-semibold">
          {t('lobby.connectedCount', { n: players.length, online: connectedCount })}
        </p>
        <p className="text-[11px] text-muted">
          {t('lobby.freeSeats', { n: seats.length - players.length })}
        </p>

        <div className="mt-3 grid gap-2">
          {players.length === 0 && (
            <p className="py-4 text-center text-sm text-muted">{t('lobby.noPlayers')}</p>
          )}
          {players.map((p) => {
            const team = state.teams.find((tm) => tm.id === p.teamId);
            return (
              <div
                key={p.id}
                className="card-2 flex items-center gap-3 px-3 py-2.5"
                style={{ borderLeft: `3px solid ${team?.color ?? 'var(--color-line)'}` }}
              >
                <span
                  className={`size-2 shrink-0 rounded-full ${p.connected ? 'bg-good' : 'bg-line'}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{p.name}</div>
                  <div className="text-[11px] text-muted">{t(`role.${p.role}`)}</div>
                </div>
                {p.id === me.id && (
                  <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent">
                    {t('common.you')}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
