import type { TrackDef } from '../types.js';

/**
 * Контуры трасс — замкнутые SVG-пути в системе координат 1000 × 600.
 * Не геодезически точны, но узнаваемы по силуэту и работают с getPointAtLength().
 */
export const TRACKS: TrackDef[] = [
  {
    id: 'melbourne',
    name: 'Albert Park',
    country: 'AU',
    lengthKm: 5.278,
    overtaking: 0.6,
    pitEntry: 0.93,
    path:
      'M 150,420 C 120,330 160,240 250,200 C 340,160 430,175 520,160 ' +
      'C 620,143 700,110 780,140 C 860,170 880,250 850,320 ' +
      'C 820,390 740,420 660,430 C 560,443 470,420 380,450 ' +
      'C 300,477 200,500 150,420 Z',
  },
  {
    id: 'suzuka',
    name: 'Suzuka',
    country: 'JP',
    lengthKm: 5.807,
    overtaking: 0.45,
    pitEntry: 0.95,
    path:
      'M 200,180 C 260,120 360,110 430,160 C 500,210 520,300 590,340 ' +
      'C 660,380 760,370 820,320 C 880,270 870,180 800,150 ' +
      'C 730,120 640,150 600,220 C 560,290 540,380 470,430 ' +
      'C 400,480 300,490 230,450 C 160,410 140,240 200,180 Z',
  },
  {
    id: 'miami',
    name: 'Miami International',
    country: 'US',
    lengthKm: 5.412,
    overtaking: 0.75,
    pitEntry: 0.92,
    path:
      'M 140,300 C 140,220 200,170 280,170 L 620,150 ' +
      'C 700,145 760,180 790,240 C 820,300 800,360 740,395 ' +
      'L 560,470 C 500,495 440,485 400,445 L 260,400 ' +
      'C 190,377 140,360 140,300 Z',
  },
  {
    id: 'silverstone',
    name: 'Silverstone',
    country: 'GB',
    lengthKm: 5.891,
    overtaking: 0.7,
    pitEntry: 0.94,
    path:
      'M 170,250 C 200,170 290,130 380,150 L 560,190 ' +
      'C 620,203 680,180 710,130 C 740,80 810,80 840,130 ' +
      'C 875,188 855,260 800,290 L 640,375 C 590,400 560,440 530,470 ' +
      'C 490,510 420,500 390,455 L 250,380 C 180,342 145,320 170,250 Z',
  },
  {
    id: 'monza',
    name: 'Monza',
    country: 'IT',
    lengthKm: 5.793,
    overtaking: 0.85,
    pitEntry: 0.96,
    path:
      'M 160,120 L 700,105 C 780,102 830,140 840,200 ' +
      'C 852,270 820,330 760,350 L 300,470 C 220,492 160,455 155,390 ' +
      'C 150,330 190,300 250,290 L 330,275 C 380,266 390,220 350,200 ' +
      'L 200,180 C 160,165 150,140 160,120 Z',
  },
  {
    id: 'yas_marina',
    name: 'Yas Marina',
    country: 'AE',
    lengthKm: 5.281,
    overtaking: 0.55,
    pitEntry: 0.9,
    path:
      'M 200,150 L 640,140 C 720,138 770,175 780,235 ' +
      'C 790,300 750,345 690,360 L 560,390 C 520,400 510,435 540,455 ' +
      'L 620,470 C 660,480 660,510 620,515 L 300,500 ' +
      'C 200,495 150,455 155,390 C 160,330 210,305 270,300 ' +
      'L 380,285 C 430,278 440,235 400,215 L 230,190 ' +
      'C 190,180 180,160 200,150 Z',
  },
];

/** Календарь: [сезон 1, сезон 2], по три трассы. */
export const DEFAULT_CALENDAR: string[][] = [
  ['melbourne', 'suzuka', 'miami'],
  ['silverstone', 'monza', 'yas_marina'],
];

export function getTrack(id: string): TrackDef {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0]!;
}
