import React from 'react';
import { LANG_OPTIONS, type Lang } from '../i18n.ts';

interface LanguageSwitcherProps {
  lang: Lang;
  onChange: (lang: Lang) => void;
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  lang,
  onChange,
  compact = false,
}) => {
  return (
    <div
      role="group"
      aria-label="Language"
      className={`inline-flex items-center gap-0.5 p-1 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/45 shadow-md shrink-0 ${
        compact ? 'h-10 sm:h-11' : 'h-10 sm:h-11'
      }`}
    >
      {LANG_OPTIONS.map((opt) => {
        const active = lang === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => onChange(opt.code)}
            aria-pressed={active}
            className={`${
              compact
                ? 'h-8 sm:h-9 px-1.5 sm:px-2.5 text-[11px] sm:text-xs'
                : 'h-8 sm:h-9 px-2 sm:px-2.5 text-xs'
            } rounded-xl font-mono font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              active
                ? 'bg-[#321E14] text-[#FAF0DC]'
                : 'text-[#321E14] hover:bg-[#FAD282]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
