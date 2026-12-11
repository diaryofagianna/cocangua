import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  Copy,
  MonitorSmartphone,
  Play,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from '../game/boardGeometry.ts';
import type { CharacterId } from '../game/characters.ts';
import type { DiceMode, PlayerConfig, SeatControl } from '../game/rules.ts';
import type { RoomSnapshot } from '../game/protocol.ts';
import { I18N, type Lang } from '../i18n.ts';
import { CharacterSelector } from './CharacterSelector.tsx';
import { HorsePiece } from './HorsePiece.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';

export type PreGameScreen = 'HOME' | 'MODE' | 'LOCAL_SETUP' | 'ONLINE_ENTRY' | 'LOBBY';

interface ScreenOverlaysProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  preGameScreen: PreGameScreen;
  onNavigate: (s: PreGameScreen) => void;
  seatCharacters: Record<SeatIndex, CharacterId>;
  onChangeSeatCharacter: (seat: SeatIndex, character: CharacterId) => void;
  localPlayers: Record<SeatIndex, PlayerConfig>;
  onUpdateLocalPlayer: (seat: SeatIndex, patch: Partial<PlayerConfig>) => void;
  localDiceMode: DiceMode;
  onChangeLocalDiceMode: (mode: DiceMode) => void;
  onStartQuickPlay: () => void;
  onStartVsAi: () => void;
  onStartLocalCustom: () => void;
  onOpenRules: () => void;
  muted: boolean;
  onToggleMute: () => void;
  // Online multiplayer props
  playerName: string;
  onChangePlayerName: (name: string) => void;
  joinCodeInput: string;
  onChangeJoinCodeInput: (code: string) => void;
  room: RoomSnapshot | null;
  myClientId: string;
  mySeat: SeatIndex | null;
  onlineError: string | null;
  wsConnecting: boolean;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onLeaveRoom: () => void;
  onClaimSeat: (seat: SeatIndex) => void;
  onConfigureRoomSeat: (seat: SeatIndex, control: SeatControl) => void;
  onSetRoomSeatCharacter: (seat: SeatIndex, character: CharacterId) => void;
  onSetRoomDiceMode: (mode: DiceMode) => void;
  onStartOnline: () => void;
}

