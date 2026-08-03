import {
  clamp,
  upgradeCost,
  type GameState,
  type Team,
  type UpgradeBranch,
} from '@f1/shared';

/**
 * Жизнь ИИ-команд между гонками.
 *
 * Без этого весь грид стоял на нулевой прокачке, и к первой же гонке любая
 * игровая команда, вложившаяся в болид, уезжала от всех остальных. Теперь
 * соперники развиваются сами, а насколько успешно — зависит от их уровня:
 * у топ-команды и бюджет больше, и вкладывает она чаще.
 */

const BRANCHES: UpgradeBranch[] = ['pace', 'reliability', 'reaction', 'experimental'];

/** Насколько команда богата и деятельна: 0 у аутсайдера, 1 у лидера. */
function clout(team: Team): number {
  // Реальный разброс баз — примерно 64..85.
  return clamp((team.baseCarLevel - 62) / 24, 0, 1);
}

/**
 * Прокачка, с которой ИИ-команды подходят к первой гонке.
 * Ставится один раз при старте сезона, чтобы расклад сил на трассе
 * сразу соответствовал положению команд, а не был одинаковым у всех.
 */
export function seedBotUpgrades(state: GameState): void {
  for (const team of state.teams) {
    if (team.isPlayerTeam) continue;

    const level = clout(team);
    // Аутсайдер выходит почти без пакетов, лидер — с тремя-четырьмя.
    const total = Math.round(level * 5);

    team.upgrades.pace = Math.round(total * 0.45);
    team.upgrades.reliability = Math.round(total * 0.3);
    team.upgrades.reaction = Math.round(total * 0.15);
    // Экспериментальные пакеты — удел тех, кому нечего терять.
    team.upgrades.experimental = level < 0.35 && total > 0 ? 1 : 0;
  }
}

/**
 * Один «паддок» ИИ-команды: она тратит часть денег на развитие.
 * Вызывается при входе в каждую фазу паддока, кроме самой первой,
 * где расклад уже задан seedBotUpgrades.
 */
export function runBotTeamPaddock(state: GameState): void {
  for (const team of state.teams) {
    if (team.isPlayerTeam) continue;

    const level = clout(team);
    // Топ-команда почти всегда привозит обновление, аутсайдер — через раз.
    const attempts = Math.random() < 0.35 + level * 0.55 ? 1 : 0;
    if (!attempts) continue;

    // Сильные вкладываются в темп, слабые латают надёжность.
    const branch: UpgradeBranch =
      Math.random() < 0.25
        ? BRANCHES[Math.floor(Math.random() * BRANCHES.length)]!
        : level > 0.5
          ? 'pace'
          : 'reliability';

    const cost = upgradeCost(team.upgrades[branch], state.config);
    // Резерв на зарплаты: в ноль ИИ-команда не уходит.
    if (team.money - cost < state.config.startTeamMoney * 0.15) continue;

    team.money -= cost;
    team.upgrades[branch] += 1;
  }
}
