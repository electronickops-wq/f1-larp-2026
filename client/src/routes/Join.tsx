import { useState } from 'react';
import { motion } from 'framer-motion';
import { useApp } from '../lib/store.js';
import { useT } from '../lib/i18n.js';
import { LangSwitch } from '../components/LangSwitch.js';

export function Join() {
  const t = useT();
  const login = useApp((s) => s.login);
  const pending = useApp((s) => s.authPending);
  const error = useApp((s) => s.authError);
  const connected = useApp((s) => s.connected);
  const [code, setCode] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    await login(code.trim());
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6">
      {/* Фон в духе стартовой заставки трансляции */}
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -left-40 top-[-20%] size-[560px] rounded-full bg-brand/25 blur-[120px]" />
        <div className="absolute -right-32 bottom-[-25%] size-[520px] rounded-full bg-accent/15 blur-[120px]" />
      </div>

      <div className="absolute right-4 top-4">
        <LangSwitch />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="relative w-full max-w-sm"
      >
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 h-1 w-16 rounded-full bg-brand" />
          <h1 className="display text-3xl leading-none">{t('join.title')}</h1>
          <p className="mt-3 text-sm text-muted">{t('join.subtitle')}</p>
        </div>

        <form onSubmit={submit} className="card p-5">
          <input
            className="input num text-center text-2xl font-bold uppercase tracking-[0.18em]"
            placeholder={t('join.placeholder')}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
          />

          {error && <p className="mt-3 text-center text-sm text-bad">{t(error)}</p>}

          <button
            type="submit"
            disabled={pending || !connected || !code.trim()}
            className="btn btn-primary mt-4 w-full py-3.5 text-base"
          >
            {pending ? t('common.loading') : t('join.button')}
          </button>

          {!connected && (
            <p className="mt-3 text-center text-xs text-muted">{t('common.waiting')}</p>
          )}
        </form>
      </motion.div>
    </div>
  );
}
