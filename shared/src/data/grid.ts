/**
 * Стартовый грид F1 2026: 11 команд × 2 болида.
 *
 * Ни одно место не закреплено за человеком заранее. Каждое место — и директорское,
 * и пилотское — имеет свой код; кто вошёл, тот и играет, остальными управляет ИИ.
 * Расклад сил здесь оставлен приближенным к реальному; выровнять болиды и рейтинги
 * между занятыми местами можно одной кнопкой в админке.
 */

export interface TeamSeed {
  id: string;
  name: string;
  shortName: string;
  color: string;
  accent: string;
  directorName: string;
  /** Уровень болида 0..100. */
  baseCarLevel: number;
}

export interface DriverSeed {
  id: string;
  firstName: string;
  lastName: string;
  code: string;
  number: number;
  nationality: string;
  teamId: string | null;
  rating: number;
  salaryPerRace: number;
}

export const TEAM_SEEDS: TeamSeed[] = [
  {
    id: 'mclaren',
    name: 'McLaren Formula 1 Team',
    shortName: 'MCL',
    color: '#FF8000',
    accent: '#47C7FC',
    directorName: 'Andrea Stella',
    baseCarLevel: 85,
  },
  {
    id: 'redbull',
    name: 'Oracle Red Bull Racing',
    shortName: 'RBR',
    color: '#223971',
    accent: '#FF1801',
    directorName: 'Laurent Mekies',
    baseCarLevel: 84,
  },
  {
    id: 'ferrari',
    name: 'Scuderia Ferrari',
    shortName: 'FER',
    color: '#E8002D',
    accent: '#FFF200',
    directorName: 'Frederic Vasseur',
    baseCarLevel: 83,
  },
  {
    id: 'mercedes',
    name: 'Mercedes-AMG Petronas',
    shortName: 'MER',
    color: '#00D7B6',
    accent: '#C0C0C0',
    directorName: 'Toto Wolff',
    baseCarLevel: 82,
  },
  {
    id: 'aston',
    name: 'Aston Martin Aramco',
    shortName: 'AST',
    color: '#229971',
    accent: '#CEDC00',
    directorName: 'Andy Cowell',
    baseCarLevel: 77,
  },
  {
    id: 'williams',
    name: 'Atlassian Williams Racing',
    shortName: 'WIL',
    color: '#1868DB',
    accent: '#FFFFFF',
    directorName: 'James Vowles',
    baseCarLevel: 76,
  },
  {
    id: 'racingbulls',
    name: 'Visa Cash App Racing Bulls',
    shortName: 'RB',
    color: '#6C98FF',
    accent: '#1E3D8F',
    directorName: 'Alan Permane',
    baseCarLevel: 73,
  },
  {
    id: 'alpine',
    name: 'BWT Alpine F1 Team',
    shortName: 'ALP',
    color: '#00A1E8',
    accent: '#FF87BC',
    directorName: 'Flavio Briatore',
    baseCarLevel: 71,
  },
  {
    id: 'audi',
    name: 'Audi F1 Team',
    shortName: 'AUD',
    color: '#9B0000',
    accent: '#C0C0C0',
    directorName: 'Mattia Binotto',
    baseCarLevel: 70,
  },
  {
    id: 'haas',
    name: 'MoneyGram Haas F1 Team',
    shortName: 'HAA',
    color: '#B6BABD',
    accent: '#E6002B',
    directorName: 'Ayao Komatsu',
    baseCarLevel: 69,
  },
  {
    id: 'cadillac',
    name: 'Cadillac Formula 1 Team',
    shortName: 'CAD',
    color: '#D4AF37',
    accent: '#1A2B4C',
    directorName: 'Graeme Lowdon',
    baseCarLevel: 64,
  },
];

