import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { QteChallenge } from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { api, serverNow } from '../lib/socket.js';
import { SweepBar, type SweepResult } from './SweepBar.js';

const TAP_KINDS = new Set(['SHIFT_UP', 'SHIFT_DOWN', 'DEFEND', 'WET_CORRECTION']);

const KIND_COLOR: Record<string, string> = {
  SHIFT_UP: '#24d07a',
  SHIFT_DOWN: '#ffb020',
  DEFEND: '#ff4d4d',
  WET_CORRECTION: '#2f9bff',
  BATTERY: '#00e0ff',
  OVERTAKE: '#e10600',
};

/** Полноэкранный вызов поверх интерфейса пилота. Реакция считается по серверным часам. */
export function QteOverlay() {
  const challenge = useApp((s) => s.qte);
  const clear = useApp((s) => s.clearQte);
  const [verdict, setVerdict] = useState<string | null>(null);

  if (!challenge) {
    return (
      <AnimatePresence>
        {verdict && <Verdict key="verdict" text={verdict} onDone={() => setVerdict(null)} />}
      </AnimatePresence>
    );
  }

  return (
    <>
      <AnimatePresence>
        {verdict && <Verdict key="verdict" text={verdict} onDone={() => setVerdict(null)} />}
      </AnimatePresence>
      <ChallengeCard
        key={challenge.id}
        challenge={challenge}
        onResolved={(text) => {
          setVerdict(text);
          clear();
        }}
      />
    </>
  );
}

function Verdict({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 900);
    return () => clearTimeout(id);
  }, [onDone]);
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.2 }}
      className="pointer-events-none fixed inset-x-0 top-1/3 z-40 text-center"
    >
      <span className="display text-4xl drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]">{text}</span>
    </motion.div>
  );
}

function ChallengeCard({
  challenge,
  onResolved,
}: {
  challenge: QteChallenge;
  onResolved: (verdict: string) => void;
}) {
  const t = useT();
  const isTap = TAP_KINDS.has(challenge.kind);
  const color = KIND_COLOR[challenge.kind] ?? 'var(--color-accent)';
  const [armed, setArmed] = useState(false);
  const sent = useRef(false);

  // Вызов «загорается» с небольшой задержкой — по абсолютному времени сервера.
  useEffect(() => {
    const delay = Math.max(0, challenge.activeAt - serverNow());
    const id = setTimeout(() => setArmed(true), delay);
    return () => clearTimeout(id);
  }, [challenge.activeAt, challenge.id]);

  const submit = (outcome: 'PERFECT' | 'GOOD' | 'MISS' | 'TIMEOUT', accuracy: number) => {
    if (sent.current) return;
    sent.current = true;
    void api.qteResult({ challengeId: challenge.id, outcome, accuracy });
    onResolved(
      t(
        outcome === 'PERFECT'
          ? 'qte.perfect'
          : outcome === 'GOOD'
            ? 'qte.good'
            : outcome === 'MISS'
              ? 'qte.miss'
              : 'qte.timeout',
      ),
    );
  };

  /* --- Быстрый отклик --- */
  useEffect(() => {
    if (!isTap || !armed) return;
    const id = setTimeout(() => submit('TIMEOUT', 0), challenge.windowMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, isTap, challenge.id]);

  const handleTap = () => {
    if (!armed) {
      // Нажал раньше времени — это промах, а не удача.
      submit('MISS', 0);
      return;
    }
    const reaction = serverNow() - challenge.activeAt;
    const ratio = reaction / challenge.windowMs;
    if (ratio <= 0.4) submit('PERFECT', 1 - ratio);
    else if (ratio <= 1) submit('GOOD', 1 - ratio);
    else submit('TIMEOUT', 0);
  };

  const handleSweep = (result: SweepResult) => {
    if (result.timedOut) submit('TIMEOUT', 0);
    else if (result.inside) submit('PERFECT', result.accuracy);
    else if (result.accuracy > 0.25) submit('GOOD', result.accuracy);
    else submit('MISS', result.accuracy);
  };

  const rivalName = useRivalName(challenge.rivalDriverId);

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className="fixed inset-x-0 bottom-0 z-40 p-4"
    >
      <div className="card overflow-hidden" style={{ borderColor: color }}>
        <div
          className="flex items-baseline justify-between px-4 py-2"
          style={{ background: `color-mix(in srgb, ${color} 22%, transparent)` }}
        >
          <span className="display text-lg" style={{ color }}>
            {t(`qte.${challenge.kind}`)}
          </span>
          {rivalName && <span className="text-xs text-muted">{rivalName}</span>}
        </div>

        <div className="p-4">
          {isTap ? (
            <TapTarget armed={armed} color={color} onTap={handleTap} windowMs={challenge.windowMs} />
          ) : (
            armed && (
              <SweepBar
                sweepMs={challenge.sweepMs}
                targetFrom={challenge.targetFrom}
                targetTo={challenge.targetTo}
                onStop={handleSweep}
                color={color}
                label={t('qte.tap')}
              />
            )
          )}
        </div>
      </div>
    </motion.div>
  );
}

function TapTarget({
  armed,
  color,
  onTap,
  windowMs,
}: {
  armed: boolean;
  color: string;
  onTap: () => void;
  windowMs: number;
}) {
  const t = useT();
  return (
    <button
      onPointerDown={onTap}
      className="relative flex h-28 w-full items-center justify-center overflow-hidden rounded-2xl border-2 transition-colors"
      style={{
        borderColor: armed ? color : 'var(--color-line)',
        background: armed ? `color-mix(in srgb, ${color} 26%, transparent)` : 'var(--color-surface2)',
      }}
    >
      <span className="display text-3xl">{armed ? t('qte.tap') : '···'}</span>
      {armed && (
        <motion.div
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: windowMs / 1000, ease: 'linear' }}
          className="absolute inset-x-0 bottom-0 h-1.5 origin-left"
          style={{ background: color }}
        />
      )}
    </button>
  );
}

function useRivalName(rivalDriverId?: string): string | null {
  const state = useApp((s) => s.state);
  return useMemo(() => {
    if (!rivalDriverId) return null;
    const rival = state?.drivers.find((d) => d.id === rivalDriverId);
    return rival ? `${rival.lastName} #${rival.number}` : null;
  }, [rivalDriverId, state]);
}
