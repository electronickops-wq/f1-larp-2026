import {
  driverFullName,
  formatMoney,
  makeId,
  pick,
  type Driver,
  type GameState,
  type Lang,
  type NewsCategory,
  type NewsItem,
  type Team,
} from '@f1/shared';

const OUTLETS = [
  'APEX DAILY',
  'PADDOCK POST',
  'BOX RADIO',
  'GRID INSIDER',
  'PARC FERMÉ',
  'TELEMETRY',
  'PIT WALL WEEKLY',
];

const MAX_NEWS = 250;

interface NewsInput {
  category: NewsCategory;
  truthful: boolean;
  headline: Record<Lang, string>;
  body: Record<Lang, string>;
  tone: NewsItem['tone'];
  teamId?: string;
  driverId?: string;
  weight?: number;
}

export function addNews(state: GameState, input: NewsInput): NewsItem {
  const item: NewsItem = {
    id: makeId('news'),
    ts: Date.now(),
    outlet: pick(OUTLETS),
    weight: input.weight ?? 1,
    ...input,
  };
  state.news.unshift(item);
  if (state.news.length > MAX_NEWS) state.news.length = MAX_NEWS;
  return item;
}

/* ------------------------------------------------------------------ */
/*  Достоверные сюжеты                                                 */
/* ------------------------------------------------------------------ */

export function newsUpgrade(state: GameState, team: Team, branchRu: string, branchEn: string, level: number): void {
  addNews(state, {
    category: 'TECH',
    truthful: true,
    tone: 'positive',
    teamId: team.id,
    weight: 2,
    headline: {
      ru: `${team.name} привозит новый пакет: ${branchRu}`,
      en: `${team.name} brings a new package: ${branchEn}`,
    },
    body: {
      ru: `В боксах ${team.name} заметили механиков с новыми деталями. Речь о ${branchRu.toLowerCase()} — уже ${level}-й итерации в этом сезоне. Конкуренты изучают фотографии.`,
      en: `Mechanics were spotted carrying fresh parts into the ${team.name} garage. It is the ${level}${level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th'} iteration of their ${branchEn.toLowerCase()} this season. Rivals are already studying the photographs.`,
    },
  });
}

export function newsSponsor(state: GameState, team: Team, sponsorName: string, success: boolean): void {
  if (success) {
    addNews(state, {
      category: 'SPONSOR',
      truthful: true,
      tone: 'positive',
      teamId: team.id,
      weight: 2,
      headline: {
        ru: `${sponsorName} заходит титульным партнёром к ${team.name}`,
        en: `${sponsorName} signs on with ${team.name}`,
      },
      body: {
        ru: `Стороны подтвердили многолетнее соглашение. Логотип появится на боковых понтонах уже в эти выходные.`,
        en: `Both parties confirmed a multi-year agreement. The livery will carry the new logo on the sidepods from this weekend.`,
      },
    });
  } else {
    addNews(state, {
      category: 'SPONSOR',
      truthful: true,
      tone: 'negative',
      teamId: team.id,
      headline: {
        ru: `Переговоры ${team.name} со спонсором сорвались`,
        en: `${team.name} sponsor talks collapse`,
      },
      body: {
        ru: `Источники сообщают, что стороны не сошлись в оценке медийного веса команды. Поиск продолжается.`,
        en: `Sources say the two sides could not agree on the team's media value. The search continues.`,
      },
    });
  }
}

