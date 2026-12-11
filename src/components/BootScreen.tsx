import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { I18N, type Lang } from '../i18n.ts';
import { soundFx } from '../utils/sound.ts';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';

interface BootScreenProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  sceneReady: boolean;
  onComplete: () => void;
}

const BOOT_ART_SRC = `${import.meta.env.BASE_URL}assets/aistudio/676219257353061.6ad8e40927ef1_58b09215.jpg`;

export const BootScreen: React.FC<BootScreenProps> = ({
  lang,
  onChangeLang,
  sceneReady,
  onComplete,
}) => {
  const t = I18N[lang];
  const [imgFailed, setImgFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0.18);
  const dismissedRef = useRef(false);

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    soundFx.unlock();
    setLeaving(true);
    window.setTimeout(() => {
      onComplete();
    }, 480);
  }, [onComplete]);

  // Smoothly advance visual readiness bar while 3D scene compiles, then settle at 100%
  useEffect(() => {
    if (sceneReady) {
      setProgress(1);
      const autoTimer = window.setTimeout(() => {
        dismiss();
      }, 1450);
      return () => window.clearTimeout(autoTimer);
    }

    const rampTimer = window.setInterval(() => {
      setProgress((prev) => (prev < 0.84 ? Math.min(0.84, prev + 0.08) : prev));
    }, 180);

    // Safety floor so slow or restricted WebGL devices never stall on boot
    const fallbackTimer = window.setTimeout(() => {
      setProgress(1);
      dismiss();
    }, 4500);

    return () => {
      window.clearInterval(rampTimer);
      window.clearTimeout(fallbackTimer);
    };
  }, [sceneReady, dismiss]);

  // Allow Enter / Space / Escape to enter immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismiss]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.brandTitle}
      onClick={() => {
        if (sceneReady) dismiss();
      }}
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#09071A] text-[#FAF0DC] transition-opacity duration-500 ${
        leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Cosmic artwork backdrop with fallback gradient */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 32% 48%, #21205A 0%, #100C2E 52%, #070514 100%)',
        }}
      >
        {!imgFailed && (
          <img
            src={BOOT_ART_SRC}
            alt={t.bootImageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center animate-boot-drift select-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#080617]/95 via-[#080617]/30 to-[#080617]/45" />
      </div>

      {/* Top minimal row: language switcher */}
      <div
        className="relative z-10 flex items-center justify-end p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
      </div>

      {/* Bottom focal lockup */}
      <div
        className="relative z-10 w-full max-w-xl mx-auto px-6 pb-[max(2rem,env(safe-area-inset-bottom))] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1">
          <p className="text-sm sm:text-base font-bold text-[#FAD282] tracking-wide">
            {t.brandSubtitle}
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-[#FAF0DC] text-balance leading-tight">
            {t.brandTitle}
          </h1>
        </div>

        {/* Compositor-only readiness bar */}
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="h-1.5 w-full rounded-full bg-[#FAF0DC]/18 overflow-hidden"
        >
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#FAD282] via-[#F15F57] to-[#C3DCCA] transition-transform duration-300 ease-out"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>

        <div className="flex items-center justify-between gap-4 pt-1">
          <span className="text-xs sm:text-sm font-medium text-[#FAF0DC]/85 truncate">
            {sceneReady ? t.bootReady : t.bootLoading}
          </span>

          <button
            type="button"
            onClick={dismiss}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F15F57] hover:bg-[#e15048] active:scale-[0.98] text-[#FAF0DC] text-sm font-extrabold inline-flex items-center gap-2 shadow-lg transition-transform duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAD282]"
          >
            <span>{t.bootEnter}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <p className="pt-1 text-[11px] font-medium text-[#FAF0DC]/65 tracking-wide">
          © 2026 diaryofagianna. All rights reserved.
        </p>
      </div>
    </div>
  );
};
