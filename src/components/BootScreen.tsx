import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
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
      <div className="absolute inset-0 bg-gradient-to-t from-[#080617]/80 via-[#080617]/10 to-[#080617]/30" />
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
  const [timedFallbackReady, setTimedFallbackReady] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);
  const dismissedRef = useRef(false);
  const completeTimerRef = useRef<number | null>(null);
  const onStartLeaveRef = useRef(onStartLeave);
  onStartLeaveRef.current = onStartLeave;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const internalParallaxRef = useRef<HTMLDivElement | null>(null);
  const parallaxRef = externalParallaxRef ?? internalParallaxRef;

  const effectiveReady = sceneReady || timedFallbackReady;

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    soundFx.unlock();
    setLeaving(true);
    onStartLeaveRef.current?.();
    completeTimerRef.current = window.setTimeout(() => {
      completeTimerRef.current = null;
      onCompleteRef.current();
    }, 480);
  }, []);

  useEffect(() => {
    return () => {
      if (completeTimerRef.current !== null) {
        window.clearTimeout(completeTimerRef.current);
      }
    };
  }, []);

  // Dwell briefly once 3D scene reports ready, with safety floor for restricted WebGL contexts
  useEffect(() => {
    if (sceneReady) {
      const autoTimer = window.setTimeout(() => {
        dismiss();
      }, 2400);
      return () => window.clearTimeout(autoTimer);
    }

    const fallbackTimer = window.setTimeout(() => {
      setTimedFallbackReady(true);
      dismiss();
    }, 5200);

    return () => {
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
        if (effectiveReady) dismiss();
      }}
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden text-[#FAF0DC] transition-opacity duration-500 p-3 sm:p-6 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:pt-[max(1.5rem,env(safe-area-inset-top))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] [@media(max-height:500px)]:p-2 ${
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

      {/* Top Header: Cleanly separated from center 3D orbit */}
      <header
        className="relative z-10 flex items-center justify-between gap-2 min-w-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#140F34]/75 border border-[#FAF0DC]/20 backdrop-blur-md shadow-lg min-w-0 flex-1 max-w-fit">
          <Sparkles className="w-3.5 h-3.5 text-[#FAD282] shrink-0" />
          <span className="text-[11px] sm:text-xs font-bold tracking-wide text-[#FAF0DC] truncate">
            {t.brandSubtitle}
          </span>
        </div>

        <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
      </header>

      {/* Bottom Dedicated Whimsical Cosmic 3D Loading Panel (leaves center 3D scene open at 375px+) */}
      <div
        className="relative z-10 w-full max-w-md mx-auto rounded-3xl bg-[#FAF0DC]/95 border-2 border-[#321E14] shadow-2xl p-3.5 sm:p-5 [@media(max-height:500px)]:p-3 text-[#321E14] space-y-3 [@media(max-height:500px)]:space-y-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          {!iconFailed && (
            <img
              src={gameIconImg}
              alt={t.brandTitle}
              referrerPolicy="no-referrer"
              onError={() => setIconFailed(true)}
              className="w-11 h-11 sm:w-14 sm:h-14 [@media(max-height:500px)]:w-10 [@media(max-height:500px)]:h-10 rounded-2xl border-2 border-[#321E14] object-cover shadow-md shrink-0 bg-[#FAF0DC]"
            />
          )}
          <div className="min-w-0">
            <h1 className="font-display text-xl min-[380px]:text-2xl sm:text-3xl [@media(max-height:500px)]:text-lg font-black tracking-tight text-[#321E14] leading-tight truncate">
              {t.brandTitle}
            </h1>
            <p className="text-xs font-bold text-[#5B4435] truncate">
              {effectiveReady ? t.bootReady : t.bootLoading}
            </p>
          </div>
        </div>

        {/* Authentic state-driven progress bar: indeterminate while loading WebGL, full when sceneReady */}
        <div
          role="progressbar"
          aria-busy={!effectiveReady}
          aria-valuetext={effectiveReady ? t.bootReady : t.bootLoading}
          className="relative h-2 w-full rounded-full bg-[#321E14]/15 overflow-hidden"
        >
          {effectiveReady ? (
            <div className="h-full w-full rounded-full bg-gradient-to-r from-[#FAD282] via-[#F15F57] to-[#C3DCCA] transition-all duration-300 ease-out" />
          ) : (
            <div className="h-full w-full rounded-full bg-gradient-to-r from-[#FAD282] via-[#F15F57] to-[#C3DCCA] animate-boot-indeterminate" />
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] font-medium text-[#5B4435] tracking-wide truncate">
            © 2026 diaryofagianna
          </span>

          <button
            type="button"
            onClick={dismiss}
            className="min-h-[44px] px-4 sm:px-5 py-2 rounded-2xl bg-[#F15F57] hover:bg-[#DF4E46] active:scale-[0.98] border border-[#321E14] text-[#FAF0DC] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 sm:gap-2 shadow-md transition-transform duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#321E14]"
          >
            <span>{t.bootEnter}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
