import React from 'react';
import { X } from 'lucide-react';
import { I18N, type Lang } from '../i18n.ts';

interface RulesModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, lang, onClose }) => {
  if (!open) return null;
  const t = I18N[lang];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#321E14]/55"
    >
      <div className="w-full max-w-xl bg-[#FAF0DC] border-2 border-[#321E14] rounded-3xl shadow-2xl p-6 sm:p-8 max-h-[88vh] overflow-y-auto text-[#321E14]">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#321E14]/20">
          <h2 id="rules-title" className="font-display text-2xl font-extrabold text-[#321E14]">
            {t.rulesModalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.rulesCloseAria}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#321E14] hover:bg-[#FAD282] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm sm:text-[15px] leading-relaxed text-[#4C3427]">
          {t.rulesSections.map((sec) => (
            <div key={sec.title}>
              <h3 className="font-display font-bold text-base text-[#321E14]">
                {sec.title}
              </h3>
              <p className="mt-1">{sec.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 pt-4 border-t border-[#321E14]/20 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-6 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-bold text-sm hover:bg-[#DF4E46] transition-colors cursor-pointer whitespace-nowrap"
          >
            {t.rulesAcknowledge}
          </button>
        </div>
      </div>
    </div>
  );
};
