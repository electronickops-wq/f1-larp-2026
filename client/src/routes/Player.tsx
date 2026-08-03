import { getPhase } from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { PhaseHeader } from '../components/PhaseHeader.js';
import { Section, Empty } from '../components/ui.js';
import { ResultsTable } from '../components/ResultsTable.js';
import { Lobby } from './Lobby.js';
import { DirectorPaddock } from './paddock/DirectorPaddock.js';
import { DriverPaddock } from './paddock/DriverPaddock.js';
import { QualiDriver, QualiBoard } from './quali/QualiDriver.js';
import { RaceDriver } from './race/RaceDriver.js';
import { RaceDirector } from './race/RaceDirector.js';
import { SeriesGame } from './series/SeriesGame.js';
import { OffseasonScreen } from './offseason/Offseason.js';
import { Finale } from './Finale.js';

/** Оболочка игрока: что показывать — решает связка «фаза × роль». */
export function Player() {
  const t = useT();
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);
  const logout = useApp((s) => s.logout);

  if (!state || !me) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-sm text-muted">
        {t('common.loading')}
      </div>
    );
  }

  const phase = getPhase(state.phaseIndex);
  const isDirector = me.role === 'director';

  let content: React.ReactNode;
  switch (phase.kind) {
    case 'LOBBY':
      content = <Lobby />;
      break;

    case 'PADDOCK':
      content = (
        <>
          {/* Мини-игра сторонней серии перехватывает внимание, когда её запустил ФИА. */}
          {!isDirector && state.series && state.series.status !== 'OPEN' && (
            <div className="px-4 pt-4">
              <SeriesGame />
            </div>
          )}
          {isDirector ? <DirectorPaddock /> : <DriverPaddock />}
        </>
      );
      break;

    case 'QUALIFYING':
      content = isDirector ? (
        <div className="px-4 py-4">
          <QualiBoard />
        </div>
      ) : (
        <QualiDriver />
      );
      break;

    case 'RACE':
      content = isDirector ? <RaceDirector /> : <RaceDriver />;
      break;

    case 'RACE_RESULTS':
      content = <ResultsView />;
      break;

    case 'OFFSEASON':
      content = <OffseasonScreen />;
      break;

    case 'FINALE':
      content = <Finale />;
      break;

    default:
      content = <PhasePlaceholder titleKey={phase.titleKey} />;
      break;
  }

  return (
    <div className="min-h-dvh pb-16">
      <PhaseHeader />
      {content}
      <footer className="px-4 py-6">
        <button className="btn btn-ghost w-full text-xs text-muted" onClick={() => void logout()}>
          {t('join.leave')}
        </button>
      </footer>
    </div>
  );
}

function ResultsView() {
  const t = useT();
  const state = useApp((s) => s.state)!;
  const phase = getPhase(state.phaseIndex);
  const result = state.results.find(
    (r) => r.season === phase.season && r.race === phase.race,
  );

  return (
    <div className="px-4 py-4">
      <Section
        title={t('results.title')}
        subtitle={result?.approved ? t('results.approved') : t('results.pending')}
      >
        {result ? <ResultsTable result={result} /> : <Empty text={t('common.waiting')} />}
      </Section>
    </div>
  );
}

function PhasePlaceholder({ titleKey }: { titleKey: string }) {
  const t = useT();
  return (
    <div className="px-4 py-10 text-center">
      <div className="display text-xl">{t(titleKey)}</div>
      <p className="mt-2 text-sm text-muted">{t('common.waiting')}</p>
    </div>
  );
}