export const ScreenOverlays: React.FC<ScreenOverlaysProps> = ({
  lang,
  onChangeLang,
  preGameScreen,
  onNavigate,
  seatCharacters,
  onChangeSeatCharacter,
  localPlayers,
  onUpdateLocalPlayer,
  localDiceMode,
  onChangeLocalDiceMode,
  onStartQuickPlay,
  onStartVsAi,
  onStartLocalCustom,
  onOpenRules,
  muted,
  onToggleMute,
  playerName,
  onChangePlayerName,
  joinCodeInput,
  onChangeJoinCodeInput,
  room,
  myClientId,
  mySeat,
  onlineError,
  wsConnecting,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onClaimSeat,
  onConfigureRoomSeat,
  onSetRoomSeatCharacter,
  onSetRoomDiceMode,
  onStartOnline,
}) => {
  const [copied, setCopied] = useState(false);
  const t = I18N[lang];

  const activeLocalCount = CLOCKWISE_SEATS.filter(
    (s) => localPlayers[s].control !== 'off'
  ).length;
  const isHost = Boolean(room && room.hostClientId === myClientId);

  const handleCopyInvite = () => {
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // SCREEN 01 — HOME (3D rotating board completely open in center!)
  if (preGameScreen === 'HOME') {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-7">
        {/* Top bar: Bold CỜ CÁ NGỰA emblem + language switcher + rules/mute buttons */}
        <header className="flex items-start justify-between gap-2 sm:gap-4">
          <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3 min-w-0">
            <svg viewBox="0 0 56 56" className="w-9 h-9 sm:w-11 sm:h-11 shrink-0" aria-hidden="true">
              <rect
                x="3"
                y="3"
                width="50"
                height="50"
                rx="14"
                fill="#FAF0DC"
                stroke="#321E14"
                strokeWidth="2.5"
              />
              {[0, 90, 180, 270].map((deg, idx) => (
                <path
                  key={deg}
                  d="M28 28 C23 21, 23 13, 28 10 C33 13, 33 21, 28 28 Z"
                  transform={`rotate(${deg} 28 28)`}
                  fill={['#FAD282', '#F5CAD9', '#F15F57', '#C3DCCA'][idx]}
                  stroke="#321E14"
                  strokeWidth="1.2"
                />
              ))}
              <circle cx="28" cy="28" r="4.5" fill="#321E14" />
            </svg>
            <div className="min-w-0">
              <h1
                className="font-display text-xl sm:text-4xl font-black tracking-tight text-[#FAF0DC] whitespace-nowrap"
                style={{ textShadow: '0 3px 12px rgba(50, 30, 20, 0.55)' }}
              >
                {t.brandTitle}
              </h1>
              <p className="text-[11px] sm:text-sm font-semibold text-[#FAF0DC]/90 truncate">
                {t.brandSubtitle}
              </p>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
            <LanguageSwitcher lang={lang} onChange={onChangeLang} />
            <button
              type="button"
              onClick={onOpenRules}
              className="h-10 sm:h-11 px-3 sm:px-4 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/45 text-[#321E14] font-bold text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              {t.rulesButton}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? t.muteOn : t.muteOff}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/45 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer shrink-0"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Bottom Dock: 4-Team Character Selector + Primary Start Playing + Play With Friends */}
        <div className="flex flex-col items-center gap-2 pb-1">
          <CharacterSelector
            lang={lang}
            seatCharacters={seatCharacters}
            onSelectCharacter={onChangeSeatCharacter}
          />

          <div className="pointer-events-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full max-w-md sm:max-w-lg bg-[#FAF0DC]/95 border-2 border-[#321E14] rounded-3xl p-2.5 shadow-2xl">
            <button
              type="button"
              data-start="true"
              onClick={() => onNavigate('MODE')}
              className="flex-1 h-13 sm:h-14 px-6 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-display font-extrabold text-base flex items-center justify-center gap-2 hover:bg-[#DF4E46] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-5 h-5 fill-current" />
              {t.startPlaying}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('ONLINE_ENTRY')}
              className="flex-1 h-13 sm:h-14 px-5 rounded-2xl bg-[#321E14] text-[#FAF0DC] font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 hover:bg-[#492C1E] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              {t.playWithFriends}
            </button>
          </div>

          <p className="px-4 py-1.5 rounded-full bg-[#321E14]/90 text-xs font-semibold text-[#FAF0DC] text-center shadow-md">
            {t.homeHint}
          </p>
        </div>
      </div>
    );
  }

  // SCREEN 02 — GAME MODE & SUB-SCREENS (Palette Card Editorial Style)
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#321E14]/45 pointer-events-auto overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#FAF0DC] border-2 border-[#321E14] rounded-3xl shadow-2xl p-5 sm:p-7 text-[#321E14]">
        {/* Header with Back */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#321E14]/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (preGameScreen === 'LOBBY' && room) {
                  onLeaveRoom();
                } else if (
                  preGameScreen === 'LOCAL_SETUP' ||
                  preGameScreen === 'ONLINE_ENTRY'
                ) {
                  onNavigate('MODE');
                } else {
                  onNavigate('HOME');
                }
              }}
              aria-label={t.backLabel}
              className="w-10 h-10 rounded-xl bg-[#E8EFCF] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center hover:bg-[#FAD282] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#321E14] truncate">
              {preGameScreen === 'MODE' && t.modeTitle}
              {preGameScreen === 'LOCAL_SETUP' && t.localSetupTitle}
              {preGameScreen === 'ONLINE_ENTRY' && t.onlineEntryTitle}
              {preGameScreen === 'LOBBY' && t.lobbyTitle}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
            <button
              type="button"
              onClick={onOpenRules}
              className="h-10 px-3.5 rounded-xl bg-[#FAD282] border border-[#321E14]/35 text-[#321E14] text-xs font-bold flex items-center gap-1.5 hover:bg-[#F5C569] cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {t.rulesButton}
            </button>
          </div>
        </div>

        {/* SCREEN 02: 4-Mode Cards + Dice Rule */}
        {preGameScreen === 'MODE' && (
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                data-start="true"
                onClick={onStartVsAi}
                className="text-left p-4 rounded-[20px] border-2 border-[#321E14] bg-[#C3DCCA] hover:bg-[#B4D3BD] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-xl bg-[#FAF0DC] border border-[#321E14] text-[#321E14] flex items-center justify-center">
                    <Bot className="w-5 h-5" />
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#321E14]" />
                </div>
                <div className="mt-3 font-display text-lg font-extrabold text-[#321E14]">
                  {t.modeVsAiTitle}
                </div>
                <p className="mt-1 text-xs text-[#321E14]/85">
                  {t.modeVsAiDesc}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('ONLINE_ENTRY')}
                className="text-left p-4 rounded-[20px] border-2 border-[#321E14] bg-[#FAB4B4] hover:bg-[#F5A1A1] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#321E14]" />
                </div>
                <div className="mt-3 font-display text-lg font-extrabold text-[#321E14]">
                  {t.modeOnlineTitle}
                </div>
                <p className="mt-1 text-xs text-[#321E14]/85">
                  {t.modeOnlineDesc}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('LOCAL_SETUP')}
                className="text-left p-4 rounded-[20px] border-2 border-[#321E14] bg-[#FAD282] hover:bg-[#F6C66A] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-xl bg-[#FAF0DC] border border-[#321E14] text-[#321E14] flex items-center justify-center">
                    <MonitorSmartphone className="w-5 h-5" />
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#321E14]" />
                </div>
                <div className="mt-3 font-display text-lg font-extrabold text-[#321E14]">
                  {t.modeLocalTitle}
                </div>
                <p className="mt-1 text-xs text-[#321E14]/85">
                  {t.modeLocalDesc}
                </p>
              </button>

              <button
                type="button"
                onClick={onStartQuickPlay}
                className="text-left p-4 rounded-[20px] border-2 border-[#321E14] bg-[#F5CAD9] hover:bg-[#EFB8CB] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-xl bg-[#321E14] text-[#FAF0DC] flex items-center justify-center">
                    <Zap className="w-5 h-5" />
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#321E14]" />
                </div>
                <div className="mt-3 font-display text-lg font-extrabold text-[#321E14]">
                  {t.modeQuickTitle}
                </div>
                <p className="mt-1 text-xs text-[#321E14]/85">
                  {t.modeQuickDesc}
                </p>
              </button>
            </div>

            {/* Dice Rule Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#321E14]/20">
              <span className="text-sm font-bold text-[#321E14]">
                {t.defaultDiceLabel}
              </span>
              <div className="flex items-center gap-1 p-1 bg-[#E8EFCF] border border-[#321E14]/30 rounded-xl">
                <button
                  type="button"
                  onClick={() => onChangeLocalDiceMode('two')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    localDiceMode === 'two'
                      ? 'bg-[#321E14] text-[#FAF0DC]'
                      : 'text-[#321E14]'
                  }`}
                >
                  {t.twoDiceTrad}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLocalDiceMode('one')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    localDiceMode === 'one'
                      ? 'bg-[#321E14] text-[#FAF0DC]'
                      : 'text-[#321E14]'
                  }`}
                >
                  {t.oneDice}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* LOCAL PASS-AND-PLAY SETUP */}
        {preGameScreen === 'LOCAL_SETUP' && (
          <div className="mt-5 space-y-4">
            <div className="space-y-2.5">
              {CLOCKWISE_SEATS.map((seat) => {
                const theme = SEAT_THEMES[seat];
                const seatName = t.seatNames[seat];
                const player = localPlayers[seat];
                return (
                  <div
                    key={seat}
                    className="flex items-center gap-3 p-2.5 rounded-2xl border border-[#321E14]/25 bg-[#FFF9ED]"
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-[#321E14]/15"
                      style={{ backgroundColor: theme.light }}
                    >
                      <HorsePiece
                        seat={seat}
                        horseId={0}
                        character={seatCharacters[seat]}
                        size={32}
                        lang={lang}
                      />
                    </div>
                    <input
                      type="text"
                      value={player.name}
                      disabled={player.control === 'off'}
                      maxLength={20}
                      aria-label={seatName}
                      onChange={(e) => onUpdateLocalPlayer(seat, { name: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent text-sm font-bold text-[#321E14] focus:outline-none border-b border-transparent focus:border-[#321E14] py-1 disabled:opacity-45"
                    />
                    <div className="flex items-center gap-1 bg-[#E8EFCF] border border-[#321E14]/20 p-0.5 rounded-xl shrink-0">
                      {(['human', 'bot', 'off'] as SeatControl[]).map((ctrl) => (
                        <button
                          key={ctrl}
                          type="button"
                          onClick={() =>
                            onUpdateLocalPlayer(seat, {
                              control: ctrl,
                              name:
                                ctrl === 'bot'
                                  ? t.defaultPlayerBot(seatName)
                                  : ctrl === 'human'
                                    ? t.defaultPlayerHuman(seatName)
                                    : player.name,
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                            player.control === ctrl
                              ? 'bg-[#321E14] text-[#FAF0DC]'
                              : 'text-[#321E14]'
                          }`}
                        >
                          {ctrl === 'human' ? t.ctrlHuman : ctrl === 'bot' ? t.ctrlBot : t.ctrlOff}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-1 flex justify-center">
              <CharacterSelector
                lang={lang}
                seatCharacters={seatCharacters}
                onSelectCharacter={onChangeSeatCharacter}
              />
            </div>

            {activeLocalCount < 2 && (
              <p className="text-xs font-semibold text-[#F15F57]">
                {t.needTwoTeams}
              </p>
            )}

            <button
              type="button"
              data-start="true"
              disabled={activeLocalCount < 2}
              onClick={onStartLocalCustom}
              className="w-full h-14 px-6 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-display font-extrabold text-base flex items-center justify-center gap-2 hover:bg-[#DF4E46] disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-5 h-5 fill-current" />
              {t.enter3dBoard}
            </button>
          </div>
        )}

        {/* ONLINE ENTRY */}
        {preGameScreen === 'ONLINE_ENTRY' && (
          <div className="mt-5 space-y-5">
            <div>
              <label
                htmlFor="online-player-name"
                className="block text-sm font-bold text-[#321E14]"
              >
                {t.displayNameLabel}
              </label>
              <input
                id="online-player-name"
                type="text"
                maxLength={20}
                value={playerName}
                onChange={(e) => onChangePlayerName(e.target.value)}
                placeholder={t.displayNamePlaceholder}
                className="mt-1.5 w-full h-12 px-4 rounded-2xl border border-[#321E14]/35 bg-[#FFF9ED] text-sm font-bold text-[#321E14] focus:outline-none focus:border-[#321E14]"
              />
            </div>

            {onlineError && (
              <div
                role="alert"
                className="p-3 rounded-2xl bg-[#FAB4B4]/45 border border-[#F15F57] text-xs font-bold text-[#321E14]"
              >
                {onlineError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={wsConnecting}
                onClick={onCreateRoom}
                className="h-14 px-5 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-display font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-[#DF4E46] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Users className="w-4 h-4" />
                {t.createRoom}
              </button>

              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCodeInput}
                  onChange={(e) => onChangeJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder={t.roomCodePlaceholder}
                  aria-label={t.roomCodeAria}
                  className="flex-1 min-w-0 h-14 px-4 rounded-2xl border border-[#321E14]/35 bg-[#FFF9ED] font-mono text-sm font-bold uppercase tracking-wider text-[#321E14] focus:outline-none focus:border-[#321E14]"
                />
                <button
                  type="button"
                  disabled={wsConnecting || !joinCodeInput.trim()}
                  onClick={onJoinRoom}
                  className="h-14 px-5 rounded-2xl bg-[#321E14] text-[#FAF0DC] font-bold text-sm hover:bg-[#492C1E] disabled:opacity-45 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {t.joinRoom}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SCREEN 03 — LOBBY */}
        {preGameScreen === 'LOBBY' && room && (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#FAD282]/55 border border-[#321E14]/35">
              <div>
                <div className="text-xs font-semibold text-[#5B4435]">
                  {t.inviteCodeLabel}
                </div>
                <div className="font-mono text-2xl font-extrabold tracking-widest text-[#321E14]">
                  {room.roomCode}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="h-11 px-4 rounded-2xl bg-[#321E14] text-[#FAF0DC] text-xs font-bold flex items-center gap-2 hover:bg-[#492C1E] cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-[#C3DCCA]" />
                    {t.copiedInvite}
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    {t.copyInvite}
                  </>
                )}
              </button>
            </div>

            {onlineError && (
              <div
                role="alert"
                className="p-3 rounded-2xl bg-[#FAB4B4]/45 border border-[#F15F57] text-xs font-bold text-[#321E14]"
              >
                {onlineError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CLOCKWISE_SEATS.map((seat) => {
                const info = room.seats[seat];
                const seatName = t.seatNames[seat];
                const isMine = mySeat === seat;
                const isEmptyHuman = info.control === 'human' && !info.occupantClientId;

                return (
                  <div
                    key={seat}
                    className={`p-3 rounded-2xl border-2 flex items-center justify-between gap-2 ${
                      isMine
                        ? 'bg-[#C3DCCA] border-[#321E14]'
                        : 'bg-[#FFF9ED] border-[#321E14]/25'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <HorsePiece
                        seat={seat}
                        horseId={0}
                        character={info.character ?? seatCharacters[seat]}
                        size={32}
                        lang={lang}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#321E14] truncate">
                          {info.name} {isMine ? t.youTag : ''}
                        </div>
                        <div className="text-xs text-[#5B4435] truncate">
                          {seatName} · {t.characterNames[info.character ?? seatCharacters[seat]]} ·{' '}
                          {info.occupantClientId
                            ? info.connected
                              ? t.statusReady
                              : t.statusReconnecting
                            : info.control === 'bot'
                              ? t.statusBot
                              : info.control === 'off'
                                ? t.statusClosed
                                : t.statusWaiting}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isEmptyHuman && !isMine && (
                        <button
                          type="button"
                          onClick={() => onClaimSeat(seat)}
                          className="px-2.5 py-1.5 rounded-xl bg-[#FAF0DC] border border-[#321E14]/45 text-xs font-bold text-[#321E14] hover:bg-[#FAD282] cursor-pointer whitespace-nowrap"
                        >
                          {t.chooseSeat}
                        </button>
                      )}
                      {isHost && !info.occupantClientId && (
                        <button
                          type="button"
                          onClick={() =>
                            onConfigureRoomSeat(
                              seat,
                              info.control === 'human'
                                ? 'bot'
                                : info.control === 'bot'
                                  ? 'off'
                                  : 'human'
                            )
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-[#E8EFCF] border border-[#321E14]/25 text-xs font-bold text-[#321E14] hover:bg-[#FAD282] cursor-pointer whitespace-nowrap"
                        >
                          {info.control === 'human'
                            ? t.seatWaitShort
                            : info.control === 'bot'
                              ? t.seatBotShort
                              : t.seatOffShort}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-center pt-1">
              <CharacterSelector
                lang={lang}
                seatCharacters={{
                  0: room.seats[0].character ?? seatCharacters[0],
                  1: room.seats[1].character ?? seatCharacters[1],
                  2: room.seats[2].character ?? seatCharacters[2],
                  3: room.seats[3].character ?? seatCharacters[3],
                }}
                canEditSeat={(seat) =>
                  isHost || room.seats[seat].occupantClientId === myClientId
                }
                onSelectCharacter={onSetRoomSeatCharacter}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-bold text-[#5B4435]">{t.diceModeLabel}</span>
              {isHost ? (
                <div className="flex items-center gap-1 p-1 bg-[#E8EFCF] border border-[#321E14]/25 rounded-xl">
                  {(['two', 'one'] as DiceMode[]).map((dm) => (
                    <button
                      key={dm}
                      type="button"
                      onClick={() => onSetRoomDiceMode(dm)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                        room.diceMode === dm ? 'bg-[#321E14] text-[#FAF0DC]' : 'text-[#321E14]'
                      }`}
                    >
                      {dm === 'two' ? t.twoDiceShort : t.oneDice}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="text-xs font-bold text-[#321E14]">
                  {room.diceMode === 'two' ? t.twoDiceTrad : t.oneDice}
                </span>
              )}
            </div>

            {isHost ? (
              <button
                type="button"
                data-start="true"
                onClick={onStartOnline}
                className="w-full h-14 px-6 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-display font-extrabold text-base flex items-center justify-center gap-2 hover:bg-[#DF4E46] cursor-pointer whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-current" />
                {t.startMatch}
              </button>
            ) : (
              <div className="py-3.5 px-4 rounded-2xl bg-[#FAD282] border border-[#321E14]/35 text-center text-sm font-bold text-[#321E14]">
                {t.waitingForHost}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