export function newsPrTeam(state: GameState, team: Team, outcome: 'GOOD' | 'FLAT' | 'BAD'): void {
  const templates = {
    GOOD: {
      ru: [`${team.name} собирает аншлаг на фан-фестивале`, `Открытый день ${team.name} обернулся триумфом`],
      en: [`${team.name} packs out its fan festival`, `${team.name} open day is a runaway success`],
    },
    FLAT: {
      ru: [`${team.name} провела рекламную кампанию без огонька`, `Промо ${team.name} прошло незамеченным`],
      en: [`${team.name} runs a campaign that lands flat`, `${team.name} promo goes unnoticed`],
    },
    BAD: {
      ru: [`PR-провал: кампания ${team.name} стала мемом`, `${team.name} извиняется за неудачную акцию`],
      en: [`PR disaster: ${team.name} campaign becomes a meme`, `${team.name} apologises for a botched stunt`],
    },
  };
  const bodies = {
    GOOD: {
      ru: 'Команда получила волну доброжелательных публикаций и рост интереса со стороны партнёров.',
      en: 'The team picked up a wave of positive coverage and fresh interest from partners.',
    },
    FLAT: {
      ru: 'Ни охвата, ни скандала — деньги ушли, эффекта нет.',
      en: 'No reach, no scandal — the budget went out and nothing came back.',
    },
    BAD: {
      ru: 'Пресс-служба ушла в глухую оборону, комментариев нет.',
      en: 'The press office has gone silent and is offering no comment.',
    },
  };
  addNews(state, {
    category: 'PR',
    truthful: true,
    tone: outcome === 'GOOD' ? 'positive' : outcome === 'BAD' ? 'negative' : 'neutral',
    teamId: team.id,
    weight: outcome === 'BAD' ? 3 : 1,
    headline: { ru: pick(templates[outcome].ru), en: pick(templates[outcome].en) },
    body: bodies[outcome],
  });
}

export function newsPrDriver(state: GameState, driver: Driver, outcome: 'GOOD' | 'FLAT' | 'BAD'): void {
  const name = driverFullName(driver);
  const good = {
    ru: [`${name} провёл день в детской больнице`, `${name} собрал стадион на автограф-сессии`, `${name} запускает собственный фонд`],
    en: [`${name} spends a day at a children's hospital`, `${name} draws a stadium-sized autograph queue`, `${name} launches a personal foundation`],
  };
  const flat = {
    ru: [`${name} снялся в рекламе, которую никто не заметил`, `Интервью ${name} вышло скучным`],
    en: [`${name} films an ad nobody noticed`, `${name} gives a forgettable interview`],
  };
  const bad = {
    ru: [
      `${name} замечен в ночном клубе в три часа ночи`,
      `Скандал: ${name} нагрубил болельщикам`,
      `${name} попал в объектив с бокалом накануне гонки`,
      `${name} устроил спор с полицией из-за скорости`,
    ],
    en: [
      `${name} spotted leaving a club at 3am`,
      `Backlash: ${name} snaps at fans`,
      `${name} photographed with a drink the night before the race`,
      `${name} argues with police over a speeding stop`,
    ],
  };
  const map = { GOOD: good, FLAT: flat, BAD: bad };
  addNews(state, {
    category: outcome === 'BAD' ? 'SCANDAL' : 'PR',
    truthful: true,
    tone: outcome === 'GOOD' ? 'positive' : outcome === 'BAD' ? 'negative' : 'neutral',
    driverId: driver.id,
    teamId: driver.teamId ?? undefined,
    weight: outcome === 'BAD' ? 3 : 1,
    headline: { ru: pick(map[outcome].ru), en: pick(map[outcome].en) },
    body:
      outcome === 'BAD'
        ? { ru: 'Менеджмент пилота уже готовит заявление. Спонсоры просят объяснений.', en: 'The driver’s management is preparing a statement. Sponsors want answers.' }
        : outcome === 'GOOD'
          ? { ru: 'Соцсети завалены благодарностями, рейтинг пилота идёт вверх.', en: 'Social feeds are full of praise and the driver’s stock is rising.' }
          : { ru: 'Ни одного заметного отклика.', en: 'Not a single notable reaction.' },
  });
}

