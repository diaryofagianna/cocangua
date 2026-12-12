import React, { useState } from 'react';
import { RotateCcw, Home, Play, Share2, Check, Trophy, Volume2, VolumeX, Users } from 'lucide-react';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from '../game/boardGeometry.ts';
import type { GameState } from '../game/rules.ts';
import { I18N, type Lang } from '../i18n.ts';
import { HorsePiece } from './HorsePiece.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';

interface PauseModalProps {
  open: boolean;
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  isOnline: boolean;
  isHost: boolean;
  onResume: () => void;
  onRestart: () => void;
  onBackToLobby?: () => void;
  onQuitToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  open,
  lang,
  onChangeLang,
  isOnline,
  isHost,
  onResume,
  onRestart,
  onBackToLobby,
  onQuitToTitle,
}) => {
  if (!open) return null;
  const t = I18N[lang];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#321E14]/55 pointer-events-auto"
    >
      <div className="w-full max-w-sm max-h-[calc(100dvh-1.5rem)] overflow-y-auto custom-scrollbar bg-[#FAF0DC] border-2 border-[#321E14] rounded-3xl shadow-2xl p-5 sm:p-6 text-center text-[#321E14]">
        <h2 id="pause-title" className="font-display text-2xl font-extrabold text-[#321E14]">
          {t.pauseModalTitle}
        </h2>
        <p className="mt-1.5 text-sm text-[#5B4435]">
          {isOnline ? t.pauseOnlineNote : t.pauseLocalNote}
        </p>

        <div className="mt-4 flex justify-center">
          <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full h-12 px-4 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#DF4E46] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            {t.resumeGame}
          </button>

          {(!isOnline || isHost) && (
            <button
              type="button"
              onClick={onRestart}
              className="w-full h-12 px-4 rounded-2xl bg-[#FAD282] border border-[#321E14]/40 text-[#321E14] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#F5C569] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              {t.restartGame}
            </button>
          )}

          {isOnline && isHost && onBackToLobby && (
            <button
              type="button"
              onClick={onBackToLobby}
              className="w-full h-12 px-4 rounded-2xl bg-[#C3DCCA] border border-[#321E14]/40 text-[#321E14] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#B2D3BC] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              {t.backToLobby}
            </button>
          )}

          <button
            type="button"
            onClick={onQuitToTitle}
            className="w-full h-12 px-4 rounded-2xl border border-[#321E14]/40 text-[#321E14] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#E8EFCF] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            {t.backToHome}
          </button>
        </div>
      </div>
    </div>
  );
};

