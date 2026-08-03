import {
  UPGRADE_BRANCHES,
  clamp,
  makeId,
  pick,
  t,
  type Ack,
  type AdminCommand,
  type GameState,
  type PendingAction,
} from '@f1/shared';
import { store } from '../state/store.js';
import { syncSeatFlags } from '../state/init.js';
import { currentPhase, nextPhase, prevPhase, setPhase } from '../state/phase.js';
import { listSnapshots, loadSnapshot, saveSnapshot } from '../state/persist.js';
import { addNews, newsEspionageCaught } from '../news/index.js';
import { finishQualifying, startQualifying } from '../sim/quali.js';
import {
  armRace,
  finishRaceNow,
  forceDnf,
  redFlag,
  restartRace,
  setSafetyCar,
  setWeather,
  startLights,
} from '../sim/race.js';
import { approveResult, moveResultEntry, stageResult } from '../sim/results.js';
import { finishSeries, nextSeriesRound, startSeries } from '../series/index.js';

/** Поля, которые дебаг-меню разрешено править напрямую. */
const TEAM_PATCHABLE = new Set([
  'name',
  'shortName',
  'color',
  'accent',
  'directorName',
  'money',
  'reputation',
  'baseCarLevel',
  'isPlayerTeam',
  'upgrades',
  'sponsorAttempts',
  'prAttempts',
]);

const DRIVER_PATCHABLE = new Set([
  'firstName',
  'lastName',
  'code',
  'number',
  'nationality',
  'rating',
  'money',
  'reputation',
  'careerEnded',
  'isFreeAgent',
  'salaryExpectation',
  'prAttempts',
  'seriesEntered',
  'betsPlacedThisPaddock',
  'contract',
]);

function applyPatch(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
  allowed: Set<string>,
): string[] {
  const applied: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.has(key)) continue;
    target[key] = value;
    applied.push(key);
  }
  return applied;
}

/**
 * Итог тайного действия. Саму проверку ведущий проводит живьём — сюда приходит
 * уже готовое «получилось / не получилось», а код применяет последствия.
 */
function resolvePending(state: GameState, action: PendingAction, success: boolean): string {
  const from = state.teams.find((tm) => tm.id === action.fromTeamId);
  if (!from) return 'err.notFound';

  const phase = currentPhase(state);
  const season = phase.season === 0 ? 1 : phase.season;
  const race = phase.race === 0 ? 1 : phase.race;

  switch (action.kind) {
    case 'ESPIONAGE': {
      const target = state.teams.find((tm) => tm.id === action.targetTeamId);
      if (success) {
        // Крадём ту ветку, где соперник реально впереди; иначе — просто случайную.
        const gaps = UPGRADE_BRANCHES.filter(
          (b) => (target?.upgrades[b] ?? 0) > from.upgrades[b],
        );
        const branch = gaps.length ? pick(gaps) : pick(UPGRADE_BRANCHES);
        if (from.upgrades[branch] < state.config.maxUpgradeLevel) {
          from.upgrades[branch] += 1;
          from.stolenTech.push(t('ru', `upgrade.${branch}`));
        }
        addNews(state, {
          category: 'TECH',
          truthful: false,
          tone: 'neutral',
          teamId: from.id,
          headline: {
            ru: `${from.name} внезапно нашла темп на длинной прямой`,
            en: `${from.name} suddenly finds pace on the straights`,
          },
          body: {
            ru: 'В паддоке шепчутся, что решение подозрительно похоже на чужое.',
            en: 'The paddock whispers that the solution looks suspiciously familiar.',
          },
        });
        return 'admin.resolveSuccess';
      }
      from.reputation = clamp(from.reputation - state.config.espionageCaughtRepLoss, 0, 100);
      newsEspionageCaught(state, from, target);
      return 'admin.resolveFail';
    }

    case 'SABOTAGE': {
      const target = state.teams.find((tm) => tm.id === action.targetTeamId);
      if (success && target) {
        for (const driverId of target.driverIds) {
          state.penalties.push({
            id: makeId('pen'),
            positions: state.config.sabotagePositionPenalty,
            reason: 'SABOTAGE',
            sourceTeamId: from.id,
            driverId,
            season,
            race,
          });
        }
        return 'admin.resolveSuccess';
      }
      if (!success) {
        from.reputation = clamp(from.reputation - state.config.espionageCaughtRepLoss, 0, 100);
        newsEspionageCaught(state, from, target);
      }
      return 'admin.resolveFail';
    }

    case 'APPEAL': {
      if (success) {
        // Угадал: штрафы в свой адрес снимаются, виновный получает по репутации.
        const accused = state.teams.find((tm) => tm.id === action.accusedTeamId);
        state.penalties = state.penalties.filter(
          (p) =>
            !(
              from.driverIds.includes(p.driverId ?? '') &&
              p.sourceTeamId === action.accusedTeamId
            ),
        );
        if (accused) {
          accused.reputation = clamp(
            accused.reputation - state.config.espionageCaughtRepLoss,
            0,
            100,
          );
          accused.money -= state.config.appealLegalFees;
          addNews(state, {
            category: 'FIA',
            truthful: true,
            tone: 'negative',
            teamId: accused.id,
            weight: 5,
            headline: {
              ru: `ФИА признала вину ${accused.name} по протесту ${from.name}`,
              en: `FIA upholds ${from.name}'s protest against ${accused.name}`,
            },
            body: {
              ru: 'Штрафы в адрес пострадавшей команды отменены, виновная сторона оштрафована.',
              en: 'Penalties against the affected team are void and the guilty party has been fined.',
            },
          });
        }
        return 'admin.resolveSuccess';
      }
      from.money -= state.config.appealLegalFees;
      addNews(state, {
        category: 'FIA',
        truthful: true,
        tone: 'negative',
        teamId: from.id,
        headline: {
          ru: `Протест ${from.name} отклонён`,
          en: `${from.name} protest thrown out`,
        },
        body: {
          ru: 'Команда оплачивает судебные издержки. В паддоке смеются.',
          en: 'The team picks up the legal bill. The paddock is amused.',
        },
      });
      return 'admin.resolveFail';
    }

    default:
      return 'err.notFound';
  }
}