export const DRIVER_SEEDS: DriverSeed[] = [
  /* --- McLaren --- */
  { id: 'nor', firstName: 'Lando', lastName: 'Norris', code: 'NOR', number: 4, nationality: 'GB', teamId: 'mclaren', rating: 91, salaryPerRace: 8_000_000 },
  { id: 'pia', firstName: 'Oscar', lastName: 'Piastri', code: 'PIA', number: 81, nationality: 'AU', teamId: 'mclaren', rating: 90, salaryPerRace: 7_000_000 },

  /* --- Red Bull --- */
  { id: 'ver', firstName: 'Max', lastName: 'Verstappen', code: 'VER', number: 1, nationality: 'NL', teamId: 'redbull', rating: 96, salaryPerRace: 12_000_000 },
  { id: 'had', firstName: 'Isack', lastName: 'Hadjar', code: 'HAD', number: 6, nationality: 'FR', teamId: 'redbull', rating: 78, salaryPerRace: 1_500_000 },

  /* --- Ferrari --- */
  { id: 'lec', firstName: 'Charles', lastName: 'Leclerc', code: 'LEC', number: 16, nationality: 'MC', teamId: 'ferrari', rating: 92, salaryPerRace: 9_000_000 },
  { id: 'ham', firstName: 'Lewis', lastName: 'Hamilton', code: 'HAM', number: 44, nationality: 'GB', teamId: 'ferrari', rating: 90, salaryPerRace: 10_000_000 },

  /* --- Mercedes --- */
  { id: 'rus', firstName: 'George', lastName: 'Russell', code: 'RUS', number: 63, nationality: 'GB', teamId: 'mercedes', rating: 89, salaryPerRace: 6_500_000 },
  { id: 'ant', firstName: 'Andrea Kimi', lastName: 'Antonelli', code: 'ANT', number: 12, nationality: 'IT', teamId: 'mercedes', rating: 80, salaryPerRace: 2_000_000 },

  /* --- Aston Martin --- */
  { id: 'alo', firstName: 'Fernando', lastName: 'Alonso', code: 'ALO', number: 14, nationality: 'ES', teamId: 'aston', rating: 88, salaryPerRace: 6_000_000 },
  { id: 'str', firstName: 'Lance', lastName: 'Stroll', code: 'STR', number: 18, nationality: 'CA', teamId: 'aston', rating: 74, salaryPerRace: 3_000_000 },

  /* --- Williams --- */
  { id: 'sai', firstName: 'Carlos', lastName: 'Sainz', code: 'SAI', number: 55, nationality: 'ES', teamId: 'williams', rating: 87, salaryPerRace: 5_500_000 },
  { id: 'alb', firstName: 'Alexander', lastName: 'Albon', code: 'ALB', number: 23, nationality: 'TH', teamId: 'williams', rating: 82, salaryPerRace: 3_500_000 },

  /* --- Racing Bulls --- */
  { id: 'law', firstName: 'Liam', lastName: 'Lawson', code: 'LAW', number: 30, nationality: 'NZ', teamId: 'racingbulls', rating: 76, salaryPerRace: 1_400_000 },
  { id: 'lin', firstName: 'Arvid', lastName: 'Lindblad', code: 'LIN', number: 41, nationality: 'GB', teamId: 'racingbulls', rating: 72, salaryPerRace: 900_000 },

  /* --- Alpine --- */
  { id: 'gas', firstName: 'Pierre', lastName: 'Gasly', code: 'GAS', number: 10, nationality: 'FR', teamId: 'alpine', rating: 82, salaryPerRace: 4_000_000 },
  { id: 'col', firstName: 'Franco', lastName: 'Colapinto', code: 'COL', number: 43, nationality: 'AR', teamId: 'alpine', rating: 74, salaryPerRace: 1_200_000 },

  /* --- Audi --- */
  { id: 'hul', firstName: 'Nico', lastName: 'Hulkenberg', code: 'HUL', number: 27, nationality: 'DE', teamId: 'audi', rating: 82, salaryPerRace: 3_200_000 },
  { id: 'bor', firstName: 'Gabriel', lastName: 'Bortoleto', code: 'BOR', number: 5, nationality: 'BR', teamId: 'audi', rating: 74, salaryPerRace: 1_100_000 },

  /* --- Haas --- */
  { id: 'oco', firstName: 'Esteban', lastName: 'Ocon', code: 'OCO', number: 31, nationality: 'FR', teamId: 'haas', rating: 80, salaryPerRace: 3_000_000 },
  { id: 'bea', firstName: 'Oliver', lastName: 'Bearman', code: 'BEA', number: 87, nationality: 'GB', teamId: 'haas', rating: 76, salaryPerRace: 1_300_000 },

  /* --- Cadillac --- */
  { id: 'per', firstName: 'Sergio', lastName: 'Perez', code: 'PER', number: 11, nationality: 'MX', teamId: 'cadillac', rating: 84, salaryPerRace: 5_000_000 },
  { id: 'bot', firstName: 'Valtteri', lastName: 'Bottas', code: 'BOT', number: 77, nationality: 'FI', teamId: 'cadillac', rating: 80, salaryPerRace: 3_800_000 },
];

