import React from 'react';
import {
  BookOpen,
  Check,
  Compass,
  Copy,
  Dices,
  History,
  MessageSquare,
  Pause,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from '../game/boardGeometry.ts';
import type { CharacterId } from '../game/characters.ts';
import type { RoomSnapshot } from '../game/protocol.ts';
import type { GameState } from '../game/rules.ts';
import { I18N, formatGameLog, type Lang } from '../i18n.ts';
import { DieFace } from './DiceTray.tsx';
import { HorsePiece } from './HorsePiece.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';

interface PlayingHudProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  activeGameState: GameState;
  activeSeatCharacters: Record<SeatIndex, CharacterId>;
  isOnline: boolean;
  room: RoomSnapshot | null;
  mySeat: SeatIndex | null;
  canHumanAct: boolean;
  showTwoDice: boolean;
  rollingAnim: boolean;
  selectedHorse: { seat: SeatIndex; horseId: number } | null;
  selectedDieFilter: number | null;
  onSelectDieFilter: React.Dispatch<React.SetStateAction<number | null>>;
  wsReconnecting: boolean;
  logOpen: boolean;
  onToggleLog: () => void;
  chatOpen: boolean;
  onToggleChat: () => void;
  unreadChat: number;
  chatInput: string;
  onChangeChatInput: (val: string) => void;
  onSendChat: (text: string) => void;
  copiedRoomLink: boolean;
  onCopyRoomLink: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onResetCamera: () => void;
  onOpenRules: () => void;
  onOpenPause: () => void;
  onRoll: () => void;
}

