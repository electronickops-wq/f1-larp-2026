import { LANGS } from '@f1/shared';
import { useApp } from '../lib/store.js';

export function LangSwitch({ compact = false }: { compact?: boolean }) {
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);

  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-line">
      {LANGS.map((code) => (
        <button
          key={code}
          onClick={() => setLang(code)}
          className={`px-3 ${compact ? 'py-1 text-xs' : 'py-1.5 text-sm'} font-semibold uppercase transition-colors ${
            lang === code ? 'bg-accent text-[#06222a]' : 'bg-transparent text-muted hover:text-text'
          }`}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