export function newsProperty(state: GameState, driver: Driver, propertyRu: string, propertyEn: string, price: number): void {
  addNews(state, {
    category: 'RUMOUR',
    truthful: true,
    tone: 'neutral',
    driverId: driver.id,
    headline: {
      ru: `${driverFullName(driver)} покупает: ${propertyRu}`,
      en: `${driverFullName(driver)} buys a ${propertyEn.toLowerCase()}`,
    },
    body: {
      ru: `Сделка оценивается в ${formatMoney(price)}. В окружении пилота отказались от комментариев.`,
      en: `The deal is valued at ${formatMoney(price)}. The driver's camp declined to comment.`,
    },
  });
}

export function newsBetExposed(state: GameState, driver: Driver): void {
  addNews(state, {
    category: 'SCANDAL',
    truthful: true,
    tone: 'negative',
    driverId: driver.id,
    teamId: driver.teamId ?? undefined,
    weight: 5,
    headline: {
      ru: `СКАНДАЛ: ${driverFullName(driver)} ставил на исход гонки`,
      en: `SCANDAL: ${driverFullName(driver)} bet on race outcomes`,
    },
    body: {
      ru: 'ФИА подтвердила факт нелегальной ставки. Очки за сезон аннулированы, репутация пилота обрушилась.',
      en: 'The FIA has confirmed an illegal wager. Season points are void and the driver’s reputation has collapsed.',
    },
  });
}

export function newsEspionageCaught(state: GameState, team: Team, victim: Team | undefined): void {
  addNews(state, {
    category: 'SCANDAL',
    truthful: true,
    tone: 'negative',
    teamId: team.id,
    weight: 5,
    headline: {
      ru: `${team.name} уличена в промышленном шпионаже`,
      en: `${team.name} caught in industrial espionage`,
    },
    body: {
      ru: `Речь идёт о технической документации${victim ? ` команды ${victim.name}` : ''}. ФИА начала расследование, репутация команды под ударом.`,
      en: `The case concerns technical documents${victim ? ` belonging to ${victim.name}` : ''}. The FIA has opened an investigation and the team's reputation is on the line.`,
    },
  });
}

export function newsRaceResult(
  state: GameState,
  winner: Driver | undefined,
  second: Driver | undefined,
  third: Driver | undefined,
  trackName: string,
): void {
  if (!winner) return;
  addNews(state, {
    category: 'RESULT',
    truthful: true,
    tone: 'positive',
    driverId: winner.id,
    teamId: winner.teamId ?? undefined,
    weight: 6,
    headline: {
      ru: `${driverFullName(winner)} выигрывает на трассе ${trackName}`,
      en: `${driverFullName(winner)} wins at ${trackName}`,
    },
    body: {
      ru: `Подиум: ${driverFullName(winner)}${second ? `, ${driverFullName(second)}` : ''}${third ? `, ${driverFullName(third)}` : ''}.`,
      en: `Podium: ${driverFullName(winner)}${second ? `, ${driverFullName(second)}` : ''}${third ? `, ${driverFullName(third)}` : ''}.`,
    },
  });
}

/* ------------------------------------------------------------------ */
/*  Недостоверные сюжеты                                               */
/* ------------------------------------------------------------------ */

/**
 * Пресса врёт — и это часть игры: игроки не должны верить экрану на слово.
 * Сюжеты собираются из реальных участников, поэтому звучат правдоподобно.
 */
