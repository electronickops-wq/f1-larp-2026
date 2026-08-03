import type { BalanceConfig } from './types.js';

/** Очки за места 1..10, как в реальной F1. */
export const POINTS_BY_POSITION = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/** Очко за быстрый круг — только если пилот в очковой зоне. */
export const FASTEST_LAP_POINT = 1;

/**
 * Стартовые огни. Тайминг нужен в трёх местах сразу — сервер строит по нему
 * последовательность, клиент рисует огни, звуковые сигналы бьются в те же моменты.
 * Живёт здесь, чтобы эти трое не разъехались.
 */
export const START_LIGHTS = {
  count: 5,
  stepMs: 1_000,
  /** Пауза перед гашением: непредсказуемая, как в настоящей F1. */
  holdMinMs: 200,
  holdMaxMs: 2_500,
} as const;

export const DEFAULT_CONFIG: BalanceConfig = {
  /* Стартовые значения */
  startTeamMoney: 100_000_000,
  startTeamReputation: 50,
  startDriverMoney: 5_000_000,
  startDriverReputation: 50,

  /* Прокачка болида */
  upgradeBaseCost: 12_000_000,
  upgradeCostGrowth: 1.6,
  maxUpgradeLevel: 5,
  /* Прокачка бота-напарника */
  botUpgradeCost: 8_000_000,
  botUpgradeChance: 0.55,
  botUpgradeGain: 4,

  /* Спонсоры */
  sponsorMaxAttemptsPerPaddock: 1,
  sponsorBaseChance: 0.1,
  /** Итоговый шанс = base + (репутация директора + двух пилотов)/300 * weight. */
  sponsorReputationWeight: 0.7,

  /* PR */
  prCostDirector: 6_000_000,
  prSuccessChanceDirector: 0.55,
  prFailChanceDirector: 0.2,
  prRepGainDirector: 8,
  prRepLossDirector: 10,
  prSuccessChanceDriver: 0.5,
  prFailChanceDriver: 0.32,
  prRepGainDriver: 9,
  prRepLossDriver: 14,
  prMaxAttemptsPerPaddock: 2,

  /* Тайные действия */
  espionageCost: 10_000_000,
  sabotageCost: 14_000_000,
  sabotagePositionPenalty: 3,
  appealLegalFees: 25_000_000,
  espionageCaughtRepLoss: 20,

  /* Ставки */
  betOdds: 5,
  betExposureChance: 0.2,
  betMaxPerPaddock: 1,
  betMinAmount: 500_000,

  /* Награды за гонку */
  prizeMoneyByPosition: [
    30_000_000, 24_000_000, 20_000_000, 17_000_000, 15_000_000, 13_000_000,
    11_000_000, 9_500_000, 8_000_000, 7_000_000, 5_500_000, 5_000_000,
    4_500_000, 4_000_000, 3_500_000, 3_000_000, 2_500_000, 2_000_000,
    1_500_000, 1_000_000, 750_000, 500_000,
  ],
  reputationByPosition: [
    12, 9, 7, 5, 4, 3, 3, 2, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  bottomPositionsPenaltyCount: 5,
  bottomPositionsRepLoss: 6,

  /* Гонка */
  lapDurationMs: 60_000,
  totalLaps: 10,
  pitStopBaseMs: 2_600,
  pitStopPenaltyMaxMs: 6_000,
  /** Проезд по пит-лейну на ограниченной скорости, мс. */
  pitLaneTransitMs: 7_000,
  jumpStartPenaltyMs: 1_500,
  /** Множитель темпа мягких шин на свежем комплекте. */
  softPaceBonus: 1.035,
  softDegPerLap: 0.012,
  hardDegPerLap: 0.005,
  /** Дождевые шины по сухому — сильно медленнее. */
  wetPaceInDry: 0.88,
  /** Сухие шины по мокрому — катастрофа. */
  dryPaceInWet: 0.8,
  reliabilityBase: 0.965,
  experimentalReliabilityHit: 0.012,

  /* QTE */
  qteIntervalMinMs: 5_000,
  qteIntervalMaxMs: 8_000,
  qteBaseWindowMs: 900,
  qteWindowPerReactionLevel: 110,
  qteRainWindowFactor: 0.7,
  qtePerfectGain: 0.05,
  qteGoodGain: 0.025,
  qteMissLoss: 0.04,
  qteTimeoutLoss: 0.06,
  performanceMin: 0.85,
  performanceMax: 1.15,

  /* Сторонние серии */
  seriesWinMoney: 8_000_000,
  seriesWinReputation: 10,
  seriesCrashRiskThreshold: 4,

  /* Паддок */
  paddockDurationMs: 10 * 60 * 1000,
  seriesStartOffsetMs: 5 * 60 * 1000,

  /* Новости */
  fakeNewsChance: 0.3,
};

/** Стоимость следующего уровня прокачки. */
export function upgradeCost(level: number, cfg: BalanceConfig): number {
  return Math.round(cfg.upgradeBaseCost * Math.pow(cfg.upgradeCostGrowth, level));
}
