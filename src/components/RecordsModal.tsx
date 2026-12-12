import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  History,
  LogIn,
  LogOut,
  RefreshCw,
  Trash2,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { getFirebaseErrorCode, isAuthPopupDismissed } from '../firebase.ts';
import type { CharacterId } from '../game/characters.ts';
import type { LocalMatchRecord, PlayerProfile } from '../game/playerProfile.ts';
import type { BotDifficulty } from '../game/rules.ts';
import { I18N, type Lang } from '../i18n.ts';
import {
  deleteCloudMatchRecord,
  fetchGlobalLeaderboard,
  fetchMyCloudMatchHistory,
  type CloudMatchRecord,
  type LeaderboardEntryRecord,
} from '../services/recordsService.ts';
import { HorsePiece } from './HorsePiece.tsx';

export type RecordsTab = 'PROFILE' | 'HISTORY' | 'LEADERBOARD';

interface RecordsModalProps {
  open: boolean;
  initialTab?: RecordsTab;
  lang: Lang;
  user: User | null;
  authReady: boolean;
  playerProfile: PlayerProfile;
  favoriteCharacter: CharacterId;
  localHistory: LocalMatchRecord[];
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveProfile: (name: string, botDifficulty: BotDifficulty) => Promise<void>;
}

export const RecordsModal: React.FC<RecordsModalProps> = ({
  open,
  initialTab = 'PROFILE',
  lang,
  user,
  authReady,
  playerProfile,
  favoriteCharacter,
  localHistory,
  onClose,
  onSignIn,
  onSignOut,
  onSaveProfile,
}) => {
  const t = I18N[lang];
  const [tab, setTab] = useState<RecordsTab>(initialTab);
  const [draftName, setDraftName] = useState(playerProfile.displayName);
  const [draftDiff, setDraftDiff] = useState<BotDifficulty>(playerProfile.botDifficulty);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [cloudHistory, setCloudHistory] = useState<CloudMatchRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryRecord[]>([]);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setDraftName(playerProfile.displayName);
      setDraftDiff(playerProfile.botDifficulty);
      setAuthError(null);
      setHistoryError(false);
    }
  }, [open, initialTab, playerProfile.displayName, playerProfile.botDifficulty]);

  const loadCloudHistory = useCallback(async () => {
    if (!user) {
      setCloudHistory([]);
      return;
    }
    setHistoryLoading(true);
    try {
      const list = await fetchMyCloudMatchHistory(user.uid);
      setCloudHistory(list);
    } catch {
      // Fall back quietly to local history if offline
    } finally {
      setHistoryLoading(false);
    }
  }, [user]);

  const loadLeaderboard = useCallback(async () => {
    setBoardLoading(true);
    setBoardError(false);
    try {
      const rows = await fetchGlobalLeaderboard();
      setLeaderboard(rows);
    } catch {
      setBoardError(true);
    } finally {
      setBoardLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !authReady) return;
    if (tab === 'HISTORY') {
      void loadCloudHistory();
    } else if (tab === 'LEADERBOARD') {
      void loadLeaderboard();
    }
  }, [open, authReady, tab, loadCloudHistory, loadLeaderboard]);

  if (!open) return null;

  const winRate =
    playerProfile.gamesPlayed > 0
      ? Math.round((playerProfile.wins / playerProfile.gamesPlayed) * 100)
      : 0;

  const shownHistory: Array<LocalMatchRecord & { isCloud?: boolean }> = user
    ? cloudHistory.map((m) => ({ ...m, isCloud: true }))
    : localHistory;

  const formatModeLabel = (mode: LocalMatchRecord['mode']) => {
    if (mode === 'online') return t.recordsModeOnline;
    if (mode === 'local') return t.recordsModeLocal;
    return t.recordsModeAi;
  };

  const formatDate = (ms: number) => {
    try {
      return new Intl.DateTimeFormat(lang === 'vn' ? 'vi-VN' : lang === 'ru' ? 'ru-RU' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ms));
    } catch {
      return '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="records-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 pt-[max(0.625rem,env(safe-area-inset-top))] pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-[#321E14]/55 pointer-events-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[min(88dvh,calc(100dvh-1.5rem))] flex flex-col bg-[#FAF0DC] border-2 border-[#321E14] rounded-3xl shadow-2xl text-[#321E14] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[#321E14]/20 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#FAD282] border border-[#321E14]/40 flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-[#321E14]" />
            </span>
            <h2 id="records-modal-title" className="font-display text-base sm:text-xl font-extrabold truncate">
              {t.recordsModalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.recordsCloseAria}
            className="w-10 h-10 rounded-xl bg-[#E8EFCF] border border-[#321E14]/30 flex items-center justify-center hover:bg-[#FAD282] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 sm:px-6 pt-3 flex items-center gap-1.5 shrink-0">
          {(
            [
              { id: 'PROFILE', label: t.recordsTabProfile, Icon: UserIcon },
              { id: 'HISTORY', label: t.recordsTabHistory, Icon: History },
              { id: 'LEADERBOARD', label: t.recordsTabLeaderboard, Icon: Trophy },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex-1 min-w-0 h-10 px-2 sm:px-3 rounded-xl text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 border transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#321E14] border-[#321E14] text-[#FAF0DC]'
                  : 'bg-[#FFF9ED] border-[#321E14]/25 text-[#321E14] hover:bg-[#FAD282]/55'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4">
          {tab === 'PROFILE' && (
            <>
              {/* Account Card */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FFF9ED] border border-[#321E14]/25 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#C3DCCA] border border-[#321E14]/30 flex items-center justify-center shrink-0 overflow-hidden">
                    {user?.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Avatar'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <HorsePiece
                        seat={3}
                        horseId={0}
                        character={favoriteCharacter}
                        size={36}
                        lang={lang}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-sm sm:text-base font-extrabold truncate">
                      {playerProfile.displayName || user?.displayName || t.defaultOnlinePlayer}
                    </div>
                    <div className="text-xs text-[#5B4435] truncate">
                      {user ? `${t.recordsCloudSynced} · ${user.email ?? ''}` : t.recordsGuestHint}
                    </div>
                  </div>
                </div>

                {user ? (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={async () => {
                      setAuthBusy(true);
                      setAuthError(null);
                      try {
                        await onSignOut();
                      } catch {
                        setAuthError(t.recordsAuthFailed);
                      } finally {
                        setAuthBusy(false);
                      }
                    }}
                    className="h-10 px-3.5 rounded-xl bg-[#E8EFCF] border border-[#321E14]/35 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FAD282] cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t.recordsSignOut}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={authBusy || !authReady}
                    onClick={async () => {
                      setAuthBusy(true);
                      setAuthError(null);
                      try {
                        await onSignIn();
                      } catch (err) {
                        if (!isAuthPopupDismissed(err)) {
                          const code = getFirebaseErrorCode(err);
                          if (code === 'auth/popup-blocked') {
                            setAuthError(t.recordsAuthPopupBlocked);
                          } else if (code === 'auth/unauthorized-domain') {
                            setAuthError(t.recordsAuthUnauthorizedDomain);
                          } else {
                            setAuthError(t.recordsAuthFailed);
                          }
                        }
                      } finally {
                        setAuthBusy(false);
                      }
                    }}
                    className="h-10 px-3.5 rounded-xl bg-[#F15F57] border border-[#321E14] text-[#FAF0DC] text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-[#DF4E46] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {t.recordsSignInGoogle}
                  </button>
                )}
              </div>

              {authError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-2xl bg-[#F15F57]/12 border border-[#F15F57]/55 text-xs font-bold text-[#9B221D]"
                >
                  {authError}
                </div>
              )}

              {/* Career KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: t.recordsStatGames, value: playerProfile.gamesPlayed },
                  { label: t.recordsStatWins, value: playerProfile.wins },
                  { label: t.recordsStatWinRate, value: `${winRate}%` },
                  { label: t.recordsStatKicks, value: playerProfile.kicks },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-3 rounded-2xl bg-[#FFF9ED] border border-[#321E14]/20 text-center"
                  >
                    <div className="font-mono text-xl font-extrabold tabular-nums text-[#321E14]">
                      {stat.value}
                    </div>
                    <div className="mt-0.5 text-[11px] font-bold text-[#5B4435]">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>

              {/* Editable Preferences */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSaving(true);
                  setAuthError(null);
                  try {
                    await onSaveProfile(draftName, draftDiff);
                    setSavedNotice(true);
                    setTimeout(() => setSavedNotice(false), 1800);
                  } catch {
                    setAuthError(t.recordsAuthFailed);
                  } finally {
                    setSaving(false);
                  }
                }}
                className="p-4 rounded-2xl bg-[#FFF9ED] border border-[#321E14]/25 space-y-3"
              >
                <div>
                  <label htmlFor="profile-name-input" className="block text-xs font-bold text-[#321E14]">
                    {t.displayNameLabel}
                  </label>
                  <input
                    id="profile-name-input"
                    type="text"
                    maxLength={24}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={t.displayNamePlaceholder}
                    className="mt-1.5 w-full h-11 px-3.5 rounded-xl border border-[#321E14]/35 bg-[#FAF0DC] text-sm font-bold text-[#321E14] focus:outline-none focus:border-[#321E14]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#321E14]">{t.botDifficultyLabel}</span>
                  <div className="flex items-center gap-1 p-1 bg-[#E8EFCF] border border-[#321E14]/25 rounded-xl">
                    {(['casual', 'smart'] as BotDifficulty[]).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => setDraftDiff(diff)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                          draftDiff === diff ? 'bg-[#321E14] text-[#FAF0DC]' : 'text-[#321E14]'
                        }`}
                      >
                        {diff === 'casual' ? t.botCasual : t.botSmart}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full h-11 px-4 rounded-xl bg-[#321E14] text-[#FAF0DC] text-sm font-extrabold inline-flex items-center justify-center gap-2 hover:bg-[#492C1E] disabled:opacity-50 cursor-pointer"
                >
                  {savedNotice ? (
                    <>
                      <Check className="w-4 h-4 text-[#C3DCCA]" />
                      {t.recordsSavedNotice}
                    </>
                  ) : (
                    t.recordsSaveProfile
                  )}
                </button>
              </form>
            </>
          )}

          {tab === 'HISTORY' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#5B4435] min-w-0">
                  {user ? t.recordsCloudSynced : t.recordsHistoryGuestNote}
                </span>
                {user && (
                  <button
                    type="button"
                    onClick={() => void loadCloudHistory()}
                    className="h-8 px-2.5 rounded-lg bg-[#E8EFCF] border border-[#321E14]/25 text-xs font-bold inline-flex items-center gap-1 hover:bg-[#FAD282] cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                    {t.recordsRefresh}
                  </button>
                )}
              </div>

              {historyError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-2xl bg-[#F15F57]/12 border border-[#F15F57]/55 text-xs font-bold text-[#9B221D]"
                >
                  {t.recordsLeaderboardError}
                </div>
              )}

              {historyLoading ? (
                <div className="py-10 text-center text-sm font-semibold text-[#5B4435]">
                  {t.recordsLeaderboardLoading}
                </div>
              ) : shownHistory.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#FFF9ED] border border-[#321E14]/20 text-center text-sm text-[#5B4435]">
                  {t.recordsHistoryEmpty}
                </div>
              ) : (
                <div className="space-y-2">
                  {shownHistory.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-2xl bg-[#FFF9ED] border border-[#321E14]/25 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${
                              m.playerWon
                                ? 'bg-[#C3DCCA] text-[#321E14]'
                                : 'bg-[#FAB4B4]/55 text-[#321E14]'
                            }`}
                          >
                            {m.playerWon ? t.recordsWonBadge : t.recordsLostBadge}
                          </span>
                          <span className="text-xs font-extrabold text-[#321E14]">
                            {t.victoryWinner(m.winnerName)}
                          </span>
                          <span className="text-[11px] font-semibold text-[#5B4435]">
                            · {formatModeLabel(m.mode)}
                            {m.roomCode ? ` (${m.roomCode})` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5B4435] truncate">
                          {m.participantNames.join(' · ')}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#5B4435] flex flex-wrap items-center gap-2">
                          <span>{t.victoryStatsTurns(m.turns)}</span>
                          <span>·</span>
                          <span>{t.victoryStatsKicks(m.playerKicks)}</span>
                          <span>·</span>
                          <span>{m.diceMode === 'two' ? t.twoDiceShort : t.oneDice}</span>
                          {m.playedAtMs > 0 && (
                            <>
                              <span>·</span>
                              <span>{formatDate(m.playedAtMs)}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {m.isCloud && user && (
                        <button
                          type="button"
                          aria-label={t.recordsDeleteMatch}
                          title={t.recordsDeleteMatch}
                          onClick={async () => {
                            setHistoryError(false);
                            try {
                              await deleteCloudMatchRecord(m.id);
                              setCloudHistory((prev) => prev.filter((item) => item.id !== m.id));
                            } catch {
                              setHistoryError(t.recordsLeaderboardError !== '');
                            }
                          }}
                          className="w-9 h-9 rounded-xl border border-[#321E14]/20 text-[#5B4435] hover:bg-[#FAB4B4]/45 hover:text-[#321E14] flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'LEADERBOARD' && (
            <div className="space-y-3">
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => void loadLeaderboard()}
                  className="h-8 px-2.5 rounded-lg bg-[#E8EFCF] border border-[#321E14]/25 text-xs font-bold inline-flex items-center gap-1 hover:bg-[#FAD282] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${boardLoading ? 'animate-spin' : ''}`} />
                  {t.recordsRefresh}
                </button>
              </div>

              {boardLoading ? (
                <div className="py-10 text-center text-sm font-semibold text-[#5B4435]">
                  {t.recordsLeaderboardLoading}
                </div>
              ) : boardError ? (
                <div className="p-5 rounded-2xl bg-[#FAB4B4]/35 border border-[#F15F57]/50 text-center text-xs font-bold text-[#321E14]">
                  {t.recordsLeaderboardError}
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#FFF9ED] border border-[#321E14]/20 text-center text-sm text-[#5B4435]">
                  {t.recordsLeaderboardEmpty}
                </div>
              ) : (
                <div className="space-y-2">
                  {leaderboard.map((row, index) => {
                    const isMe = Boolean(user && row.uid === user.uid);
                    const rate =
                      row.gamesPlayed > 0
                        ? Math.round((row.wins / row.gamesPlayed) * 100)
                        : 0;
                    return (
                      <div
                        key={row.uid}
                        className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                          isMe
                            ? 'bg-[#C3DCCA]/75 border-[#321E14]'
                            : 'bg-[#FFF9ED] border-[#321E14]/25'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl font-mono text-xs font-extrabold flex items-center justify-center shrink-0 ${
                              index === 0
                                ? 'bg-[#FAD282] border border-[#321E14] text-[#321E14]'
                                : index === 1
                                  ? 'bg-[#E8EFCF] border border-[#321E14]/40 text-[#321E14]'
                                  : index === 2
                                    ? 'bg-[#FAB4B4]/70 border border-[#321E14]/40 text-[#321E14]'
                                    : 'bg-[#FAF0DC] text-[#5B4435]'
                            }`}
                          >
                            #{index + 1}
                          </span>
                          <HorsePiece
                            seat={(index % 4) as 0 | 1 | 2 | 3}
                            horseId={0}
                            character={row.favoriteCharacter}
                            size={28}
                            lang={lang}
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold text-[#321E14] truncate">
                              {row.displayName} {isMe ? t.youTag : ''}
                            </div>
                            <div className="text-[11px] text-[#5B4435] font-mono tabular-nums">
                              {t.careerStats(row.gamesPlayed, row.wins, row.kicks)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-extrabold tabular-nums text-[#321E14]">
                            {row.wins} {t.recordsStatWins}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-[#5B4435]">
                            {rate}%
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
