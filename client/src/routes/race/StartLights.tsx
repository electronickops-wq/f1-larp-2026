import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { START_LIGHTS } from '@f1/shared';
import { useApp } from '../../lib/store.js';
import { useT } from '../../lib/i18n.js';
import { api, serverNow } from '../../lib/socket.js';

const { count: LIGHT_COUNT, stepMs: LIGHT_STEP_MS } = START_LIGHTS;

/**
 * Гашение огней. Тайминг у всех одинаковый, потому что считается от серверного
 * времени с поправкой на сдвиг часов устройства — пинг преимущества не даёт.
 */
export function StartLights() {
  const t = useT();
  const lights = useApp((s) => s.lights);
  const state = useApp((s) => s.state);
  const me = useApp((s) => s.me);

  const [lit, setLit] = useState(0);
  const [out, setOut] = useState(false);
  const [verdict, setVerdict] = useState<string | null>(null);
  const pressed = useRef(false);

  const driver = state?.drivers.find((d) => d.id === me?.driverId);
  const team = state?.teams.find((x) => x.id === driver?.teamId);
  const race = state?.race;

  useEffect(() => {
    pressed.current = false;
    setVerdict(null);
    setLit(0);
    setOut(false);
    if (!lights) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= LIGHT_COUNT; i++) {
      const at = lights.sequenceStartAt + i * LIGHT_STEP_MS - serverNow();
      timers.push(setTimeout(() => setLit(i), Math.max(0, at)));
    }
    timers.push(
      setTimeout(() => {
        setLit(0);
        setOut(true);
      }, Math.max(0, lights.lightsOutAt - serverNow())),
    );
    return () => timers.forEach(clearTimeout);
  }, [lights?.sequenceStartAt, lights?.lightsOutAt]);

  const press = () => {
    if (pressed.current || !lights) return;
    pressed.current = true;
    const now = serverNow();
    void api.startReaction(now).then((ack) => {
      if (ack.messageKey) setVerdict(t(ack.messageKey, ack.params));
    });
    if (now < lights.lightsOutAt) setVerdict(t('race.jumpStart'));
  };

  const waiting = !lights || race?.status === 'GRID' || race?.status === 'RED_FLAG';

  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center px-5">
      <div className="mb-8 flex gap-2.5">
        {Array.from({ length: LIGHT_COUNT }, (_, i) => (
          <div
            key={i}
            className="size-11 rounded-full border-2 transition-all duration-150"
            style={{
              borderColor: 'rgba(255,255,255,0.12)',
              background: i < lit ? '#ff1a1a' : '#16181f',
              boxShadow: i < lit ? '0 0 22px rgba(255,26,26,0.75)' : 'none',
            }}
          />
        ))}
      </div>

      {waiting ? (
        <p className="text-sm text-muted">{t('race.lights')}</p>
      ) : (
        <motion.button
          onPointerDown={press}
          animate={out ? { scale: [1, 1.06, 1] } : {}}
          transition={{ duration: 0.35 }}
          className="flex size-56 items-center justify-center rounded-full border-4 text-center transition-colors"
          style={{
            borderColor: out ? 'var(--color-good)' : team?.color ?? 'var(--color-line)',
            background: out
              ? 'color-mix(in srgb, var(--color-good) 26%, transparent)'
              : 'var(--color-surface)',
          }}
        >
          <span className="display text-4xl">{out ? t('race.go') : t('race.lights')}</span>
        </motion.button>
      )}

      {verdict && <div className="display mt-6 text-xl">{verdict}</div>}

      {race?.status === 'RED_FLAG' && (
        <div className="display mt-8 rounded-lg bg-bad/15 px-4 py-2 text-lg text-bad">
          {t('race.event.redFlag')}
        </div>
      )}
    </div>
  );
}
