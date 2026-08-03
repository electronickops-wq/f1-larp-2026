import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  constructorStandings,
  driverStandings,
  driverFullName,
  effectiveSeason,
  getPhase,
  getTrack,
  type NewsItem,
} from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT, useLang } from '../lib/i18n.js';
import { api } from '../lib/socket.js';
import { useWakeLock } from '../lib/wakeLock.js';
import { ScreenQuali } from './screen/ScreenQuali.js';
import { ScreenRace } from './screen/ScreenRace.js';
import { ScreenResults } from './screen/ScreenResults.js';

const NEWS_ROTATE_MS = 9000;

/** Экран для проектора: подключается автоматически, кода не спрашивает. */
export function Screen() {
  const state = useApp((s) => s.state);
  const connected = useApp((s) => s.connected);

  // Проектор гореть должен весь вечер: заставка посреди подиума всё испортит.
  useWakeLock(true);

  useEffect(() => {
    if (connected) void api.auth('SCREEN');
  }, [connected]);

  if (!state) {
    return (
      <div className="screen-root flex items-center justify-center">
        <div className="display text-4xl text-muted">FORMULA 1 · 2026</div>
      </div>
    );
  }

  const phase = getPhase(state.phaseIndex);

  // В квалификации и гонке экран отдаётся целиком под спортивную картинку.
  const fullBleed = phase.kind === 'QUALIFYING' || phase.kind === 'RACE' || phase.kind === 'RACE_RESULTS';

  return (
    <div className="screen-root flex flex-col">
      <ScreenHeader />
      <main className="flex min-h-0 flex-1 gap-6 px-10 py-6">
        {phase.kind === 'QUALIFYING' && <ScreenQuali />}
        {phase.kind === 'RACE' && <ScreenRace />}
        {phase.kind === 'RACE_RESULTS' && <ScreenResults />}
        {!fullBleed && (
          <>
            {phase.kind === 'LOBBY' ? <LobbyBoard /> : <NewsBoard />}
            <StandingsPanel />
          </>
        )}
      </main>
      {!fullBleed && <Ticker />}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ScreenHeader() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const phase = getPhase(state.phaseIndex);
  const trackId =
    phase.season > 0 ? state.calendar[phase.season - 1]?.[phase.race - 1] : undefined;
  const track = trackId ? getTrack(trackId) : null;

  return (
    <header className="flex items-center gap-6 border-b border-line/70 px-10 py-5">
      <div className="flex items-baseline gap-3">
        <span className="display text-4xl leading-none text-brand">F1</span>
        <span className="display text-4xl leading-none">2026</span>
      </div>
      <div className="h-8 w-px bg-line" />
      <div className="display text-2xl text-muted">{t(phase.titleKey)}</div>
      {track && (
        <div className="display text-2xl">
          {track.name} <span className="text-muted">· {track.country}</span>
        </div>
      )}
      <div className="ml-auto flex items-center gap-3">
        <span className="live-dot size-3 rounded-full bg-brand" />
        <span className="display text-xl tracking-[0.2em]">{t('screen.live')}</span>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */

function LobbyBoard() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  // На проектор идут только занятые места — свободные играет ИИ и показывать их незачем.
  const players = state.players.filter((p) => p.role !== 'admin' && p.claimed);

  return (
    <div className="flex min-w-0 flex-1 flex-col justify-center">
      <div className="display text-6xl leading-none">{t('lobby.title')}</div>
      <p className="mt-4 text-2xl text-muted">{t('lobby.subtitle')}</p>
      <div className="mt-10 grid grid-cols-3 gap-4">
        {players.map((p) => {
          const team = state.teams.find((x) => x.id === p.teamId);
          return (
            <div
              key={p.id}
              className="card flex items-center gap-4 px-5 py-4"
              style={{ borderLeft: `5px solid ${team?.color ?? 'var(--color-line)'}` }}
            >
              <span
                className={`size-3.5 shrink-0 rounded-full ${p.connected ? 'bg-good' : 'bg-line'}`}
              />
              <div className="min-w-0">
                <div className="truncate text-xl font-bold">{p.name}</div>
                <div className="text-sm text-muted">{t(`role.${p.role}`)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function NewsBoard() {
  const t = useT();
  const lang = useLang();
  const state = useApp((s) => s.state)!;
  const [index, setIndex] = useState(0);

  const items = useMemo(() => state.news.slice(0, 12), [state.news]);

  useEffect(() => {
    if (items.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % items.length), NEWS_ROTATE_MS);
    return () => clearInterval(id);
  }, [items.length]);

  useEffect(() => {
    // Свежая новость всегда выходит первой.
    setIndex(0);
  }, [items[0]?.id]);

  if (state.screenMessage) {
    return (
      <div className="flex min-w-0 flex-1 items-center">
        <div className="display text-6xl leading-tight">{state.screenMessage}</div>
      </div>
    );
  }

  const item: NewsItem | undefined = items[index];
  if (!item) {
    return (
      <div className="flex min-w-0 flex-1 items-center justify-center">
        <div className="display text-4xl text-muted">{t('screen.paddock')}</div>
      </div>
    );
  }

  const team = state.teams.find((x) => x.id === item.teamId);
  const driver = state.drivers.find((d) => d.id === item.driverId);
  const toneColor =
    item.tone === 'negative'
      ? 'var(--color-bad)'
      : item.tone === 'positive'
        ? 'var(--color-good)'
        : 'var(--color-accent)';

  return (
    <div className="flex min-w-0 flex-1 flex-col justify-center">
      <AnimatePresence mode="wait">
        <motion.article
          key={item.id}
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -30 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="relative"
        >
          <div
            className="absolute -left-10 top-0 h-full w-2 rounded-r"
            style={{ background: team?.color ?? toneColor }}
          />

          <div className="flex items-center gap-4">
            <span
              className="display rounded px-3 py-1 text-lg tracking-[0.18em] text-black"
              style={{ background: toneColor }}
            >
              {t('screen.breaking')}
            </span>
            <span className="display text-xl tracking-[0.2em] text-muted">{item.outlet}</span>
            <span className="text-lg text-muted">
              {new Date(item.ts).toLocaleTimeString(lang === 'ru' ? 'ru-RU' : 'en-GB', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>

          <h1 className="mt-6 text-[64px] font-black leading-[0.98] tracking-tight">
            {item.headline[lang]}
          </h1>

          <p className="mt-6 max-w-4xl text-2xl leading-relaxed text-muted">{item.body[lang]}</p>

          {(team || driver) && (
            <div className="mt-8 flex items-center gap-4 text-xl">
              {team && (
                <span
                  className="display rounded px-3 py-1"
                  style={{ background: team.color, color: '#08090d' }}
                >
                  {team.shortName}
                </span>
              )}
              {driver && <span className="font-bold">{driverFullName(driver)}</span>}
            </div>
          )}
        </motion.article>
      </AnimatePresence>

      <div className="mt-10 flex gap-1.5">
        {items.map((n, i) => (
          <div
            key={n.id}
            className="h-1 flex-1 rounded-full transition-colors"
            style={{ background: i === index ? 'var(--color-text)' : 'var(--color-line)' }}
          />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function StandingsPanel() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const season = effectiveSeason(state.phaseIndex);

  const drivers = useMemo(() => driverStandings(state, season).slice(0, 10), [state, season]);
  const constructors = useMemo(() => constructorStandings(state, season), [state, season]);

  return (
    <aside className="flex w-[420px] shrink-0 flex-col gap-4">
      <div className="card min-h-0 flex-1 overflow-hidden">
        <div className="border-b border-line px-4 py-2.5">
          <div className="display text-sm tracking-[0.16em] text-muted">
            {t('screen.standings.drivers')} · S{season}
          </div>
        </div>
        <div className="overflow-hidden">
          {drivers.map((row, i) => {
            const driver = state.drivers.find((d) => d.id === row.id);
            const team = state.teams.find((x) => x.id === driver?.teamId);
            if (!driver) return null;
            return (
              <motion.div
                key={row.id}
                layout
                transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                className="flex items-center gap-3 border-b border-line/50 px-4 py-2 last:border-0"
              >
                <span className="num w-6 text-right text-lg font-bold text-muted">{i + 1}</span>
                <span
                  className="h-6 w-1 rounded"
                  style={{ background: team?.color ?? 'var(--color-line)' }}
                />
                <span className="min-w-0 flex-1 truncate text-lg font-semibold">
                  {driver.lastName}
                </span>
                <span className="num text-lg font-bold">{row.points}</span>
              </motion.div>
            );
          })}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-line px-4 py-2.5">
          <div className="display text-sm tracking-[0.16em] text-muted">
            {t('screen.standings.constructors')}
          </div>
        </div>
        <div>
          {constructors.slice(0, 6).map((row, i) => {
            const team = state.teams.find((x) => x.id === row.id);
            if (!team) return null;
            return (
              <motion.div
                key={row.id}
                layout
                transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                className="flex items-center gap-3 border-b border-line/50 px-4 py-2 last:border-0"
              >
                <span className="num w-6 text-right text-base font-bold text-muted">{i + 1}</span>
                <span className="h-5 w-1 rounded" style={{ background: team.color }} />
                <span className="min-w-0 flex-1 truncate text-base font-semibold">
                  {team.shortName}
                </span>
                <span className="num text-base font-bold">{row.points}</span>
              </motion.div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ */

function Ticker() {
  const lang = useLang();
  const state = useApp((s) => s.state)!;
  const headlines = state.news.slice(0, 16).map((n) => n.headline[lang]);
  if (!headlines.length) return null;
  const line = headlines.join('   ///   ');

  return (
    <footer className="border-t border-line/70 bg-surface/60 py-3">
      <div className="flex overflow-hidden">
        <div className="marquee-track text-xl font-semibold tracking-tight text-muted">
          <span className="px-6">{line}</span>
          <span className="px-6">{line}</span>
        </div>
      </div>
    </footer>
  );
}