interface VictoryModalProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  gameState: GameState;
  isOnline: boolean;
  isHost: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onPlayAgain: () => void;
  onBackToLobby?: () => void;
  onQuitToTitle: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  lang,
  onChangeLang,
  gameState,
  isOnline,
  isHost,
  muted,
  onToggleMute,
  onPlayAgain,
  onBackToLobby,
  onQuitToTitle,
}) => {
  const [shared, setShared] = useState(false);

  if (gameState.phase !== 'GAME_OVER' || gameState.winner === null) return null;
  const t = I18N[lang];
  const winnerSeat: SeatIndex = gameState.winner;
  const winnerTheme = SEAT_THEMES[winnerSeat];
  const winnerColorName = t.seatNames[winnerSeat];
  const winnerName = gameState.players[winnerSeat].name;
  const kicks = gameState.stats.kicksBySeat[winnerSeat] ?? 0;

  // Build standings sorted by horses finished
  const standings = CLOCKWISE_SEATS.filter(
    (s) => gameState.players[s].control !== 'off'
  )
    .map((s) => {
      const finCount = gameState.horses[s].filter((h) => h.zone === 'FINISH').length;
      const trackProgress = gameState.horses[s].reduce(
        (sum, h) => sum + (h.zone === 'FINISH' ? 60 + h.progress : Math.max(0, h.progress)),
        0
      );
      return {
        seat: s,
        name: gameState.players[s].name,
        finCount,
        score: s === winnerSeat ? 10000 : finCount * 100 + trackProgress,
      };
    })
    .sort((a, b) => b.score - a.score);

  const handleShare = () => {
    const summary = t.shareSummary(winnerName, winnerColorName, gameState.stats.turns, kicks);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator
        .share({
          title: t.brandTitle,
          text: summary,
          url: window.location.origin + window.location.pathname,
        })
        .catch(() => {});
    }
    navigator.clipboard?.writeText(summary).catch(() => {});
    setShared(true);
    setTimeout(() => setShared(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
      className="fixed inset-0 z-40 flex flex-col items-center justify-between p-2.5 sm:p-8 pt-[max(0.625rem,env(safe-area-inset-top))] pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-[max(2rem,env(safe-area-inset-top))] sm:pb-[max(2rem,env(safe-area-inset-bottom))] [@media(max-height:500px)]:p-2.5 pointer-events-none"
    >
      {/* Top Cosmic Mint Title Lockup + Victory Language & Audio Controls */}
      <div className="relative w-full flex items-start justify-center mt-0.5 sm:mt-2 select-none">
        <div className="text-center px-14 sm:px-44 md:px-48 min-w-0">
          <div
            className="font-display text-2xl sm:text-4xl md:text-5xl lg:text-6xl font-black tracking-tight text-[#C3DCCA] truncate"
            style={{ textShadow: '0 4px 20px rgba(8, 14, 36, 0.9)' }}
          >
            {t.brandTitle}
          </div>
          <div className="mt-0.5 sm:mt-1 inline-flex items-center gap-1.5 text-[11px] sm:text-sm font-bold uppercase tracking-widest text-[#FAD282] [@media(max-height:500px)]:hidden">
            <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>{t.victoryKicker}</span>
          </div>
        </div>
        <div className="pointer-events-auto absolute right-0 top-0 flex items-center gap-1.5">
          <div className="hidden sm:block">
            <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? t.muteOn : t.muteOff}
            title={muted ? `${t.muteOn} (M)` : `${t.muteOff} (M)`}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/45 text-[#321E14] flex items-center justify-center shadow-lg hover:bg-[#FAD282] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Bottom Floating Results Card keeping Cosmic Earth + Orbiting Horses + Celebrating Nervous Goat visible */}
      <div className="pointer-events-auto w-full max-w-xl max-h-[min(62dvh,460px)] [@media(max-height:500px)]:max-h-[68dvh] overflow-y-auto custom-scrollbar bg-[#FAF0DC]/96 border-2 border-[#321E14] rounded-3xl shadow-2xl p-4 sm:p-6 text-[#321E14]">
        <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
          <div
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center shrink-0 border-2 border-[#321E14]"
            style={{ backgroundColor: winnerTheme.light }}
          >
            <HorsePiece
              seat={winnerSeat}
              horseId={0}
              character={gameState.players[winnerSeat].character ?? 'classic'}
              size={44}
              justMoved
              lang={lang}
            />
          </div>

          <div className="flex-1 text-center sm:text-left min-w-0">
            <h2
              id="victory-title"
              className="font-display text-xl sm:text-2xl font-extrabold text-[#321E14] truncate"
            >
              {t.victoryWinner(winnerName)}
            </h2>
            <div className="mt-1 text-xs sm:text-sm text-[#5B4435] flex flex-wrap justify-center sm:justify-start items-center gap-2 font-semibold">
              <span>{winnerColorName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {t.victoryStatsTurns(gameState.stats.turns)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {t.victoryStatsKicks(kicks)}
              </span>
            </div>
          </div>
        </div>

        {/* Standings */}
        <div className="mt-3.5 grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-2">
          {standings.map((row, idx) => (
            <div
              key={row.seat}
              className="rounded-xl px-3 py-2 bg-[#FFF9ED] border border-[#321E14]/25 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#F15F57]">{t.rankLabel(idx + 1)}</div>
                <div className="text-xs font-bold truncate text-[#321E14]">{row.name}</div>
              </div>
              <span className="font-mono text-xs font-extrabold tabular-nums text-[#321E14]">
                {row.finCount}/4
              </span>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {(!isOnline || isHost) && (
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="flex-1 min-w-[120px] h-12 px-4 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#DF4E46] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              {t.playAgain}
            </button>
          )}
          {isOnline && isHost && onBackToLobby && (
            <button
              type="button"
              onClick={onBackToLobby}
              className="h-12 px-4 rounded-2xl bg-[#C3DCCA] border border-[#321E14]/45 text-[#321E14] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#B2D3BC] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              {t.backToLobby}
            </button>
          )}
          <button
            type="button"
            onClick={handleShare}
            className="h-12 px-4 rounded-2xl bg-[#FAD282] border border-[#321E14]/45 text-[#321E14] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#F5C569] transition-colors cursor-pointer whitespace-nowrap"
          >
            {shared ? <Check className="w-4 h-4 text-[#321E14]" /> : <Share2 className="w-4 h-4" />}
            {shared ? t.copiedResult : t.shareResult}
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="h-12 px-4 rounded-2xl bg-[#321E14] text-[#FAF0DC] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#4A2E20] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            {t.backToHome}
          </button>
        </div>

        <p className="mt-3.5 pt-2.5 border-t border-[#321E14]/12 text-center text-[11px] font-medium text-[#5B4435]">
          © 2026 diaryofagianna. All rights reserved.
        </p>
      </div>
    </div>
  );
};
