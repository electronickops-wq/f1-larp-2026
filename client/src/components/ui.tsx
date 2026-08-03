import type { ReactNode } from 'react';
import { formatMoney } from '@f1/shared';
import { useT } from '../lib/i18n.js';

export function Section({
  title,
  subtitle,
  children,
  accent,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  accent?: string;
}) {
  return (
    <section className="card overflow-hidden">
      <div
        className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3"
        style={accent ? { borderLeft: `3px solid ${accent}` } : undefined}
      >
        <h2 className="display text-sm">{title}</h2>
        {subtitle && <span className="text-[11px] text-muted">{subtitle}</span>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** Полоса репутации 0..100 — главный визуальный индикатор статуса. */
export function ReputationBar({ value, color }: { value: number; color?: string }) {
  const safe = Math.max(0, Math.min(100, value));
  const tone = safe >= 70 ? 'var(--color-good)' : safe >= 40 ? 'var(--color-warn)' : 'var(--color-bad)';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface2">
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${safe}%`, background: color ?? tone }}
      />
    </div>
  );
}

export function StatStrip({
  money,
  reputation,
  color,
}: {
  money: number;
  reputation: number;
  color?: string;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="card-2 px-3 py-2.5">
        <div className="text-[10px] font-semibold uppercase tracking-widest text-muted">
          {t('common.money')}
        </div>
        <div className="num mt-0.5 text-xl font-bold">
          {money < 0 ? '•••' : formatMoney(money)}
        </div>
      </div>
      <div className="card-2 px-3 py-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted">
            {t('common.reputation')}
          </span>
          <span className="num text-sm font-bold">{reputation}</span>
        </div>
        <div className="mt-2">
          <ReputationBar value={reputation} color={color} />
        </div>
      </div>
    </div>
  );
}

export function Row({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 py-2.5 last:border-0">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-[11px] text-muted">{hint}</div>}
      </div>
      <div className="shrink-0 text-sm font-semibold">{value}</div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="py-4 text-center text-sm text-muted">{text}</p>;
}
