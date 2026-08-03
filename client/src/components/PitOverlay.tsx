import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { api } from '../lib/socket.js';

/** Расположение пяти гаек по кругу колеса. */
const NUT_ANGLES = [-90, -18, 54, 126, 198];

/**
 * Мини-игра пит-стопа для директора: жать гайки по возрастанию номеров.
 * Ошибка сбрасывает прогресс и стоит времени — ровно как в боксах.
 */
export function PitOverlay() {
  const t = useT();
  const challenge = useApp((s) => s.pit);
  const clear = useApp((s) => s.clearPit);
  const state = useApp((s) => s.state);

  const [step, setStep] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [shake, setShake] = useState(false);
  const startedAt = useRef(0);
  const sent = useRef(false);

  useEffect(() => {
    if (!challenge) return;
    setStep(0);
    setMistakes(0);
    sent.current = false;
    startedAt.current = performance.now();
  }, [challenge?.id]);

  // Если директор завис — отправляем то, что успел, чтобы гонка не ждала.
  useEffect(() => {
    if (!challenge) return;
    const id = setTimeout(() => finish(true), challenge.limitMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id]);

  if (!challenge) return null;

  const driver = state?.drivers.find((d) => d.id === challenge.driverId);

  const finish = (timedOut = false) => {
    if (sent.current || !challenge) return;
    sent.current = true;
    const elapsed = timedOut ? challenge.limitMs : performance.now() - startedAt.current;
    void api.pitResult({
      challengeId: challenge.id,
      elapsedMs: Math.round(elapsed),
      mistakes: timedOut ? mistakes + 2 : mistakes,
    });
    clear();
  };

  const tap = (nutIndex: number) => {
    if (sent.current) return;
    if (challenge.order[step] === nutIndex) {
      const next = step + 1;
      setStep(next);
      if (next >= challenge.order.length) finish();
      return;
    }
    setMistakes((m) => m + 1);
    setStep(0);
    setShake(true);
    setTimeout(() => setShake(false), 260);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-bg/95 p-6 backdrop-blur">
      <div className="display text-2xl">{t('pit.title')}</div>
      <div className="mt-1 text-sm text-muted">
        {driver ? `#${driver.number} ${driver.lastName}` : ''}
      </div>
      <p className="mt-2 text-xs text-muted">{t('pit.hint')}</p>

      <motion.div
        animate={shake ? { x: [0, -10, 10, -6, 0] } : {}}
        transition={{ duration: 0.26 }}
        className="relative mt-8 size-72 rounded-full border-8 border-line bg-surface"
      >
        <div className="absolute inset-6 rounded-full border-4 border-surface2" />
        {challenge.labels.map((label, index) => {
          const angle = (NUT_ANGLES[index] ?? 0) * (Math.PI / 180);
          const radius = 104;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          const doneOrder = challenge.order.slice(0, step);
          const done = doneOrder.includes(index);
          return (
            <button
              key={index}
              onPointerDown={() => tap(index)}
              className="absolute flex size-16 items-center justify-center rounded-full border-2 text-xl font-black transition-colors"
              style={{
                left: `calc(50% + ${x}px - 32px)`,
                top: `calc(50% + ${y}px - 32px)`,
                borderColor: done ? 'var(--color-good)' : 'var(--color-line)',
                background: done ? 'color-mix(in srgb, var(--color-good) 30%, transparent)' : 'var(--color-surface2)',
                color: done ? 'var(--color-good)' : 'var(--color-text)',
              }}
            >
              {label}
            </button>
          );
        })}
      </motion.div>

      <div className="mt-8 flex gap-1.5">
        {challenge.order.map((_, i) => (
          <div
            key={i}
            className="h-1.5 w-10 rounded-full"
            style={{ background: i < step ? 'var(--color-good)' : 'var(--color-line)' }}
          />
        ))}
      </div>

      {mistakes > 0 && <div className="mt-4 text-sm text-bad">{t('pit.mistake')}</div>}
    </div>
  );
}
