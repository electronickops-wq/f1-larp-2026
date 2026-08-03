import type { GameState, PhaseStep } from '@f1/shared';
import { onPhaseEnter } from './phase.js';
import { createQuali } from '../sim/quali.js';
import { createRace, stopLoop } from '../sim/race.js';
import { clearAllQte } from '../sim/qte.js';
import { stageResultInto } from '../sim/results.js';
import { createSeries } from '../series/index.js';
import { openMarket } from '../market/index.js';
import { closeMarket, seatHomelessPlayers } from '../market/actions.js';
import { syncSeatFlags } from './init.js';
import { runBotTeamPaddock, seedBotUpgrades } from '../sim/botTeams.js';

/**
 * Подготовка мира к каждой фазе.
 * Вынесено отдельным модулем, чтобы машина фаз не тянула за собой всю симуляцию.
 */
export function registerPhaseHooks(): void {
  onPhaseEnter((state: GameState, phase: PhaseStep) => {
    // Любой уход из гонки гасит таймеры симуляции.
    if (phase.kind !== 'RACE') {
      stopLoop();
      clearAllQte();
    }

    // Уходим из межсезонья — рынок закрывается и пустые места добираются автоматом.
    if (phase.kind !== 'OFFSEASON' && state.market) closeMarket(state);

    switch (phase.kind) {
      case 'LOBBY':
        state.quali = null;
        state.race = null;
        state.market = null;
        state.series = null;
        break;

      case 'PADDOCK':
        state.quali = null;
        state.race = null;
        state.market = null;
        // Кто-то мог войти по коду только что — пересобираем признаки и сажаем за руль.
        syncSeatFlags(state);
        seatHomelessPlayers(state);
        // Соперники развиваются сами: к первой гонке расклад задаётся уровнем
        // команды, дальше они привозят обновления от паддока к паддоку.
        if (phase.season === 1 && phase.race === 1) seedBotUpgrades(state);
        else runBotTeamPaddock(state);
        // Заявка в стороннюю серию открывается сразу — играть будем по отмашке ФИА.
        state.series = createSeries(state);
        break;

      case 'QUALIFYING':
        state.quali = createQuali(state);
        state.race = null;
        break;

      case 'RACE':
        // Гонку пересобираем, только если это новая гонка, а не возврат в фазу.
        if (
          !state.race ||
          state.race.season !== (phase.season === 0 ? 1 : phase.season) ||
          state.race.race !== (phase.race === 0 ? 1 : phase.race)
        ) {
          state.race = createRace(state);
        }
        break;

      case 'RACE_RESULTS':
        stageResultInto(state);
        break;

      case 'OFFSEASON':
        state.race = null;
        state.quali = null;
        openMarket(state);
        break;

      case 'FINALE':
        state.race = null;
        state.quali = null;
        break;
    }
  });
}