export function fabricateNews(state: GameState): NewsItem | null {
  const activeDrivers = state.drivers.filter((d) => d.teamId && !d.careerEnded);
  const teams = state.teams;
  if (!activeDrivers.length || !teams.length) return null;

  const driver = pick(activeDrivers);
  const otherDriver = pick(activeDrivers.filter((d) => d.id !== driver.id)) ?? driver;
  const team = pick(teams);
  const otherTeam = pick(teams.filter((t) => t.id !== team.id)) ?? team;
  const name = driverFullName(driver);
  const otherName = driverFullName(otherDriver);

  const stories: NewsInput[] = [
    {
      category: 'RUMOUR',
      truthful: false,
      tone: 'neutral',
      driverId: driver.id,
      headline: { ru: `Инсайд: ${name} уже подписал предварительное соглашение с ${otherTeam.name}`, en: `Insider: ${name} has already pre-signed with ${otherTeam.name}` },
      body: { ru: 'Источник в паддоке утверждает, что бумаги подписаны, но объявление отложено до конца сезона.', en: 'A paddock source claims the paperwork is done but the announcement is being held until season end.' },
    },
    {
      category: 'TECH',
      truthful: false,
      tone: 'negative',
      teamId: team.id,
      headline: { ru: `${team.name} провалила краш-тест нового шасси`, en: `${team.name} fails a crash test on the new chassis` },
      body: { ru: 'По слухам, из-за этого в Мельбурн привезут прошлогоднюю спецификацию.', en: 'Rumour has it the old-spec car will have to be flown in as a result.' },
    },
    {
      category: 'SCANDAL',
      truthful: false,
      tone: 'negative',
      driverId: driver.id,
      headline: { ru: `${name} и ${otherName} поругались в моторхоуме`, en: `${name} and ${otherName} clash in the motorhome` },
      body: { ru: 'Свидетели говорят о повышенных тонах и разбитой чашке. Обе стороны всё отрицают.', en: 'Witnesses describe raised voices and a broken mug. Both camps deny everything.' },
    },
    {
      category: 'TECH',
      truthful: false,
      tone: 'neutral',
      teamId: team.id,
      headline: { ru: `${team.name} нашла лазейку в регламенте 2026`, en: `${team.name} finds a loophole in the 2026 regulations` },
      body: { ru: 'Речь о трактовке правил по возврату энергии. Конкуренты готовят протест.', en: 'It concerns the interpretation of the energy recovery rules. Rivals are preparing a protest.' },
    },
    {
      category: 'RUMOUR',
      truthful: false,
      tone: 'negative',
      teamId: team.id,
      headline: { ru: `${team.name} задерживает выплаты поставщикам`, en: `${team.name} is late paying suppliers` },
      body: { ru: 'Два поставщика из Великобритании якобы приостановили отгрузки. Команда всё опровергает.', en: 'Two UK suppliers have reportedly paused shipments. The team denies everything.' },
    },
    {
      category: 'SCANDAL',
      truthful: false,
      tone: 'negative',
      driverId: driver.id,
      headline: { ru: `${name} играет по-крупному: слухи о ставках`, en: `${name} plays big: betting rumours swirl` },
      body: { ru: 'Анонимный источник рассказал о крупных суммах. Доказательств никто не предъявил.', en: 'An anonymous source describes large sums. Nobody has produced any evidence.' },
    },
    {
      category: 'TRANSFER',
      truthful: false,
      tone: 'neutral',
      teamId: team.id,
      headline: { ru: `${team.name} ведёт переговоры с техническим директором ${otherTeam.name}`, en: `${team.name} in talks with the ${otherTeam.name} technical director` },
      body: { ru: 'Переход может состояться уже в межсезонье, если стороны договорятся о компенсации.', en: 'The move could happen in the off-season if the two sides agree a compensation package.' },
    },
    {
      category: 'PR',
      truthful: false,
      tone: 'positive',
      driverId: driver.id,
      headline: { ru: `${name} тайно оплатил лечение болельщику`, en: `${name} secretly paid for a fan's treatment` },
      body: { ru: 'История разошлась по соцсетям. Представители пилота ничего не подтверждают.', en: 'The story spread across social media. The driver’s representatives will not confirm it.' },
    },
  ];

  return addNews(state, pick(stories));
}

/** Бросок на «а не приврать ли» — вызывается после реальных событий. */
export function maybeFabricate(state: GameState): void {
  if (Math.random() < state.config.fakeNewsChance) fabricateNews(state);
}
