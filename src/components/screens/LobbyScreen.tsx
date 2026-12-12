import React, { useState } from 'react';
import { Check, Copy, Play, Share2 } from 'lucide-react';
import { CLOCKWISE_SEATS, type SeatIndex } from '../../game/boardGeometry.ts';
import type { CharacterId } from '../../game/characters.ts';
import type { RoomSnapshot } from '../../game/protocol.ts';
import type { DiceMode, SeatControl } from '../../game/rules.ts';
import { I18N, type Lang } from '../../i18n.ts';
import { CharacterSelector } from '../CharacterSelector.tsx';
import { HorsePiece } from '../HorsePiece.tsx';

interface LobbyScreenProps {
  lang: Lang;
  room: RoomSnapshot;
  myClientId: string;
  mySeat: SeatIndex | null;
  seatCharacters: Record<SeatIndex, CharacterId>;
  onlineError: string | null;
  onClaimSeat: (seat: SeatIndex) => void;
  onConfigureRoomSeat: (seat: SeatIndex, control: SeatControl) => void;
  onSetRoomSeatCharacter: (seat: SeatIndex, character: CharacterId) => void;
  onSetRoomDiceMode: (mode: DiceMode) => void;
  onStartOnline: () => void;
}

const LobbyScreen: React.FC<LobbyScreenProps> = ({
  lang,
  room,
  myClientId,
  mySeat,
  seatCharacters,
  onlineError,
  onClaimSeat,
  onConfigureRoomSeat,
  onSetRoomSeatCharacter,
  onSetRoomDiceMode,
  onStartOnline,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const t = I18N[lang];
  const isHost = room.hostClientId === myClientId;
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopyInvite = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(room.roomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleNativeShare = () => {
    if (!canNativeShare) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    navigator
      .share({
        title: t.brandTitle,
        text: `${t.inviteCodeLabel}: ${room.roomCode}`,
        url,
      })
      .catch(() => {});
  };

  return (
    <div className="mt-4 sm:mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-[#FAD282]/55 border border-[#321E14]/35">
        <div>
          <div className="text-xs font-semibold text-[#5B4435]">{t.inviteCodeLabel}</div>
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

              {((canClaim && !isMine) || (isHost && !info.occupantClientId)) && (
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
          canEditSeat={(seat) => isHost || room.seats[seat].occupantClientId === myClientId}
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
  );
};

export default LobbyScreen;
