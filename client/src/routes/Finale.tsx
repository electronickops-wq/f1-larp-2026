import {
  constructorStandings,
  driverStandings,
  driverFullName,
  formatMoney,
  totalPoints,
} from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { Section, StatStrip } from '../components/ui.js';

/**
 * Финал. Цели игроков живут вне приложения — их подводит ведущий,
 * поэтому здесь только сухие цифры, на которые он будет ссылаться.
 */
export function Finale() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  if (!state || !me) return null;

  const driver = state.drivers.find((d) => d.id === me.driverId);
  const team = state.teams.find((x) => x.id === me.teamId);

  return (
    <div className="space-y-4 px-4 py-4">
      <Section title={t('finale.title')} subtitle={t('finale.subtitle')} accent={team?.color}>
        {driver ? (
          <>
            <StatStrip money={driver.money} reputation={driver.reputation} color={team?.color} />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Fact label={t('common.points')} value={totalPoints(state, driver.id)} />
              <Fact label={t('finale.assets')} value={driver.properties.length} />
            </div>
          </>
        ) : team ? (
          <StatStrip money={team.money} reputation={team.reputation} color={team.color} />
        ) : null}
      </Section>

      {[1, 2].map((season) => (
        <Section key={season} title={`${t('screen.standings.drivers')} · S${season}`}>
          <div className="space-y-1">
            {driverStandings(state, season)
              .slice(0, 12)
              .map((row, index) => {
                const d = state.drivers.find((x) => x.id === row.id);
                const tm = state.teams.find((x) => x.id === d?.teamId);
                if (!d) return null;
                return (
                  <div
                    key={row.id}
                    className="flex items-center gap-2.5 rounded-lg bg-surface2 px-2.5 py-1.5"
                  >
                    <span className="num w-5 text-right text-sm font-bold text-muted">
                      {index + 1}
                    </span>
                    <span
                      className="h-4 w-1 rounded"
                      style={{ background: tm?.color ?? 'var(--color-line)' }}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">{driverFullName(d)}</span>
                    <span className="num text-sm font-bold">{row.points}</span>
                  </div>
                );
              })}
          </div>
        </Section>
      ))}

      <Section title={t('screen.standings.constructors')}>
        <div className="space-y-1">
          {constructorStandings(state, 2).map((row, index) => {
            const tm = state.teams.find((x) => x.id === row.id);
            if (!tm) return null;
            return (
              <div
                key={row.id}
                className="flex items-center gap-2.5 rounded-lg bg-surface2 px-2.5 py-1.5"
              >
                <span className="num w-5 text-right text-sm font-bold text-muted">{index + 1}</span>
                <span className="h-4 w-1 rounded" style={{ background: tm.color }} />
                <span className="min-w-0 flex-1 truncate text-sm">{tm.name}</span>
                <span className="num text-xs text-muted">{formatMoney(tm.money)}</span>
                <span className="num w-8 text-right text-sm font-bold">{row.points}</span>
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="card-2 px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-muted">{label}</div>
      <div className="num mt-0.5 text-xl font-bold">{value}</div>
    </div>
  );
}