/**
 * Свободные агенты. Открываются в межсезонье, но код есть и у них:
 * если игроков окажется больше, чем мест в пелотоне, ведущий сажает лишних сюда
 * и вводит их в игру через трансферный рынок или дебаг-меню.
 */
export const FREE_AGENT_SEEDS: DriverSeed[] = [
  { id: 'tsu', firstName: 'Yuki', lastName: 'Tsunoda', code: 'TSU', number: 22, nationality: 'JP', teamId: null, rating: 80, salaryPerRace: 2_800_000 },
  { id: 'ric', firstName: 'Daniel', lastName: 'Ricciardo', code: 'RIC', number: 3, nationality: 'AU', teamId: null, rating: 81, salaryPerRace: 4_200_000 },
  { id: 'kvy', firstName: 'Daniil', lastName: 'Kvyat', code: 'KVY', number: 26, nationality: 'RU', teamId: null, rating: 76, salaryPerRace: 2_000_000 },
  { id: 'msc', firstName: 'Mick', lastName: 'Schumacher', code: 'MSC', number: 47, nationality: 'DE', teamId: null, rating: 75, salaryPerRace: 1_800_000 },
  { id: 'zho', firstName: 'Guanyu', lastName: 'Zhou', code: 'ZHO', number: 24, nationality: 'CN', teamId: null, rating: 73, salaryPerRace: 1_600_000 },
  { id: 'dru', firstName: 'Felipe', lastName: 'Drugovich', code: 'DRU', number: 34, nationality: 'BR', teamId: null, rating: 73, salaryPerRace: 1_200_000 },
  { id: 'doo', firstName: 'Jack', lastName: 'Doohan', code: 'DOO', number: 7, nationality: 'AU', teamId: null, rating: 71, salaryPerRace: 1_000_000 },
  { id: 'ves', firstName: 'Frederik', lastName: 'Vesti', code: 'VES', number: 38, nationality: 'DK', teamId: null, rating: 71, salaryPerRace: 900_000 },
  { id: 'iwa', firstName: 'Ayumu', lastName: 'Iwasa', code: 'IWA', number: 45, nationality: 'JP', teamId: null, rating: 70, salaryPerRace: 850_000 },
  { id: 'hir', firstName: 'Ryo', lastName: 'Hirakawa', code: 'HIR', number: 39, nationality: 'JP', teamId: null, rating: 70, salaryPerRace: 850_000 },
  { id: 'lat', firstName: 'Nicholas', lastName: 'Latifi', code: 'LAT', number: 21, nationality: 'CA', teamId: null, rating: 62, salaryPerRace: 600_000 },
  { id: 'maz', firstName: 'Nikita', lastName: 'Mazepin', code: 'MAZ', number: 9, nationality: 'RU', teamId: null, rating: 55, salaryPerRace: 400_000 },
];

/** Пул спонсоров: ФИА-нейтральные вымышленные бренды. */
export const SPONSOR_POOL = [
  { id: 'orbital', name: 'Orbital Energy', perPoint: 900_000, perRace: 2_000_000 },
  { id: 'nordvik', name: 'Nordvik Bank', perPoint: 1_200_000, perRace: 1_500_000 },
  { id: 'kryotech', name: 'KryoTech', perPoint: 700_000, perRace: 2_800_000 },
  { id: 'velora', name: 'Velora Watches', perPoint: 1_500_000, perRace: 800_000 },
  { id: 'aeroflux', name: 'AeroFlux Aviation', perPoint: 1_000_000, perRace: 2_200_000 },
  { id: 'monolith', name: 'Monolith Logistics', perPoint: 600_000, perRace: 3_200_000 },
  { id: 'sunreef', name: 'Sunreef Resorts', perPoint: 1_400_000, perRace: 1_000_000 },
  { id: 'ferrum', name: 'Ferrum Steel', perPoint: 800_000, perRace: 2_400_000 },
];
