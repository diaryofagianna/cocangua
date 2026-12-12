import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  ClipboardPaste,
  Copy,
  Loader2,
  MonitorSmartphone,
  Play,
  RotateCcw,
  Share2,
  Trophy,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from '../game/boardGeometry.ts';
import type { CharacterId } from '../game/characters.ts';
import type { PlayerProfile } from '../game/playerProfile.ts';
import type { BotDifficulty, DiceMode, PlayerConfig, SeatControl } from '../game/rules.ts';
import type { RoomSnapshot } from '../game/protocol.ts';
import { I18N, type Lang } from '../i18n.ts';
import { CharacterSelector } from './CharacterSelector.tsx';
import { HorsePiece } from './HorsePiece.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';
import type { RecordsTab } from './RecordsModal.tsx';
import gameIconImg from '../assets/images/game_icon_cocangua_1796980152671.jpg';

export type PreGameScreen = 'HOME' | 'MODE' | 'LOCAL_SETUP' | 'ONLINE_ENTRY' | 'LOBBY';

export function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const queryMatch = trimmed.match(/[?&]room=([A-Za-z0-9]{4,10})/i);
  if (queryMatch?.[1]) {
    return queryMatch[1].toUpperCase().slice(0, 8);
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const fromParam = parsed.searchParams.get('room');
      if (fromParam) {
        return fromParam.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
      }
    } catch {
      // Fall through to phrase/alphanumeric extraction
    }
  }
  const phraseMatch = trimmed.match(/(?:ph[oò]ng|room|m[aã]|code|комната)[\s:#-]*([A-Z0-9]{4,8})/i);
  if (phraseMatch?.[1]) {
    return phraseMatch[1].toUpperCase().slice(0, 8);
  }
  return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
}

interface RoomLookupState {
  code: string;
  exists: boolean;
  status?: 'LOBBY' | 'PLAYING';
  playersCount?: number;
  openSeats?: number;
}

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
  botDifficulty: BotDifficulty;
  onChangeBotDifficulty: (diff: BotDifficulty) => void;
  playerProfile: PlayerProfile;
  onStartQuickPlay: () => void;
  onStartVsAi: () => void;
  onStartLocalCustom: () => void;
  onOpenRules: () => void;
  onOpenRecords: (tab?: RecordsTab) => void;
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
  onlineEnabled: boolean;
  apiBaseUrl?: string;
  resumableRoomCode?: string | null;
  onResumeSavedRoom?: (code: string) => void;
  onCloseSavedRoom?: (code: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onLeaveRoom: () => void;
  onCloseRoom: () => void;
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
  botDifficulty,
  onChangeBotDifficulty,
  playerProfile,
  onStartQuickPlay,
  onStartVsAi,
  onStartLocalCustom,
  onOpenRules,
  onOpenRecords,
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
  onlineEnabled,
  apiBaseUrl = '',
  resumableRoomCode = null,
  onResumeSavedRoom,
  onCloseSavedRoom,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onCloseRoom,
  onClaimSeat,
  onConfigureRoomSeat,
  onSetRoomSeatCharacter,
  onSetRoomDiceMode,
  onStartOnline,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [iconError, setIconError] = useState(false);
  const [roomLookup, setRoomLookup] = useState<RoomLookupState | null>(null);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const joinInputRef = useRef<HTMLInputElement | null>(null);
  const t = I18N[lang];

  const activeLocalCount = CLOCKWISE_SEATS.filter(
    (s) => localPlayers[s].control !== 'off'
  ).length;
  const isHost = Boolean(room && room.hostClientId === myClientId);
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  // Live room code lookup is available only when the multiplayer backend is configured.
  useEffect(() => {
    if (!onlineEnabled || preGameScreen !== 'ONLINE_ENTRY') {
      setRoomLookup(null);
      return;
    }
    const clean = joinCodeInput.trim().toUpperCase();
    if (clean.length < 4) {
      setRoomLookup(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`${apiBaseUrl}/api/rooms/${encodeURIComponent(clean)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          setRoomLookup({ code: clean, exists: false });
          return;
        }
        const data = (await res.json()) as {
          exists: boolean;
          status?: 'LOBBY' | 'PLAYING';
          playersCount?: number;
          openSeats?: number;
        };
        setRoomLookup({
          code: clean,
          exists: Boolean(data.exists),
          status: data.status,
          playersCount: data.playersCount,
          openSeats: data.openSeats,
        });
      } catch {
        // Ignore aborted or transient fetch errors
      }
    }, 240);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [onlineEnabled, apiBaseUrl, preGameScreen, joinCodeInput]);

  const handleCopyInvite = () => {
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.roomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleNativeShare = () => {
    if (!room || !canNativeShare) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    navigator
      .share({
        title: t.brandTitle,
        text: `${t.inviteCodeLabel}: ${room.roomCode}`,
        url,
      })
      .catch(() => {});
  };

  const handlePasteRoomCode = async () => {
    setPasteHint(null);
    try {
      if (!navigator.clipboard?.readText) {
        setPasteHint(t.pasteFailedHint);
        joinInputRef.current?.focus();
        return;
      }
      const clipText = await navigator.clipboard.readText();
      const extracted = extractRoomCode(clipText);
      if (extracted) {
        onChangeJoinCodeInput(extracted);
      } else {
        setPasteHint(t.pasteFailedHint);
        joinInputRef.current?.focus();
      }
    } catch {
      setPasteHint(t.pasteFailedHint);
      joinInputRef.current?.focus();
    }
  };

  const isDefaultSeatName = (seat: SeatIndex, name: string): boolean => {
    const trimmed = name.trim();
    if (!trimmed) return true;
    return Object.values(I18N).some((dict) => {
      const sName = dict.seatNames[seat];
      return (
        trimmed === dict.defaultPlayerYou(sName) ||
        trimmed === dict.defaultPlayerBot(sName) ||
        trimmed === dict.defaultPlayerHuman(sName)
      );
    });
  };

  // SCREEN 01 — HOME (3D rotating board completely open in center!)
  if (preGameScreen === 'HOME') {
    return (
      <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between safe-frame [@media(max-height:500px)]:gap-1">
        {/* Top bar: Bold CỜ CÁ NGỰA emblem + language switcher + rules/mute buttons */}
        <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 sm:gap-3 lg:gap-4 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-start [@media(max-height:500px)]:justify-between">
          <div className="pointer-events-auto flex items-center justify-between sm:justify-start gap-2 sm:gap-3 min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {!iconError ? (
                <img
                  src={gameIconImg}
                  alt={t.brandTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setIconError(true)}
                  className="w-9 h-9 min-[380px]:w-10 min-[380px]:h-10 sm:w-12 sm:h-12 rounded-2xl border-2 border-[#321E14] object-cover shadow-md shrink-0 bg-[#FAF0DC]"
                />
              ) : (
                <svg viewBox="0 0 56 56" className="w-9 h-9 min-[380px]:w-10 min-[380px]:h-10 sm:w-12 sm:h-12 shrink-0" aria-hidden="true">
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
              )}
              <div className="min-w-0">
                <h1
                  className="font-display text-lg min-[380px]:text-xl md:text-2xl lg:text-4xl font-black tracking-tight leading-snug text-[#FAF0DC] truncate"
                  style={{ textShadow: '0 2px 4px rgba(50, 30, 20, 0.48)' }}
                >
                  {t.brandTitle}
                </h1>
                <p className="text-[11px] sm:text-xs lg:text-sm font-semibold text-[#FAF0DC]/90 truncate">
                  {t.brandSubtitle}
                  {playerProfile.gamesPlayed > 0 && (
                    <span className="hidden lg:inline font-mono tabular-nums text-[#FAD282]">
                      {' '}
                      · {t.careerStats(playerProfile.gamesPlayed, playerProfile.wins, playerProfile.kicks)}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? t.muteOn : t.muteOff}
              className="sm:hidden w-10 h-10 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/45 text-[#321E14] flex items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer shrink-0"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 lg:gap-2 shrink-0 flex-wrap justify-between sm:justify-end">
            <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
            <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onOpenRecords('PROFILE')}
                aria-label={t.recordsButton}
                title={t.recordsButton}
                className="h-10 lg:h-11 px-2 min-[380px]:px-2.5 lg:px-3.5 rounded-2xl bg-[#FAD282] border border-[#321E14]/45 text-[#321E14] font-bold text-[11px] lg:text-sm flex items-center gap-1 lg:gap-1.5 shadow-md hover:bg-[#F5C569] transition-colors cursor-pointer min-w-0"
              >
                <Trophy className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                <span className="truncate">{t.recordsButton}</span>
              </button>
              <button
                type="button"
                onClick={onOpenRules}
                className="h-10 lg:h-11 px-2 min-[380px]:px-2.5 lg:px-4 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/45 text-[#321E14] font-bold text-[11px] lg:text-sm flex items-center gap-1 lg:gap-2 shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                <span>{t.rulesButton}</span>
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? t.muteOn : t.muteOff}
                className="hidden sm:flex w-10 h-10 lg:w-11 lg:h-11 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/45 text-[#321E14] items-center justify-center shadow-md hover:bg-[#FAD282] transition-colors cursor-pointer shrink-0"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </header>

        {/* Bottom Dock: 4-Team Character Selector + Primary Start Playing + Play With Friends */}
        <div className="flex flex-col items-center gap-1.5 sm:gap-2 pb-0.5 [@media(max-height:500px)]:gap-1">
          <CharacterSelector
            lang={lang}
            seatCharacters={seatCharacters}
            onSelectCharacter={onChangeSeatCharacter}
          />

          <div className="pointer-events-auto flex flex-row items-center gap-1.5 sm:gap-2 w-full max-w-lg sm:max-w-2xl bg-[#FAF0DC]/95 border-2 border-[#321E14] rounded-2xl sm:rounded-3xl p-1.5 sm:p-2 shadow-2xl">
            <button
              type="button"
              data-start="true"
              onClick={() => onNavigate('MODE')}
              className="flex-1 min-w-0 h-11 sm:h-14 [@media(max-height:500px)]:h-10 px-2.5 sm:px-6 rounded-xl sm:rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-display font-extrabold text-xs min-[380px]:text-sm sm:text-base flex items-center justify-center gap-1.5 sm:gap-2 hover:bg-[#DF4E46] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current shrink-0" />
              <span className="truncate">{t.startPlaying}</span>
            </button>

            {onlineEnabled ? (
              <button
                type="button"
                onClick={() => onNavigate('ONLINE_ENTRY')}
                className="flex-1 min-w-0 h-11 sm:h-14 [@media(max-height:500px)]:h-10 px-2.5 sm:px-5 rounded-xl sm:rounded-2xl bg-[#321E14] text-[#FAF0DC] font-display font-bold text-[11px] min-[380px]:text-xs sm:text-base flex items-center justify-center gap-1.5 sm:gap-2 hover:bg-[#492C1E] transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.playWithFriends}</span>
              </button>
            ) : (
              <div className="flex-1 min-w-0 h-11 sm:h-14 [@media(max-height:500px)]:h-10 px-2.5 sm:px-5 rounded-xl sm:rounded-2xl bg-[#321E14]/80 text-[#FAF0DC]/85 font-display font-bold text-[11px] min-[380px]:text-xs sm:text-base flex items-center justify-center gap-1.5 sm:gap-2">
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.onlineComingSoon}</span>
              </div>
            )}
          </div>

          <p className="hidden sm:block [@media(max-height:500px)]:hidden px-4 py-1.5 rounded-full bg-[#321E14]/90 text-xs font-semibold text-[#FAF0DC] text-center shadow-md">
            {t.homeHint}
          </p>

          <p
            className="[@media(max-height:500px)]:hidden text-[10px] sm:text-[11px] font-medium text-[#FAF0DC]/85 text-center tracking-wide"
            style={{ textShadow: '0 1px 4px rgba(50, 30, 20, 0.55)' }}
          >
            © 2026 diaryofagianna. All rights reserved.
          </p>
        </div>
      </div>
    );
  }

  // SCREEN 02 — GAME MODE & SUB-SCREENS
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center safe-frame bg-[#321E14]/45 pointer-events-auto">
      <div className="w-full max-w-3xl max-h-full flex flex-col overflow-hidden bg-[#FAF0DC] border-2 border-[#321E14] rounded-3xl shadow-2xl text-[#321E14]">
        {/* Header with Back */}
        <div className="flex items-center justify-between gap-2 sm:gap-3 px-3.5 sm:px-7 pt-3.5 sm:pt-5 pb-3 sm:pb-4 border-b border-[#321E14]/20 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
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
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#E8EFCF] border border-[#321E14]/35 text-[#321E14] flex items-center justify-center hover:bg-[#FAD282] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h2 className="font-display text-sm sm:text-xl font-extrabold text-[#321E14] leading-snug line-clamp-2 sm:truncate">
              {preGameScreen === 'MODE' && t.modeTitle}
              {preGameScreen === 'LOCAL_SETUP' && t.localSetupTitle}
              {preGameScreen === 'ONLINE_ENTRY' && t.onlineEntryTitle}
              {preGameScreen === 'LOBBY' && t.lobbyTitle}
            </h2>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
            <button
              type="button"
              onClick={() => onOpenRecords('LEADERBOARD')}
              aria-label={t.recordsButton}
              title={t.recordsButton}
              className="w-10 h-10 sm:w-auto sm:h-11 sm:px-3 rounded-xl bg-[#C3DCCA] border border-[#321E14]/35 text-[#321E14] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#B2D3BC] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.recordsTabLeaderboard}</span>
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              aria-label={t.rulesButton}
              title={t.rulesButton}
              className="w-10 h-10 sm:w-auto sm:h-11 sm:px-3.5 rounded-xl bg-[#FAD282] border border-[#321E14]/35 text-[#321E14] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#F5C569] cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.rulesButton}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-7 pb-4 sm:pb-6">

        {/* SCREEN 02: 4-Mode Cards + Dice Rule & AI Difficulty */}
        {preGameScreen === 'MODE' && (
          <div className="mt-4 sm:mt-5 space-y-4 sm:space-y-5">
            {playerProfile.gamesPlayed > 0 && (
              <div className="text-xs font-semibold text-[#5B4435] font-mono tabular-nums">
                {t.careerStats(playerProfile.gamesPlayed, playerProfile.wins, playerProfile.kicks)}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <div className="mt-2.5 font-display text-lg font-extrabold text-[#321E14]">
                  {t.modeVsAiTitle}
                </div>
                <p className="mt-1 text-xs text-[#321E14]/85">
                  {t.modeVsAiDesc}
                </p>
              </button>

              {onlineEnabled && <button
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
                <div className="mt-2.5 font-display text-lg font-extrabold text-[#321E14]">
                  {t.modeOnlineTitle}
                </div>
                <p className="mt-1 text-xs text-[#321E14]/85">
                  {t.modeOnlineDesc}
                </p>
              </button>}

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
                <div className="mt-2.5 font-display text-lg font-extrabold text-[#321E14]">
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
                <div className="mt-2.5 font-display text-lg font-extrabold text-[#321E14]">
                  {t.modeQuickTitle}
                </div>
                <p className="mt-1 text-xs text-[#321E14]/85">
                  {t.modeQuickDesc}
                </p>
              </button>
            </div>

            {/* Dice Rule & AI Difficulty Toggles */}
            <div className="space-y-2.5 pt-3 border-t border-[#321E14]/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-[#321E14]">
                  {t.defaultDiceLabel}
                </span>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E8EFCF] border border-[#321E14]/30 rounded-xl max-w-full">
                  <button
                    type="button"
                    onClick={() => onChangeLocalDiceMode('two')}
                    className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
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
                    className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      localDiceMode === 'one'
                        ? 'bg-[#321E14] text-[#FAF0DC]'
                        : 'text-[#321E14]'
                    }`}
                  >
                    {t.oneDice}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-[#321E14]">
                  {t.botDifficultyLabel}
                </span>
                <div className="flex items-center gap-1 p-1 bg-[#E8EFCF] border border-[#321E14]/30 rounded-xl max-w-full">
                  {(['casual', 'smart'] as BotDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => onChangeBotDifficulty(diff)}
                      className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        botDifficulty === diff
                          ? 'bg-[#321E14] text-[#FAF0DC]'
                          : 'text-[#321E14]'
                      }`}
                    >
                      {diff === 'casual' ? t.botCasual : t.botSmart}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* LOCAL PASS-AND-PLAY SETUP */}
        {preGameScreen === 'LOCAL_SETUP' && (
          <div className="mt-4 space-y-4">
            <div className="space-y-2">
              {CLOCKWISE_SEATS.map((seat) => {
                const theme = SEAT_THEMES[seat];
                const seatName = t.seatNames[seat];
                const player = localPlayers[seat];
                return (
                  <div
                    key={seat}
                    className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 p-2.5 rounded-2xl border border-[#321E14]/25 bg-[#FFF9ED]"
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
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
                        className="flex-1 min-w-0 bg-transparent text-base sm:text-sm font-bold text-[#321E14] focus:outline-none border-b border-transparent focus:border-[#321E14] py-1 disabled:opacity-45"
                      />
                    </div>
                    <div className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center gap-1 bg-[#E8EFCF] border border-[#321E14]/20 p-0.5 rounded-xl shrink-0">
                      {(['human', 'bot', 'off'] as SeatControl[]).map((ctrl) => (
                        <button
                          key={ctrl}
                          type="button"
                          onClick={() => {
                            const shouldResetName = isDefaultSeatName(seat, player.name);
                            onUpdateLocalPlayer(seat, {
                              control: ctrl,
                              name:
                                shouldResetName
                                  ? ctrl === 'bot'
                                    ? t.defaultPlayerBot(seatName)
                                    : ctrl === 'human'
                                      ? t.defaultPlayerHuman(seatName)
                                      : player.name
                                  : player.name,
                            });
                          }}
                          className={`px-2.5 sm:px-3 min-h-[38px] py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap text-center ${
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#321E14]/15">
              <span className="text-xs font-bold text-[#321E14]">{t.diceModeLabel}</span>
              <div className="flex items-center gap-1 p-1 bg-[#E8EFCF] border border-[#321E14]/25 rounded-xl">
                {(['two', 'one'] as DiceMode[]).map((dm) => (
                  <button
                    key={dm}
                    type="button"
                    onClick={() => onChangeLocalDiceMode(dm)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                      localDiceMode === dm ? 'bg-[#321E14] text-[#FAF0DC]' : 'text-[#321E14]'
                    }`}
                  >
                    {dm === 'two' ? t.twoDiceShort : t.oneDice}
                  </button>
                ))}
              </div>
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
              className="w-full h-13 sm:h-14 px-6 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-display font-extrabold text-base flex items-center justify-center gap-2 hover:bg-[#DF4E46] disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-5 h-5 fill-current" />
              {t.enter3dBoard}
            </button>
          </div>
        )}

        {/* ONLINE ENTRY */}
        {preGameScreen === 'ONLINE_ENTRY' && onlineEnabled && (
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
                className="mt-1.5 w-full h-12 px-4 rounded-2xl border border-[#321E14]/35 bg-[#FFF9ED] text-base sm:text-sm font-bold text-[#321E14] focus:outline-none focus:border-[#321E14]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-[#321E14]">
                {t.diceModeLabel}
              </span>
              <div className="flex items-center gap-1 p-1 bg-[#E8EFCF] border border-[#321E14]/25 rounded-xl">
                {(['two', 'one'] as DiceMode[]).map((dm) => (
                  <button
                    key={dm}
                    type="button"
                    onClick={() => onChangeLocalDiceMode(dm)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                      localDiceMode === dm ? 'bg-[#321E14] text-[#FAF0DC]' : 'text-[#321E14]'
                    }`}
                  >
                    {dm === 'two' ? t.twoDiceShort : t.oneDice}
                  </button>
                ))}
              </div>
            </div>

            {resumableRoomCode && onResumeSavedRoom && (
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                <button
                  type="button"
                  disabled={wsConnecting}
                  onClick={() => onResumeSavedRoom(resumableRoomCode)}
                  className="w-full h-12 px-4 rounded-2xl bg-[#C3DCCA] border-2 border-[#321E14] text-[#321E14] font-display font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-[#B2D3BC] disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>{t.resumeSavedRoomBtn(resumableRoomCode)}</span>
                </button>
                {onCloseSavedRoom && (
                  <button
                    type="button"
                    disabled={wsConnecting}
                    onClick={() => {
                      const confirmation = lang === 'vn'
                        ? `Đóng phòng đã lưu ${resumableRoomCode}? Chỉ chủ phòng đã xác minh mới được phép. Phòng có người khác đang kết nối sẽ không bị đóng.`
                        : lang === 'ru'
                          ? `Закрыть сохранённую комнату ${resumableRoomCode}? Только подтверждённый создатель может это сделать. Комната с другими подключёнными игроками останется открытой.`
                          : `Close saved room ${resumableRoomCode}? Only its verified creator can do this. A room with other connected players will remain open.`;
                      if (window.confirm(confirmation)) onCloseSavedRoom(resumableRoomCode);
                    }}
                    className="h-12 px-4 rounded-2xl bg-[#FAB4B4]/70 border border-[#F15F57] text-[#321E14] font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#FAB4B4] disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    {lang === 'vn' ? 'Đóng phòng cũ' : lang === 'ru' ? 'Закрыть старую' : 'Close saved room'}
                  </button>
                )}
              </div>
            )}

            {onlineError && (
              <div
                role="alert"
                className="p-3 rounded-2xl bg-[#FAB4B4]/45 border border-[#F15F57] text-xs font-bold text-[#321E14]"
              >
                {onlineError}
              </div>
            )}

            {pasteHint && (
              <div className="p-3 rounded-2xl bg-[#FAD282]/55 border border-[#321E14]/35 text-xs font-bold text-[#321E14]">
                {pasteHint}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={wsConnecting}
                onClick={onCreateRoom}
                className="h-12 sm:h-14 px-5 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] font-display font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-[#DF4E46] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {wsConnecting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Users className="w-4 h-4" />
                )}
                {t.createRoom}
              </button>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!wsConnecting && joinCodeInput.trim()) onJoinRoom();
                }}
                className="flex flex-col min-[380px]:flex-row items-stretch gap-2"
              >
                <div className="relative flex-1 min-w-0 flex items-center">
                  <input
                    ref={joinInputRef}
                    type="text"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    value={joinCodeInput}
                    onChange={(e) => {
                      setPasteHint(null);
                      onChangeJoinCodeInput(extractRoomCode(e.target.value));
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text');
                      if (pasted) {
                        e.preventDefault();
                        setPasteHint(null);
                        onChangeJoinCodeInput(extractRoomCode(pasted));
                      }
                    }}
                    placeholder={t.roomCodePlaceholder}
                    aria-label={t.roomCodeAria}
                    className="w-full h-12 sm:h-14 pl-3.5 pr-11 rounded-2xl border border-[#321E14]/35 bg-[#FFF9ED] font-mono text-base sm:text-sm font-bold uppercase tracking-wider text-[#321E14] focus:outline-none focus:border-[#321E14]"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePasteRoomCode()}
                    aria-label={t.pasteRoomCode}
                    title={t.pasteRoomCode}
                    className="absolute right-1.5 w-9 h-9 rounded-xl bg-[#E8EFCF] border border-[#321E14]/25 text-[#321E14] flex items-center justify-center hover:bg-[#FAD282] cursor-pointer shrink-0"
                  >
                    <ClipboardPaste className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={wsConnecting || !joinCodeInput.trim()}
                  className="h-12 sm:h-14 px-5 rounded-2xl bg-[#321E14] text-[#FAF0DC] font-bold text-sm hover:bg-[#492C1E] disabled:opacity-45 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {wsConnecting ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : (
                    t.joinRoom
                  )}
                </button>
              </form>
            </div>

            {onCloseSavedRoom && extractRoomCode(joinCodeInput).length === 8 && (
              <button
                type="button"
                disabled={wsConnecting}
                onClick={() => {
                  const code = extractRoomCode(joinCodeInput);
                  const confirmation = lang === 'vn'
                    ? `Yêu cầu đóng phòng ${code}? Chỉ chủ phòng đã xác minh mới được phép. Phòng còn người chơi khác sẽ không bị đóng.`
                    : lang === 'ru'
                      ? `Закрыть комнату ${code}? Только подтверждённый создатель может это сделать. Если подключены другие игроки, закрытие будет отклонено.`
                      : `Request to close room ${code}? Only its verified creator can do this. The server will refuse while other players are connected.`;
                  if (window.confirm(confirmation)) onCloseSavedRoom(code);
                }}
                className="w-full h-10 px-4 rounded-xl bg-[#FAB4B4]/55 border border-[#F15F57]/60 text-[#321E14] text-xs font-bold flex items-center justify-center gap-2 hover:bg-[#FAB4B4]/80 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {lang === 'vn' ? 'Đóng phòng theo mã (chủ phòng)' : lang === 'ru' ? 'Закрыть по коду (создатель)' : 'Close room by code (creator only)'}
              </button>
            )}

            {roomLookup && (
              <div
                className={`text-xs font-bold px-3.5 py-2.5 rounded-2xl border ${
                  roomLookup.exists
                    ? 'bg-[#C3DCCA]/65 border-[#321E14]/30 text-[#321E14]'
                    : 'bg-[#FAB4B4]/40 border-[#F15F57]/60 text-[#321E14]'
                }`}
              >
                {!roomLookup.exists
                  ? t.roomLookupMissing
                  : roomLookup.status === 'PLAYING'
                    ? t.roomLookupPlaying
                    : t.roomLookupFound(roomLookup.playersCount ?? 1, roomLookup.openSeats ?? 0)}
              </div>
            )}
          </div>
        )}

        {/* SCREEN 03 — LOBBY */}
        {preGameScreen === 'LOBBY' && room && (
          <div className="mt-4 sm:mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-[#FAD282]/55 border border-[#321E14]/35">
              <div>
                <div className="text-xs font-semibold text-[#5B4435]">
                  {t.inviteCodeLabel}
                </div>
                <div className="font-mono text-xl sm:text-2xl font-extrabold tracking-widest text-[#321E14]">
                  {room.roomCode}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="h-11 px-3.5 rounded-2xl bg-[#FAF0DC] border border-[#321E14]/40 text-[#321E14] text-xs font-bold flex items-center gap-1.5 hover:bg-[#FFF9ED] cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? t.copiedCodeOnly : t.copyCodeOnly}
                </button>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="h-11 px-3.5 rounded-2xl bg-[#321E14] text-[#FAF0DC] text-xs font-bold flex items-center gap-1.5 hover:bg-[#492C1E] cursor-pointer whitespace-nowrap"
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
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    aria-label={t.shareInviteNative}
                    className="h-11 px-3.5 rounded-2xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] text-xs font-bold flex items-center gap-1.5 hover:bg-[#DF4E46] cursor-pointer whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {t.shareInviteNative}
                  </button>
                )}
                {room.canCloseRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      const confirmation = lang === 'vn'
                        ? `Đóng phòng ${room.roomCode}? Thao tác này không thể hoàn tác. Phòng có người chơi khác đang kết nối sẽ bị từ chối đóng.`
                        : lang === 'ru'
                          ? `Закрыть комнату ${room.roomCode}? Это действие нельзя отменить. Если подключены другие игроки, сервер откажет в закрытии.`
                          : `Close room ${room.roomCode}? This cannot be undone. The server will refuse while other players are connected.`;
                      if (window.confirm(confirmation)) onCloseRoom();
                    }}
                    className="h-11 px-3.5 rounded-2xl bg-[#FAB4B4]/70 border border-[#F15F57] text-[#321E14] text-xs font-bold flex items-center gap-1.5 hover:bg-[#FAB4B4] cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {lang === 'vn' ? 'Đóng phòng' : lang === 'ru' ? 'Закрыть комнату' : 'Close room'}
                  </button>
                )}
              </div>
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
                const isSeatHost =
                  Boolean(info.occupantClientId) && info.occupantClientId === room.hostClientId;
                const canClaim = !info.occupantClientId && info.control !== 'off';

                return (
                  <div
                    key={seat}
                    className={`p-3 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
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
                          {isSeatHost ? ` · ${t.hostTag}` : ''}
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

                    {( (canClaim && !isMine) || (isHost && !info.occupantClientId) ) && (
                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        {canClaim && !isMine && (
                          <button
                            type="button"
                            onClick={() => onClaimSeat(seat)}
                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#FAF0DC] border border-[#321E14]/45 text-xs font-bold text-[#321E14] hover:bg-[#FAD282] cursor-pointer whitespace-nowrap"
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
                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#E8EFCF] border border-[#321E14]/25 text-xs font-bold text-[#321E14] hover:bg-[#FAD282] cursor-pointer whitespace-nowrap"
                          >
                            {info.control === 'human'
                              ? t.seatWaitShort
                              : info.control === 'bot'
                                ? t.seatBotShort
                                : t.seatOffShort}
                          </button>
                        )}
                      </div>
                    )}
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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

        <p className="px-4 sm:px-7 py-3 border-t border-[#321E14]/15 text-center text-[11px] font-medium text-[#5B4435] shrink-0">
          © 2026 diaryofagianna. All rights reserved.
        </p>
      </div>
    </div>
  );
};
