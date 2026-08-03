import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';

const TONE_STYLES: Record<string, string> = {
  info: 'border-line bg-surface2',
  success: 'border-good/60 bg-good/10',
  warn: 'border-warn/60 bg-warn/10',
  error: 'border-bad/60 bg-bad/10',
};

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  const t = useT();

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col items-center gap-2 p-3">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.button
            key={toast.id}
            layout
            initial={{ opacity: 0, y: -20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onClick={() => dismiss(toast.id)}
            className={`pointer-events-auto max-w-md rounded-xl border px-4 py-3 text-sm font-medium shadow-lg backdrop-blur ${
              TONE_STYLES[toast.tone] ?? TONE_STYLES.info
            }`}
          >
            {t(toast.messageKey, toast.params)}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}
