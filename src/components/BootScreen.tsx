import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { I18N, type Lang } from '../i18n.ts';
import { soundFx } from '../utils/sound.ts';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';
import gameIconImg from '../assets/images/game_icon_cocangua_1796980152671.jpg';

interface BootScreenProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  sceneReady: boolean;
  parallaxRef?: React.RefObject<HTMLDivElement | null>;
  onStartLeave?: () => void;
  onComplete: () => void;
}

export const BOOT_ART_SRC = `${import.meta.env.BASE_URL}assets/aistudio/676219257353061.6ad8e40927ef1_58b09215.jpg`;

export const BootArtBackdrop: React.FC<{
  alt: string;
  parallaxRef?: React.RefObject<HTMLDivElement | null>;
}> = ({ alt, parallaxRef }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 32% 48%, #21205A 0%, #100C2E 52%, #070514 100%)',
      }}
    >
      <div
        ref={parallaxRef}
        className="w-full h-full transition-transform duration-200 ease-out"
        style={{ transform: 'perspective(1200px) rotateX(0deg) rotateY(0deg)' }}
      >
        {!imgFailed && (
          <img
            src={BOOT_ART_SRC}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center animate-boot-drift select-none"
          />
        )}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-[#080617]/88 via-[#080617]/20 to-[#080617]/35" />
    </div>
  );
};

export const BootScreen: React.FC<BootScreenProps> = ({
  lang,
  onChangeLang,
  sceneReady,
  parallaxRef: externalParallaxRef,
  onStartLeave,
  onComplete,
}) => {
  const t = I18N[lang];
  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0.18);
  const [imgFailed, setImgFailed] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);
  const dismissedRef = useRef(false);
  const internalParallaxRef = useRef<HTMLDivElement | null>(null);
  const parallaxRef = externalParallaxRef ?? internalParallaxRef;

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    soundFx.unlock();
    setLeaving(true);
    onStartLeave?.();
    window.setTimeout(() => {
      onComplete();
    }, 480);
  }, [onComplete, onStartLeave]);

  // Smoothly advance visual readiness bar while 3D scene compiles, then dwell briefly to enjoy 3D orbit
  useEffect(() => {
    if (sceneReady) {
      setProgress(1);
      const autoTimer = window.setTimeout(() => {
        dismiss();
      }, 2800);
      return () => window.clearTimeout(autoTimer);
    }

    const rampTimer = window.setInterval(() => {
      setProgress((prev) => (prev < 0.84 ? Math.min(0.84, prev + 0.08) : prev));
    }, 180);

    // Safety floor so slow or restricted WebGL devices never stall on boot
    const fallbackTimer = window.setTimeout(() => {
      setProgress(1);
      dismiss();
    }, 5200);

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

  // Subtle compositor-only 3D tilt parallax on mouse/touch move
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = parallaxRef.current;
    if (!el) return;
    const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
    const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
    el.style.transform = `perspective(1200px) rotateX(${(-ny * 5).toFixed(2)}deg) rotateY(${(nx * 6).toFixed(2)}deg) translate3d(${(-nx * 14).toFixed(1)}px, ${(-ny * 10).toFixed(1)}px, 0)`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.brandTitle}
      onPointerMove={handlePointerMove}
      onClick={() => {
        if (sceneReady) dismiss();
      }}
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden text-[#FAF0DC] transition-opacity duration-500 ${
        leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* During active boot, background stays transparent so z-10 3D horses orbit over z-0 artwork; on exit, crossfade smoothly */}
      {leaving && (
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
        </div>
      )}

      {/* Subtle bottom legibility scrim without hiding the moving 3D stars & horses */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#080617]/92 via-[#080617]/15 to-[#080617]/30" />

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
        <div className="flex items-center gap-3.5 sm:gap-4">
          {!iconFailed && (
            <img
              src={gameIconImg}
              alt={t.brandTitle}
              referrerPolicy="no-referrer"
              onError={() => setIconFailed(true)}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-2 border-[#FAD282]/80 object-cover shadow-xl shrink-0 bg-[#FAF0DC]"
            />
          )}
          <div className="space-y-1 min-w-0">
            <p className="text-sm sm:text-base font-bold text-[#FAD282] tracking-wide">
              {t.brandSubtitle}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-[#FAF0DC] text-balance leading-tight">
              {t.brandTitle}
            </h1>
          </div>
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
