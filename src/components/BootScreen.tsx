import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, LoaderCircle } from 'lucide-react';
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

export const BOOT_ART_SRC = \`\${import.meta.env.BASE_URL}assets/aistudio/676219257353061.6ad8e40927ef1_58b09215.jpg\`;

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
  const [iconFailed, setIconFailed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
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

  // Use an indeterminate indicator while WebGL initializes; only show completion when the scene is ready.
  useEffect(() => {
    if (sceneReady) {
      const autoTimer = window.setTimeout(() => {
        dismiss();
      }, 1600);
      return () => window.clearTimeout(autoTimer);
    }

    // Safety fallback for restricted WebGL devices that do not report scene readiness.
    const fallbackTimer = window.setTimeout(() => {
      dismiss();
    }, 5200);

    return () => window.clearTimeout(fallbackTimer);
  }, [sceneReady, dismiss]);

  // Allow Enter / Space / Escape to enter immediately.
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

  // Subtle compositor-only 3D tilt parallax on mouse/touch move.
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = parallaxRef.current;
    if (!el) return;
    const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
    const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
    el.style.transform =
      'perspective(1200px) rotateX(' +
      (-ny * 5).toFixed(2) +
      'deg) rotateY(' +
      (nx * 6).toFixed(2) +
      'deg) translate3d(' +
      (-nx * 14).toFixed(1) +
      'px, ' +
      (-ny * 10).toFixed(1) +
      'px, 0)';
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
      className={
        'fixed inset-0 z-50 flex flex-col justify-between overflow-hidden text-[#FAF0DC] transition-opacity duration-500 ' +
        (leaving ? 'opacity-0 pointer-events-none' : 'opacity-100')
      }
    >
      {/* Keep the artwork continuous while the 3D showcase transitions into the Home screen. */}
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

      <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#080617]/20 via-[#080617]/5 to-[#080617]/55" />

      {/* A single intentional header replaces the Home controls underneath the boot layer. */}
      <header className="relative z-10 flex items-center justify-between gap-3 px-4 pt-4 sm:px-7 sm:pt-6">
        <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#FAD282]/20 bg-[#0B0A22]/55 px-3 py-2 shadow-xl backdrop-blur-xl">
          {!iconFailed ? (
            <img
              src={gameIconImg}
              alt={t.brandTitle}
              referrerPolicy="no-referrer"
              onError={() => setIconFailed(true)}
              className="h-10 w-10 shrink-0 rounded-xl border border-[#FAD282]/65 bg-[#FAF0DC] object-cover shadow-lg sm:h-12 sm:w-12"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FAD282]/65 bg-gradient-to-br from-[#FAD282] to-[#F15F57] font-display text-xl font-black text-[#321E14] sm:h-12 sm:w-12">
              C
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-display text-base font-black tracking-tight text-[#FAF0DC] sm:text-xl">
              {t.brandTitle}
            </p>
            <p className="truncate text-[10px] font-semibold tracking-wide text-[#FAF0DC]/70 sm:text-xs">
              {t.brandSubtitle}
            </p>
          </div>
        </div>

        <div
          className="shrink-0 rounded-2xl border border-[#FAD282]/20 bg-[#0B0A22]/55 p-1 shadow-xl backdrop-blur-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
        </div>
      </header>

      {/* Clear, high-contrast control panel; the 3D scene remains the visual hero. */}
      <main
        className="relative z-10 w-full px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7 sm:pb-7"
        onClick={(e) => e.stopPropagation()}
      >
        <section
          className="mx-auto w-full max-w-3xl overflow-hidden rounded-[26px] border border-[#FAD282]/25 shadow-[0_24px_80px_rgba(0,0,0,0.48)] backdrop-blur-2xl sm:rounded-[30px]"
          style={{ backgroundColor: 'rgba(11, 10, 34, 0.86)' }}
        >
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
            <div className="min-w-0 flex-1">
              <div className="mb-3 flex items-center gap-2.5">
                {sceneReady ? (
                  <Check className="h-4 w-4 shrink-0 text-[#C3DCCA]" strokeWidth={3} />
                ) : (
                  <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-[#FAD282]" />
                )}
                <p
                  aria-live="polite"
                  className="truncate text-sm font-bold tracking-wide text-[#FAF0DC] sm:text-base"
                >
                  {sceneReady ? t.bootReady : t.bootLoading}
                </p>
              </div>

              <div
                role="progressbar"
                aria-label={sceneReady ? t.bootReady : t.bootLoading}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={sceneReady ? 100 : undefined}
                className="h-2 w-full overflow-hidden rounded-full bg-[#FAF0DC]/15"
              >
                {sceneReady ? (
                  <div className="h-full w-full rounded-full bg-gradient-to-r from-[#FAD282] via-[#F15F57] to-[#C3DCCA] transition-all duration-500" />
                ) : (
                  <div className="boot-progress-indeterminate" />
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={dismiss}
              className="group inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2.5 rounded-2xl bg-[#F15F57] px-6 py-3 text-sm font-extrabold tracking-wide text-[#FAF0DC] shadow-[0_12px_28px_rgba(241,95,87,0.28)] transition duration-200 hover:-translate-y-0.5 hover:bg-[#e15048] active:translate-y-0 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAD282] sm:w-auto sm:min-w-[190px]"
            >
              <span>{t.bootEnter}</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>
          </div>

          <div className="flex flex-col gap-1 border-t border-[#FAF0DC]/10 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-[10px] font-medium tracking-wide text-[#FAF0DC]/55 sm:text-[11px]">
              © 2026 diaryofagianna. All rights reserved.
            </p>
            <p className="text-[10px] font-semibold tracking-[0.16em] text-[#FAD282]/65 sm:text-[11px]">
              CỜ CÁ NGỰA · 3D GAME
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};
