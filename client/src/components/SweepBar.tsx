import { useEffect, useRef, useState } from 'react';

export interface SweepResult {
  /** Где остановили маркер, 0..1. */
  position: number;
  /** 1 — центр зелёной зоны, 0 — далеко мимо. */
  accuracy: number;
  inside: boolean;
  /** Не нажал вовсе. */
  timedOut: boolean;
}

/**
 * Бегущий маркер с зелёной зоной — общий примитив для квалификации,
 * QTE обгона и разгона батареи.
 */
export function SweepBar({
  sweepMs,
  targetFrom,
  targetTo,
  onStop,
  label,
  color = 'var(--color-accent)',
  running = true,
}: {
  sweepMs: number;
  targetFrom: number;
  targetTo: number;
  onStop: (result: SweepResult) => void;
  label?: string;
  color?: string;
  running?: boolean;
}) {
  const [progress, setProgress] = useState(0);
  const startedAt = useRef(0);
  const frame = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    if (!running) return;
    done.current = false;
    startedAt.current = performance.now();

    const loop = (now: number) => {
      const p = Math.min(1, (now - startedAt.current) / sweepMs);
      setProgress(p);
      if (p >= 1) {
        if (!done.current) {
          done.current = true;
          onStop({ position: 1, accuracy: 0, inside: false, timedOut: true });
        }
        return;
      }
      frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, sweepMs]);

  const stop = () => {
    if (done.current || !running) return;
    done.current = true;
    cancelAnimationFrame(frame.current);
    const position = Math.min(1, (performance.now() - startedAt.current) / sweepMs);
    const centre = (targetFrom + targetTo) / 2;
    const halfWidth = Math.max(0.001, (targetTo - targetFrom) / 2);
    const inside = position >= targetFrom && position <= targetTo;
    // За пределами зоны точность падает вдвое быстрее её ширины.
    const accuracy = Math.max(0, 1 - Math.abs(position - centre) / (halfWidth * 2));
    onStop({ position, accuracy, inside, timedOut: false });
  };

  return (
    <button
      onPointerDown={stop}
      className="relative block h-24 w-full overflow-hidden rounded-2xl border border-line bg-surface2"
    >
      <div
        className="absolute inset-y-0 rounded"
        style={{
          left: `${targetFrom * 100}%`,
          width: `${(targetTo - targetFrom) * 100}%`,
          background: `color-mix(in srgb, ${color} 28%, transparent)`,
          borderLeft: `2px solid ${color}`,
          borderRight: `2px solid ${color}`,
        }}
      />
      {/*
        Осевая метка зоны. Попасть в зону мало — считается близость к центру,
        поэтому целиться нужно именно сюда, и игрок должен эту точку видеть.
      */}
      <div
        className="absolute inset-y-3 w-0.5"
        style={{
          left: `calc(${((targetFrom + targetTo) / 2) * 100}% - 1px)`,
          background: color,
          boxShadow: `0 0 10px ${color}`,
        }}
      />
      <div
        className="absolute inset-y-1 w-1.5 rounded-full bg-text shadow-[0_0_16px_rgba(255,255,255,0.7)]"
        style={{ left: `calc(${progress * 100}% - 3px)` }}
      />
      {label && (
        <span className="display pointer-events-none absolute inset-0 flex items-center justify-center text-xl">
          {label}
        </span>
      )}
    </button>
  );
}
