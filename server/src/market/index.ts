import {
  constructorStandings,
  driverStandings,
  type GameState,
  type MarketState,
} from '@f1/shared';

/**
 * Открытие межсезонья: список свободных агентов, пересчёт зарплатных ожиданий
 * и заготовка наград, которые директор ФИА вручает живьём на церемонии.
 */
export function openMarket(state: GameState): MarketState {
  const season = 1;
  const drivers = driverStandings(state, season);
  const constructors = constructorStandings(state, season);

  // Новое окно — новое право на одну подпись.
  for (const driver of state.drivers) driver.signedThisOffseason = false;

  // Ожидания по зарплате подтягиваются к результатам сезона.
  for (const driver of state.drivers) {
    if (driver.isPlayer || driver.careerEnded) continue;
    const row = drivers.find((r) => r.id === driver.id);
    const points = row?.points ?? 0;
    const base = driver.rating * 60_000;
    const bonus = points * 250_000;
    driver.salaryExpectation = Math.round(base + bonus);
  }

  const market: MarketState = {
    open: false,
    offers: [],
    freeAgentIds: state.drivers
      .filter((d) => !d.teamId && !d.careerEnded)
      .map((d) => d.id),
    awards: [
      { titleKey: 'award.champion', driverId: drivers[0]?.id },
      { titleKey: 'award.constructors', teamId: constructors[0]?.id },
      { titleKey: 'award.rookie', driverId: undefined },
    ],
    season,
  };

  state.market = market;
  return market;
}
