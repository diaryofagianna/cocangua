import React, { useState } from 'react';
import { RotateCcw, Home, Play, Share2, Check, Trophy } from 'lucide-react';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from '../game/boardGeometry.ts';
import type { GameState } from '../game/rules.ts';
import { HorsePiece } from './HorsePiece.tsx';

interface PauseModalProps {
  open: boolean;
  isOnline: boolean;
  isHost: boolean;
  onResume: () => void;
  onRestart: () => void;
  onQuitToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  open,
  isOnline,
  isHost,
  onResume,
  onRestart,
  onQuitToTitle,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#321E14]/55 pointer-events-auto"
    >
      <div className="w-full max-w-sm bg-[#FAF0DC] border-2 border-[#321E14] rounded-3xl shadow-2xl p-6 text-center text-[#321E14]">
        <h2 id="pause-title" className="font-display text-2xl font-extrabold text-[#321E14]">
          Tạm dừng ván cờ
        </h2>
        <p className="mt-1.5 text-sm text-[#5B4435]">
          {isOnline
            ? 'Phòng chơi trực tuyến vẫn đang mở kết nối.'
            : 'Vị trí các quân ngựa 3D vẫn được giữ nguyên.'}
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full h-12 px-4 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#DF4E46] transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Tiếp tục chơi
          </button>

          {(!isOnline || isHost) && (
            <button
              type="button"
              onClick={onRestart}
              className="w-full h-12 px-4 rounded-2xl bg-[#FAD282] border border-[#321E14]/40 text-[#321E14] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#F5C569] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Chơi lại từ đầu
            </button>
          )}

          <button
            type="button"
            onClick={onQuitToTitle}
            className="w-full h-12 px-4 rounded-2xl border border-[#321E14]/40 text-[#321E14] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#E8EFCF] transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Về Home
          </button>
        </div>
      </div>
    </div>
  );
};

interface VictoryModalProps {
  gameState: GameState;
  isOnline: boolean;
  isHost: boolean;
  onPlayAgain: () => void;
  onQuitToTitle: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  gameState,
  isOnline,
  isHost,
  onPlayAgain,
  onQuitToTitle,
}) => {
  const [shared, setShared] = useState(false);

  if (gameState.phase !== 'GAME_OVER' || gameState.winner === null) return null;
  const winnerSeat: SeatIndex = gameState.winner;
  const winnerTheme = SEAT_THEMES[winnerSeat];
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
    const summary = `Chiến thắng Cờ Cá Ngựa 3D! ${winnerName} (${winnerTheme.name}) về nhất sau ${gameState.stats.turns} lượt với ${kicks} pha đá ngựa.`;
    navigator.clipboard?.writeText(summary).catch(() => {});
    setShared(true);
    setTimeout(() => setShared(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
      className="fixed inset-0 z-40 flex flex-col items-center justify-between p-4 sm:p-8 pointer-events-none"
    >
      {/* Top Cosmic Mint Title Lockup inspired by video outro (00:13-00:16) */}
      <div className="mt-2 text-center select-none">
        <div
          className="font-display text-4xl sm:text-6xl font-black tracking-tight text-[#C3DCCA]"
          style={{ textShadow: '0 4px 20px rgba(8, 14, 36, 0.9)' }}
        >
          CỜ CÁ NGỰA
        </div>
        <div className="mt-1 inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold uppercase tracking-widest text-[#FAD282]">
          <Trophy className="w-4 h-4" />
          <span>Mùi Đá Ngọ · Vinh danh nhà vô địch</span>
        </div>
      </div>

      {/* Bottom Floating Results Card keeping Cosmic Earth + Orbiting Horses + Celebrating Nervous Goat visible */}
      <div className="pointer-events-auto w-full max-w-xl bg-[#FAF0DC]/96 border-2 border-[#321E14] rounded-3xl shadow-2xl p-5 sm:p-6 text-[#321E14]">
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 border-2 border-[#321E14]"
            style={{ backgroundColor: winnerTheme.light }}
          >
            <HorsePiece seat={winnerSeat} horseId={0} size={46} justMoved />
          </div>

          <div className="flex-1 text-center sm:text-left min-w-0">
            <h2
              id="victory-title"
              className="font-display text-2xl font-extrabold text-[#321E14] truncate"
            >
              {winnerName} chiến thắng!
            </h2>
            <div className="mt-1 text-xs sm:text-sm text-[#5B4435] flex flex-wrap justify-center sm:justify-start items-center gap-2 font-semibold">
              <span>{winnerTheme.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{gameState.stats.turns} lượt</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{kicks} pha đá ngựa</span>
            </div>
          </div>
        </div>

        {/* Standings */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {standings.map((row, idx) => (
            <div
              key={row.seat}
              className="rounded-xl px-3 py-2 bg-[#FFF9ED] border border-[#321E14]/25 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#F15F57]">Hạng {idx + 1}</div>
                <div className="text-xs font-bold truncate text-[#321E14]">{row.name}</div>
              </div>
              <span className="font-mono text-xs font-extrabold tabular-nums text-[#321E14]">
                {row.finCount}/4
              </span>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          {(!isOnline || isHost) && (
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="flex-1 min-w-[130px] h-12 px-4 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#DF4E46] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Chơi lại
            </button>
          )}
          <button
            type="button"
            onClick={handleShare}
            className="h-12 px-4 rounded-2xl bg-[#FAD282] border border-[#321E14]/45 text-[#321E14] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#F5C569] transition-colors cursor-pointer"
          >
            {shared ? <Check className="w-4 h-4 text-[#321E14]" /> : <Share2 className="w-4 h-4" />}
            {shared ? 'Đã chép kết quả' : 'Chia sẻ kết quả'}
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="h-12 px-4 rounded-2xl bg-[#321E14] text-[#FAF0DC] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#4A2E20] transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Về Home
          </button>
        </div>
      </div>
    </div>
  );
};
