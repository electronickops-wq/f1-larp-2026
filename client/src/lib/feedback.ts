/**
 * Звук и вибрация.
 *
 * Игра идёт в комнате, где смотрят на проектор, а не в телефон. Значит вызов
 * должен доходить до игрока, даже когда экран не перед глазами: короткий тон
 * плюс вибрация. Звуки синтезируются на месте — ни одного лишнего килобайта
 * в бандле и ни одного запроса по мобильной сети.
 *
 * Вибрация есть только на Android: iOS не реализует Vibration API вовсе,
 * поэтому основной канал — звук, а вибрация идёт бонусом.
 */

import { serverNow } from './socket.js';

const STORAGE_SOUND = 'f1larp.sound';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = localStorage.getItem(STORAGE_SOUND) !== 'off';

export function soundEnabled(): boolean {
  return enabled;
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  localStorage.setItem(STORAGE_SOUND, on ? 'on' : 'off');
  if (on) void unlockAudio();
}

/**
 * Браузеры не дают играть звук без жеста пользователя. Дёргается на входе по коду
 * и на первом касании — после этого контекст живёт до конца партии.
 */
export async function unlockAudio(): Promise<void> {
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.22;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') await ctx.resume();
  } catch {
    // Звук — приятное дополнение, а не условие игры.
  }
}

/** Один тон с мягкой атакой и затуханием: щелчки на телефонных динамиках режут слух. */
function tone(freq: number, startAt: number, durationMs: number, gain = 1): void {
  if (!ctx || !master) return;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  const t0 = ctx.currentTime + startAt / 1000;
  const dur = durationMs / 1000;

  osc.type = 'square';
  osc.frequency.value = freq;
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc.connect(env);
  env.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* На iOS метода нет — молча пропускаем. */
  }
}

/**
 * Сигнал ровно в серверный момент, а не в момент прихода пакета.
 * Иначе на медленной сети звук отстанет от того, что видно на экране.
 */
export function scheduleCue(serverAt: number, kind: Cue): ReturnType<typeof setTimeout> {
  const delay = Math.max(0, serverAt - serverNow());
  return setTimeout(() => cue(kind), delay);
}

export type Cue =
  | 'qte'
  | 'qteUrgent'
  | 'pit'
  | 'lightOn'
  | 'lightsOut'
  | 'good'
  | 'miss'
  | 'alert';

/** Единая точка: и звук, и вибрация, и защита от выключенного звука. */
export function cue(kind: Cue): void {
  // Вибрация работает и при выключенном звуке — это разные каналы.
  switch (kind) {
    case 'qte':
      buzz(35);
      break;
    case 'qteUrgent':
      buzz([30, 60, 30]);
      break;
    case 'pit':
      buzz([40, 50, 40]);
      break;
    case 'lightOn':
      buzz(25);
      break;
    case 'lightsOut':
      buzz([0, 90]);
      break;
    case 'good':
      buzz(20);
      break;
    case 'miss':
      buzz([50, 40, 50]);
      break;
    case 'alert':
      buzz([60, 80, 60]);
      break;
  }

  if (!enabled || !ctx) return;

  switch (kind) {
    case 'qte':
      tone(1320, 0, 70);
      break;
    case 'qteUrgent':
      tone(1560, 0, 60);
      tone(1560, 90, 60);
      break;
    case 'pit':
      tone(880, 0, 70);
      tone(1174, 80, 90);
      break;
    // Гашение огней повторяет ритм настоящего старта: пять сигналов и тишина.
    case 'lightOn':
      tone(660, 0, 90, 0.7);
      break;
    case 'lightsOut':
      tone(1760, 0, 220);
      break;
    case 'good':
      tone(1046, 0, 60);
      tone(1568, 60, 110);
      break;
    case 'miss':
      tone(220, 0, 180, 0.8);
      break;
    case 'alert':
      tone(523, 0, 120);
      tone(392, 130, 200);
      break;
  }
}
