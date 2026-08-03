import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { QteChallenge, QteKind } from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { api, serverNow } from '../lib/socket.js';
import { SweepBar, type SweepResult } from './SweepBar.js';

/**
 * Пульт пилота.
 *
 * Кнопки висят на экране всю гонку и никуда не прыгают — рука лежит там, где
 * надо, и всё решает реакция, а не поиск глазами выскочившей мишени. Когда
 * приходит вызов, нужная кнопка загорается: жать надо именно её, промах по
 * соседней засчитывается как ошибка пилота.
 *
 * Обгон и батарея остались интервальными, но зона попадания сузилась, а «идеально»
 * теперь даётся только за середину зоны. Расширяет её прокачка эргономики кокпита.
 */

/** Кнопки пульта в порядке отображения. */
const DECK: { kind: QteKind; labelKey: string; color: string }[] = [
  { kind: 'SHIFT_DOWN', labelKey: 'qte.deck.down', color: '#ffb020' },
  { kind: 'SHIFT_UP', labelKey: 'qte.deck.up', color: '#24d07a' },
  { kind: 'DEFEND', labelKey: 'qte.deck.defend', color: '#ff4d4d' },
  { kind: 'WET_CORRECTION', labelKey: 'qte.deck.wet', color: '#2f9bff' },
];

const KIND_COLOR: Record<string, string> = {
  SHIFT_UP: '#24d07a',
  SHIFT_DOWN: '#ffb020',
  DEFEND: '#ff4d4d',
  WET_CORRECTION: '#2f9bff',
  BATTERY: '#00e0ff',
  OVERTAKE: '#e10600',
};

/** Интервальные вызовы рисуются отдельной полосой, а не кнопкой пульта. */
const INTERVAL_KINDS = new Set<QteKind>(['OVERTAKE', 'BATTERY']);

export function QteOverlay() {
  const challenge = useApp((s) => s.qte);
  const clear = useApp((s) => s.clearQte);
  const [verdict, setVerdict] = useState<string | null>(null);

  const interval = challenge && INTERVAL_KINDS.has(challenge.kind) ? challenge : null;
  const deckCall = challenge && !INTERVAL_KINDS.has(challenge.kind) ? challenge : null;

  const resolve = (text: string) => {
    setVerdict(text);
    clear();
  };

  return (
    <>
      <AnimatePresence>
        {verdict && <Verdict key="verdict" text={verdict} onDone={() => setVerdict(null)} />}
      </AnimatePresence>

      <AnimatePresence>
        {interval && <IntervalCall key={interval.id} challenge={interval} onResolved={resolve} />}
      </AnimatePresence>

      <ControlDeck challenge={deckCall} onResolved={resolve} />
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

/* ------------------------------------------------------------------ */
/*  Постоянный пульт                                                   */
/* ------------------------------------------------------------------ */

function ControlDeck({
  challenge,
  onResolved,
}: {
  challenge: QteChallenge | null;
  onResolved: (verdict: string) => void;
}) {
  const t = useT();
  const [armed, setArmed] = useState(false);
  const sent = useRef<string | null>(null);

  // Вызов загорается по серверным часам: у всех одновременно, пинг не помогает.
  useEffect(() => {
    setArmed(false);
    if (!challenge) return;
    const delay = Math.max(0, challenge.activeAt - serverNow());
    const id = setTimeout(() => setArmed(true), delay);
    return () => clearTimeout(id);
  }, [challenge?.id, challenge?.activeAt]);

  const submit = (outcome: 'PERFECT' | 'GOOD' | 'MISS' | 'TIMEOUT', accuracy: number) => {
    if (!challenge || sent.current === challenge.id) return;
    sent.current = challenge.id;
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

  // Не успел — вызов закрывается сам.
  useEffect(() => {
    if (!challenge || !armed) return;
    const id = setTimeout(() => submit('TIMEOUT', 0), challenge.windowMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, challenge?.id]);

  const press = (kind: QteKind) => {
    if (!challenge) return;
    // Нажатие не по той кнопке — ошибка пилота, а не бесплатная попытка.
    if (kind !== challenge.kind || !armed) {
      submit('MISS', 0);
      return;
    }
    const ratio = (serverNow() - challenge.activeAt) / challenge.windowMs;
    // Окно узкое: на «идеально» остаётся лишь первая четверть.
    if (ratio <= 0.25) submit('PERFECT', 1 - ratio);
    else if (ratio <= 1) submit('GOOD', Math.max(0, 1 - ratio));
    else submit('TIMEOUT', 0);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 p-2 backdrop-blur">
      <div className="grid grid-cols-4 gap-2">
        {DECK.map((button) => {
          const live = challenge?.kind === button.kind && armed;
          const pending = challenge?.kind === button.kind && !armed;
          return (
            <button
              key={button.kind}
              onPointerDown={() => press(button.kind)}
              className="relative flex h-20 flex-col items-center justify-center rounded-xl border-2 text-center transition-all duration-75"
              style={{
                borderColor: live ? button.color : 'var(--color-line)',
                background: live
                  ? button.color
                  : pending
                    ? `color-mix(in srgb, ${button.color} 18%, transparent)`
                    : 'var(--color-surface)',
                color: live ? '#08090d' : 'var(--color-muted)',
                transform: live ? 'scale(1.04)' : 'scale(1)',
                boxShadow: live ? `0 0 26px ${button.color}` : 'none',
              }}
            >
              <span className="text-[11px] font-black uppercase leading-tight tracking-wide">
                {t(button.labelKey)}
              </span>
              {live && (
                <motion.span
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: (challenge?.windowMs ?? 800) / 1000, ease: 'linear' }}
                  className="absolute inset-x-2 bottom-2 h-1 origin-left rounded bg-black/45"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Интервальные вызовы: обгон и батарея                               */
/* ------------------------------------------------------------------ */

function IntervalCall({
  challenge,
  onResolved,
}: {
  challenge: QteChallenge;
  onResolved: (verdict: string) => void;
}) {
  const t = useT();
  const color = KIND_COLOR[challenge.kind] ?? 'var(--color-accent)';
  const [armed, setArmed] = useState(false);
  const sent = useRef(false);
  const rivalName = useRivalName(challenge.rivalDriverId);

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

  /**
   * «Идеально» даётся только за середину зоны: задеть край — уже не то же самое,
   * что попасть в центр. Точность считает SweepBar от центра интервала.
   */
  const handleSweep = (result: SweepResult) => {
    if (result.timedOut) {
      submit('TIMEOUT', 0);
      return;
    }
    if (!result.inside) {
      submit('MISS', result.accuracy);
      return;
    }
    submit(result.accuracy >= 0.65 ? 'PERFECT' : 'GOOD', result.accuracy);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className="fixed inset-x-0 bottom-24 z-40 p-3"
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
          {armed && (
            <SweepBar
              sweepMs={challenge.sweepMs}
              targetFrom={challenge.targetFrom}
              targetTo={challenge.targetTo}
              onStop={handleSweep}
              color={color}
              label={t('qte.tap')}
            />
          )}
        </div>
      </div>
    </motion.div>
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
