import React from 'react';
import { Play } from 'lucide-react';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from '../../game/boardGeometry.ts';
import type { CharacterId } from '../../game/characters.ts';
import type { DiceMode, PlayerConfig, SeatControl } from '../../game/rules.ts';
import { I18N, type Lang } from '../../i18n.ts';
import { CharacterSelector } from '../CharacterSelector.tsx';
import { HorsePiece } from '../HorsePiece.tsx';

interface LocalSetupScreenProps {
  lang: Lang;
  seatCharacters: Record<SeatIndex, CharacterId>;
  onChangeSeatCharacter: (seat: SeatIndex, character: CharacterId) => void;
  localPlayers: Record<SeatIndex, PlayerConfig>;
  onUpdateLocalPlayer: (seat: SeatIndex, patch: Partial<PlayerConfig>) => void;
  localDiceMode: DiceMode;
  onChangeLocalDiceMode: (mode: DiceMode) => void;
  onStartLocalCustom: () => void;
}

function isDefaultSeatName(seat: SeatIndex, name: string): boolean {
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
}

const LocalSetupScreen: React.FC<LocalSetupScreenProps> = ({
  lang,
  seatCharacters,
  onChangeSeatCharacter,
  localPlayers,
  onUpdateLocalPlayer,
  localDiceMode,
  onChangeLocalDiceMode,
  onStartLocalCustom,
}) => {
  const t = I18N[lang];
  const activeLocalCount = CLOCKWISE_SEATS.filter(
    (s) => localPlayers[s].control !== 'off'
  ).length;

  return (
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
                        name: shouldResetName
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
        <p className="text-xs font-semibold text-[#F15F57]">{t.needTwoTeams}</p>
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
  );
};

export default LocalSetupScreen;