export async function handleAdminCommand(command: AdminCommand): Promise<Ack> {
  switch (command.type) {
    /* --------------------------- Фазы --------------------------- */
    case 'phase.next': {
      const phase = nextPhase();
      return { ok: true, messageKey: phase.titleKey };
    }
    case 'phase.prev': {
      const phase = prevPhase();
      return { ok: true, messageKey: phase.titleKey };
    }
    case 'phase.jump': {
      const phase = setPhase(command.index);
      return { ok: true, messageKey: phase.titleKey };
    }

    /* -------------------------- Таймер -------------------------- */
    case 'timer.start': {
      store.mutate((state) => {
        state.timer.startedAt = Date.now();
        state.timer.running = true;
        if (command.durationMs) state.timer.durationMs = command.durationMs;
      });
      return { ok: true };
    }
    case 'timer.pause': {
      store.mutate((state) => {
        if (!state.timer.running) return;
        // Замораживаем остаток: сдвигаем длительность на уже прошедшее.
        const elapsed = Date.now() - state.timer.startedAt;
        state.timer.durationMs = Math.max(0, state.timer.durationMs - elapsed);
        state.timer.running = false;
      });
      return { ok: true };
    }
    case 'timer.reset': {
      store.mutate((state) => {
        state.timer.startedAt = Date.now();
        state.timer.durationMs = command.durationMs ?? state.config.paddockDurationMs;
        state.timer.running = false;
      });
      return { ok: true };
    }

    /* ------------------ Тайные действия ------------------------- */
    case 'pending.resolve': {
      let found = false;
      let outcomeKey = '';
      store.mutate((state) => {
        const action = state.pending.find((p) => p.id === command.id);
        if (!action || action.status === 'RESOLVED') return;
        found = true;
        action.status = 'RESOLVED';
        action.resolution = command.success ? 'SUCCESS' : 'FAIL';
        outcomeKey = resolvePending(state, action, command.success);
        action.outcomeKey = outcomeKey;
      });
      if (!found) return { ok: false, errorKey: 'err.notFound' };
      return { ok: true, messageKey: outcomeKey };
    }

    /* ---------------------- Квалификация ------------------------ */
    case 'quali.start':
      return startQualifying();
    case 'quali.finish':
      return finishQualifying();

    /* --------------------------- Гонка -------------------------- */
    case 'race.arm':
      return armRace();
    case 'race.start':
      return startLights();
    case 'race.rain':
      return setWeather(command.on);
    case 'race.safetyCar':
      return setSafetyCar(command.mode);
    case 'race.redFlag':
      return redFlag();
    case 'race.restart':
      return restartRace();
    case 'race.forceDnf':
      return forceDnf(command.driverId);
    case 'race.finish': {
      const ack = finishRaceNow();
      stageResult();
      return ack;
    }
    case 'race.penalty': {
      store.mutate((state) => {
        const race = state.race;
        if (!race) return;
        state.penalties.push({
          id: makeId('pen'),
          positions: command.positions,
          reason: 'FIA',
          driverId: command.driverId,
          season: race.season,
          race: race.race,
        });
      });
      // Протокол пересобираем сразу — ФИА видит итог своего решения.
      stageResult();
      return { ok: true, messageKey: 'common.saved' };
    }
    case 'results.approve': {
      const ack = approveResult();
      return ack.ok ? { ok: true, messageKey: 'common.saved' } : ack;
    }
    case 'results.move':
      return moveResultEntry(command.driverId, command.delta);

    /* ---------------------- Сторонние серии --------------------- */
    case 'series.start':
      return startSeries(command.series);
    case 'series.nextRound':
      return nextSeriesRound();
    case 'series.finish':
      return finishSeries();

    /* ------------------- Пресс-конференция ---------------------- */
    case 'press.reward': {
      let ok = false;
      store.mutate((state) => {
        const driver = state.drivers.find((d) => d.id === command.driverId);
        if (!driver) return;
        driver.reputation = clamp(driver.reputation + command.reputation, 0, 100);
        driver.money += command.money;
        ok = true;
        addNews(state, {
          category: 'PR',
          truthful: true,
          tone: 'positive',
          driverId: driver.id,
          teamId: driver.teamId ?? undefined,
          weight: 3,
          headline: {
            ru: `${driver.firstName} ${driver.lastName} блеснул на пресс-конференции`,
            en: `${driver.firstName} ${driver.lastName} shines at the press conference`,
          },
          body: {
            ru: 'Журналисты назвали его ответы лучшими за уик-энд.',
            en: 'Reporters called the answers the best of the weekend.',
          },
        });
      });
      return ok ? { ok: true, messageKey: 'common.saved' } : { ok: false, errorKey: 'err.notFound' };
    }

    case 'news.push': {
      store.mutate((state) => {
        addNews(state, {
          category: 'FIA',
          truthful: true,
          tone: 'neutral',
          weight: 8,
          headline: { ru: command.headlineRu, en: command.headlineEn },
          body: { ru: command.ru, en: command.en },
        });
      });
      return { ok: true, messageKey: 'common.saved' };
    }

    case 'market.open': {
      store.mutate((state) => {
        if (state.market) state.market.open = command.open;
      });
      return { ok: true, messageKey: 'common.saved' };
    }

    /* -------------------- Экран и сообщения --------------------- */
    case 'screen.message': {
      store.mutate((state) => {
        state.screenMessage = command.text;
      });
      return { ok: true };
    }

    /* --------------------------- Места -------------------------- */
    case 'seat.claim':
    case 'seat.release': {
      const claim = command.type === 'seat.claim';
      let ok = false;
      store.mutate((state) => {
        const player = state.players.find((p) => p.id === command.playerId);
        // Пульт ФИА освобождать нельзя — иначе игру станет некому вести.
        if (!player || player.role === 'admin') return;
        player.claimed = claim;
        if (!claim) player.connected = false;
        syncSeatFlags(state);
        ok = true;
      });
      return ok ? { ok: true, messageKey: 'common.saved' } : { ok: false, errorKey: 'err.notFound' };
    }

    /**
     * Выравнивание состава. Любое место может достаться человеку, а расклад сил
     * на гриде взят из реальной Формулы-1 — эта кнопка убирает фору тем,
     * кому досталась сильная команда или звёздный пилот.
     */
    case 'seat.balance': {
      let touched = 0;
      store.mutate((state) => {
        const playerTeams = state.teams.filter((t) => t.isPlayerTeam);
        if (playerTeams.length > 1) {
          const average = Math.round(
            playerTeams.reduce((sum, t) => sum + t.baseCarLevel, 0) / playerTeams.length,
          );
          for (const team of playerTeams) team.baseCarLevel = average;
          touched += playerTeams.length;
        }

        const playerDrivers = state.drivers.filter((d) => d.isPlayer && !d.careerEnded);
        if (playerDrivers.length > 1) {
          const average = Math.round(
            playerDrivers.reduce((sum, d) => sum + d.rating, 0) / playerDrivers.length,
          );
          for (const driver of playerDrivers) driver.rating = average;
          touched += playerDrivers.length;
        }
      });
      return { ok: true, messageKey: 'common.saved', data: { touched } };
    }

    /* --------------------------- Дебаг -------------------------- */
    case 'debug.patchTeam': {
      let applied: string[] = [];
      store.mutate((state) => {
        const team = state.teams.find((t) => t.id === command.teamId);
        if (!team) return;
        applied = applyPatch(team as unknown as Record<string, unknown>, command.patch, TEAM_PATCHABLE);
      });
      if (!applied.length) return { ok: false, errorKey: 'err.notFound' };
      return { ok: true, messageKey: 'common.saved' };
    }
    case 'debug.patchDriver': {
      let applied: string[] = [];
      store.mutate((state) => {
        const driver = state.drivers.find((d) => d.id === command.driverId);
        if (!driver) return;
        applied = applyPatch(driver as unknown as Record<string, unknown>, command.patch, DRIVER_PATCHABLE);
      });
      if (!applied.length) return { ok: false, errorKey: 'err.notFound' };
      return { ok: true, messageKey: 'common.saved' };
    }
    case 'debug.patchConfig': {
      store.mutate((state) => {
        for (const [key, value] of Object.entries(command.patch)) {
          if (!(key in state.config)) continue;
          if (typeof value !== 'number' && typeof value !== 'boolean' && !Array.isArray(value)) continue;
          (state.config as unknown as Record<string, unknown>)[key] = value;
        }
      });
      return { ok: true, messageKey: 'common.saved' };
    }
    case 'debug.reseat': {
      let ok = false;
      store.mutate((state) => {
        const driver = state.drivers.find((d) => d.id === command.driverId);
        if (!driver) return;
        // Снимаем из прежней команды.
        for (const team of state.teams) {
          team.driverIds = team.driverIds.filter((id) => id !== driver.id);
        }
        driver.teamId = command.teamId;
        driver.isFreeAgent = command.teamId === null;
        driver.contract.teamId = command.teamId;
        if (command.teamId) {
          const team = state.teams.find((t) => t.id === command.teamId);
          if (team && !team.driverIds.includes(driver.id)) team.driverIds.push(driver.id);
        }
        const player = state.players.find((p) => p.driverId === driver.id);
        if (player) player.teamId = command.teamId;
        syncSeatFlags(state);
        ok = true;
      });
      return ok ? { ok: true, messageKey: 'common.saved' } : { ok: false, errorKey: 'err.notFound' };
    }
    case 'debug.assignPlayer': {
      let ok = false;
      store.mutate((state) => {
        const player = state.players.find((p) => p.id === command.playerId);
        if (!player) return;
        if (command.teamId !== undefined) {
          for (const team of state.teams) {
            if (team.directorPlayerId === player.id) team.directorPlayerId = null;
          }
          player.teamId = command.teamId;
          if (command.teamId && player.role === 'director') {
            const team = state.teams.find((t) => t.id === command.teamId);
            if (team) team.directorPlayerId = player.id;
          }
        }
        if (command.driverId !== undefined) {
          for (const driver of state.drivers) {
            if (driver.playerId === player.id) driver.playerId = null;
          }
          player.driverId = command.driverId;
          if (command.driverId) {
            const driver = state.drivers.find((d) => d.id === command.driverId);
            if (driver) {
              driver.playerId = player.id;
              player.teamId = driver.teamId;
            }
          }
        }
        // Признак «за рулём человек» выводится из занятости места, а не ставится руками.
        syncSeatFlags(state);
        ok = true;
      });
      return ok ? { ok: true, messageKey: 'common.saved' } : { ok: false, errorKey: 'err.notFound' };
    }

    /* ------------------------ Снапшоты -------------------------- */
    case 'snapshot.save': {
      const file = await saveSnapshot(store.get(), command.label);
      return { ok: true, messageKey: 'common.saved', data: { file } };
    }
    case 'snapshot.load': {
      const loaded = await loadSnapshot(command.file);
      if (!loaded) return { ok: false, errorKey: 'err.notFound' };
      store.replace(loaded);
      return { ok: true, messageKey: 'common.saved' };
    }
    case 'snapshot.list': {
      const files = await listSnapshots();
      return { ok: true, data: { files } };
    }
    /**
     * Полный сброс прогресса. Занятые места переживают его: идентификаторы мест
     * постоянны, и гости не должны заново вводить коды из-за рестарта партии.
     */
    case 'game.reset': {
      const seatsInPlay = new Map(
        store.get().players.map((p) => [p.id, { claimed: p.claimed, lang: p.lang }] as const),
      );
      store.reset();
      store.mutate((state) => {
        for (const player of state.players) {
          const previous = seatsInPlay.get(player.id);
          if (!previous) continue;
          player.claimed = previous.claimed;
          player.lang = previous.lang;
        }
        syncSeatFlags(state);
      });
      return { ok: true, messageKey: 'common.saved' };
    }

    default:
      return { ok: false, errorKey: 'err.notFound' };
  }
}