const PlayingHud: React.FC<PlayingHudProps> = ({
  lang,
  onChangeLang,
  activeGameState,
  activeSeatCharacters,
  isOnline,
  room,
  mySeat,
  canHumanAct,
  showTwoDice,
  rollingAnim,
  selectedHorse,
  selectedDieFilter,
  onSelectDieFilter,
  wsReconnecting,
  logOpen,
  onToggleLog,
  chatOpen,
  onToggleChat,
  unreadChat,
  chatInput,
  onChangeChatInput,
  onSendChat,
  copiedRoomLink,
  onCopyRoomLink,
  muted,
  onToggleMute,
  onResetCamera,
  onOpenRules,
  onOpenPause,
  onRoll,
}) => {
  const t = I18N[lang];
  const currentTheme = SEAT_THEMES[activeGameState.currentSeat];
  const currentPlayer = activeGameState.players[activeGameState.currentSeat];

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud">
      {/* Top HUD Bar */}
      <header className="flex flex-col gap-1.5 sm:gap-2 [@media(max-height:500px)]:gap-1">
        <div className="flex items-center justify-between gap-2">
          {/* Active Turn Banner */}
          <div
            className="pointer-events-auto flex-1 sm:flex-initial flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-2xl bg-[#FAF0DC] border-2 shadow-lg min-w-0"
            style={{ borderColor: currentTheme.primary }}
          >
            <div
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border border-[#321E14]/15"
              style={{ backgroundColor: currentTheme.light }}
            >
              <HorsePiece
                seat={activeGameState.currentSeat}
                horseId={0}
                character={
                  currentPlayer.character ?? activeSeatCharacters[activeGameState.currentSeat]
                }
                size={26}
                lang={lang}
              />
            </div>
            <div className="min-w-0 flex-1 sm:flex-initial">
              <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-[#5B4435] min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: currentTheme.primary }}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">
                  {t.turnLabel(activeGameState.stats.turns)}
                </span>
                {activeGameState.grantedBonusRoll && (
                  <span className="px-1.5 py-0.5 rounded bg-[#FAB4B4]/55 text-[#321E14] text-[10px] font-extrabold whitespace-nowrap">
                    {t.bonusRollBadge}
                  </span>
                )}
              </div>
              <div className="font-display text-xs sm:text-base font-extrabold text-[#321E14] truncate max-w-full sm:max-w-[200px]">
                {currentPlayer.name}
                {isOnline && mySeat === activeGameState.currentSeat ? ` ${t.youTag}` : ''}
              </div>
            </div>

            {isOnline && room && (
              <div className="hidden sm:flex items-center gap-1.5 pl-2.5 ml-1 border-l border-[#321E14]/20 shrink-0">
                <span className="font-mono text-xs font-extrabold text-[#321E14] whitespace-nowrap">
                  {room.roomCode}
                </span>
                <button
                  type="button"
                  onClick={onCopyRoomLink}
                  className="h-8 px-2.5 rounded-lg bg-[#C3DCCA] border border-[#321E14]/30 text-[#321E14] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#B2D3BC] cursor-pointer whitespace-nowrap"
                >
                  {copiedRoomLink ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      {t.copiedShort}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      {t.inviteShort}
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Desktop 4-Seat Compact Roster Strip */}
          <div className="hidden lg:flex items-center gap-2 pointer-events-auto">
            {CLOCKWISE_SEATS.map((seat) => {
              const player = activeGameState.players[seat];
              if (player.control === 'off') return null;
              const theme = SEAT_THEMES[seat];
              const isActive = activeGameState.currentSeat === seat;
              const finCount = activeGameState.horses[seat].filter(
                (h) => h.zone === 'FINISH' && h.progress >= 3
              ).length;

              return (
                <div
                  key={seat}
                  className={`px-3 py-1.5 rounded-2xl border-2 flex items-center gap-2 bg-[#FAF0DC] shadow-md transition-transform ${
                    isActive ? 'scale-[1.03]' : 'opacity-85'
                  }`}
                  style={{
                    borderColor: isActive ? theme.primary : '#321E14',
                  }}
                >
                  <HorsePiece
                    seat={seat}
                    horseId={0}
                    character={player.character ?? activeSeatCharacters[seat]}
                    size={24}
                    lang={lang}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#321E14] max-w-[96px] truncate">
                      {player.name}
                    </div>
                    <div className="text-[11px] font-semibold text-[#5B4435] flex items-center gap-1 whitespace-nowrap">
                      {isActive ? (
                        <span style={{ color: theme.dark }} className="font-extrabold">
                          {t.playingStatus}
                        </span>
                      ) : (
                        <span>{t.seatNames[seat]}</span>
                      )}
                      <span>·</span>
                      <span className="font-mono tabular-nums font-bold text-[#321E14]">
                        {finCount}/4
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Utility Buttons (>=44px mobile touch targets) */}
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div className="hidden md:block">
              <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
            </div>
            <button
              type="button"
              onClick={onToggleLog}
              aria-label={t.matchLogButton}
              title={t.matchLogTitle}
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl border flex items-center justify-center shadow-md transition-colors cursor-pointer ${
                logOpen
                  ? 'bg-[#321E14] border-[#321E14] text-[#FAF0DC]'
                  : 'bg-[#FAF0DC] border-[#321E14]/35 text-[#321E14] hover:bg-[#FAD282]'
              }`}
            >
              <History className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onResetCamera}
              aria-label={t.resetCameraTitle}
              title={t.resetCameraTitle}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
            >
              <Compass className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              aria-label={t.rulesButton}
              title={t.rulesButton}
              className="hidden sm:flex w-11 h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? t.muteOn : t.muteOff}
              title={muted ? `${t.muteOn} (M)` : `${t.muteOff} (M)`}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              aria-label={t.pauseTitle}
              title={t.pauseTitle}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Compact 4-Seat Strip */}
        <div className="grid grid-cols-4 lg:hidden gap-1 pointer-events-auto">
          {CLOCKWISE_SEATS.map((seat) => {
            const player = activeGameState.players[seat];
            const theme = SEAT_THEMES[seat];
            if (player.control === 'off') {
              return (
                <div
                  key={seat}
                  className="px-1.5 py-1 [@media(max-height:500px)]:py-0.5 rounded-xl border border-[#321E14]/25 bg-[#FAF0DC]/70 text-[10px] font-semibold text-[#5B4435] text-center truncate opacity-60"
                >
                  {t.closedSeat}
                </div>
              );
            }
            const isActive = activeGameState.currentSeat === seat;
            const finCount = activeGameState.horses[seat].filter(
              (h) => h.zone === 'FINISH' && h.progress >= 3
            ).length;

            return (
              <div
                key={seat}
                className={`px-1.5 py-1 [@media(max-height:500px)]:py-0.5 rounded-xl border-2 bg-[#FAF0DC] flex items-center justify-center gap-1 shadow-sm min-w-0 ${
                  isActive ? 'ring-1 ring-[#321E14]/20' : 'opacity-80'
                }`}
                style={{
                  borderColor: isActive ? theme.primary : '#321E14',
                }}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: theme.primary }}
                  aria-hidden="true"
                />
                <span className="text-[10px] font-bold text-[#321E14] whitespace-nowrap truncate">
                  {t.seatShortNames[seat]}
                </span>
                <span className="font-mono text-[10px] font-extrabold text-[#5B4435] tabular-nums shrink-0">
                  {finCount}/4
                </span>
              </div>
            );
          })}
        </div>

        {isOnline && room && (
          <div className="flex sm:hidden justify-between items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={onCopyRoomLink}
              className="px-3 py-1 rounded-xl bg-[#FAF0DC] border border-[#321E14]/35 text-[11px] font-mono font-extrabold text-[#321E14] cursor-pointer whitespace-nowrap shadow-sm"
            >
              {copiedRoomLink ? t.copiedInvite : t.roomInviteMobile(room.roomCode)}
            </button>
          </div>
        )}

        {wsReconnecting && (
          <div className="pointer-events-auto self-center px-3.5 py-1.5 rounded-full bg-[#FAB4B4] border border-[#321E14] text-xs font-bold text-[#321E14] shadow-md">
            {t.reconnectingBanner}
          </div>
        )}
      </header>

      {/* Bottom Interactive Action Bar + Optional Popover Drawers */}
      <div className="flex flex-col items-center gap-2 pb-0.5">
        {logOpen && (
          <div className="pointer-events-auto w-full max-w-[min(28rem,calc(100vw-1rem))] bg-[#FAF0DC]/96 border-2 border-[#321E14] rounded-2xl p-3 shadow-xl space-y-1.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#321E14]/15">
              <span className="font-display text-xs font-extrabold uppercase tracking-wide text-[#321E14]">
                {t.matchLogTitle}
              </span>
              <button
                type="button"
                onClick={onOpenRules}
                className="sm:hidden text-xs font-bold text-[#F15F57] cursor-pointer"
              >
                {t.rulesButton}
              </button>
            </div>
            <div className="max-h-[min(9rem,24dvh)] overflow-y-auto custom-scrollbar space-y-1.5 text-xs text-[#321E14] pr-1.5">
              {activeGameState.logs.slice(0, 12).map((entry) => (
                <div key={entry.id} className="flex items-start gap-2">
                  <span
                    className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                    style={{ backgroundColor: SEAT_THEMES[entry.seat].primary }}
                    aria-hidden="true"
                  />
                  <span className="leading-snug">{formatGameLog(lang, entry)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {isOnline && room && chatOpen && (
          <div className="pointer-events-auto w-full max-w-[min(28rem,calc(100vw-1rem))] max-h-[min(15rem,44dvh)] overflow-y-auto custom-scrollbar bg-[#FAF0DC] border-2 border-[#321E14] rounded-2xl p-3 shadow-xl space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {t.quickReactions.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => onSendChat(phrase)}
                  className="px-2.5 py-1.5 rounded-xl bg-[#FAD282] text-xs font-bold text-[#321E14] hover:bg-[#F5C569] cursor-pointer whitespace-nowrap"
                >
                  {phrase}
                </button>
              ))}
            </div>
            {room.chat.length > 0 && (
              <div className="max-h-[min(6rem,20dvh)] overflow-y-auto custom-scrollbar space-y-1 text-xs text-[#321E14] pr-1.5">
                {room.chat.slice(-6).map((msg) => (
                  <div key={msg.id}>
                    <strong>{msg.sender}:</strong> {msg.text}
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSendChat(chatInput);
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={chatInput}
                maxLength={120}
                onChange={(e) => onChangeChatInput(e.target.value)}
                placeholder={t.chatPlaceholder}
                aria-label={t.chatPlaceholder}
                className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-[#321E14]/35 bg-[#FFF9ED] text-base sm:text-xs font-medium text-[#321E14] focus:outline-none focus:border-[#321E14]"
              />
              <button
                type="submit"
                aria-label={t.chatSendAria}
                className="w-11 h-11 rounded-xl bg-[#321E14] text-[#FAF0DC] flex items-center justify-center hover:bg-[#462B1D] cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        <div className="flex items-center justify-center gap-1.5 sm:gap-2 max-w-full">
          <div className="pointer-events-auto inline-flex items-center gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-2xl bg-[#FAF0DC]/95 border-2 border-[#321E14]/45 text-xs sm:text-sm font-bold text-[#321E14] shadow-lg min-w-0 max-w-full">
            <div className="flex items-center gap-1.5 shrink-0">
              {(showTwoDice
                ? activeGameState.lastDice.slice(0, 2)
                : activeGameState.lastDice.slice(0, 1)
              ).map((val, idx) => {
                const isRemaining =
                  activeGameState.phase === 'MOVE' &&
                  activeGameState.remainingDice.some(
                    (rem, rIdx) =>
                      rem === val &&
                      (rIdx === idx || activeGameState.remainingDice.length === 1)
                  );
                const canFilter =
                  canHumanAct &&
                  activeGameState.phase === 'MOVE' &&
                  activeGameState.remainingDice.length === 2 &&
                  activeGameState.remainingDice[0] !== activeGameState.remainingDice[1];
                const remIdx = canFilter ? activeGameState.remainingDice.indexOf(val) : -1;
                const isUsed = activeGameState.phase === 'MOVE' && !isRemaining;

                return (
                  <DieFace
                    key={idx}
                    compact
                    value={val}
                    rolling={rollingAnim}
                    used={isUsed}
                    active={remIdx >= 0 && selectedDieFilter === remIdx}
                    onClick={
                      canFilter && remIdx >= 0
                        ? () => onSelectDieFilter((prev) => (prev === remIdx ? null : remIdx))
                        : canHumanAct && activeGameState.phase === 'ROLL'
                          ? onRoll
                          : undefined
                    }
                    label={
                      canFilter
                        ? t.dieFilterTitle(val)
                        : canHumanAct && activeGameState.phase === 'ROLL'
                          ? t.rollDiceBtn
                          : undefined
                    }
                  />
                );
              })}
            </div>

            {canHumanAct && activeGameState.phase === 'ROLL' ? (
              <button
                type="button"
                onClick={onRoll}
                disabled={rollingAnim}
                className="h-10 px-3.5 rounded-xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 hover:bg-[#DF4E46] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Dices className="w-4 h-4 shrink-0" />
                {t.rollDiceBtn}
              </button>
            ) : (
              <span className="truncate flex-1 min-w-0 sm:flex-initial">
                {canHumanAct && activeGameState.phase === 'MOVE'
                  ? selectedHorse
                    ? t.promptChooseCell
                    : t.promptPickHorse(activeGameState.remainingDice.join(' & '))
                  : activeGameState.phase === 'NO_MOVES'
                    ? t.promptNoMoves
                    : currentPlayer.control === 'bot'
                      ? t.promptBotThinking(currentPlayer.name)
                      : t.promptWaitingPlayer(currentPlayer.name)}
              </span>
            )}
          </div>

          {isOnline && room && (
            <button
              type="button"
              onClick={onToggleChat}
              className={`pointer-events-auto relative h-11 px-3.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap ${
                chatOpen
                  ? 'bg-[#321E14] border-[#321E14] text-[#FAF0DC]'
                  : 'bg-[#FAF0DC] border-[#321E14]/45 text-[#321E14] hover:bg-[#FAD282]'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden sm:inline">{t.chatButton}</span>
              {unreadChat > 0 && !chatOpen && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#F15F57] text-[#FAF0DC] text-[10px] font-extrabold font-mono flex items-center justify-center">
                  {unreadChat > 9 ? '9+' : unreadChat}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default PlayingHud;
