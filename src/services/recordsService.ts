import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type { CharacterId } from '../game/characters.ts';
import {
  writePlayerProfile,
  type LocalMatchRecord,
  type PlayerProfile,
} from '../game/playerProfile.ts';
import type { BotDifficulty } from '../game/rules.ts';

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  botDifficulty: BotDifficulty;
  favoriteCharacter: CharacterId;
  /** Device-local career counters are not accepted as server statistics. */
  gamesPlayed: number;
  wins: number;
  kicks: number;
  verifiedGamesPlayed: number;
  verifiedWins: number;
  verifiedKicks: number;
}

export interface LeaderboardEntryRecord {
  uid: string;
  displayName: string;
  favoriteCharacter: CharacterId;
  gamesPlayed: number;
  wins: number;
  kicks: number;
  updatedAtMs: number;
}

export interface CloudMatchRecord extends LocalMatchRecord {
  ownerUid: string;
}

function clampDisplayName(raw: string | null | undefined, fallback = 'Người chơi'): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned || fallback;
}

function clampPhotoUrl(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.slice(0, 500);
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function readVerifiedCounters(data: Record<string, unknown>) {
  return {
    verifiedGamesPlayed: Math.max(0, Number(data.verifiedGamesPlayed) || 0),
    verifiedWins: Math.max(0, Number(data.verifiedWins) || 0),
    verifiedKicks: Math.max(0, Number(data.verifiedKicks) || 0),
  };
}

export async function syncUserProfileOnLogin(
  user: User,
  localProfile: PlayerProfile,
  favoriteCharacter: CharacterId
): Promise<CloudUserProfile> {
  const userPath = `users/${user.uid}`;
  let existingSnap;
  try {
    existingSnap = await getDoc(doc(db, 'users', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const data = existingSnap.data() as Record<string, unknown>;
    const resolvedName = clampDisplayName(
      typeof data.displayName === 'string' ? data.displayName : localProfile.displayName || user.displayName,
      'Người chơi'
    );
    const resolvedDiff: BotDifficulty = data.botDifficulty === 'casual' ? 'casual' : 'smart';
    const resolvedChar = (data.favoriteCharacter as CharacterId | undefined) ?? favoriteCharacter;
    const photoUrl = clampPhotoUrl(user.photoURL ?? (typeof data.photoUrl === 'string' ? data.photoUrl : undefined));
    const synced: CloudUserProfile = {
      uid: user.uid,
      displayName: resolvedName,
      ...(photoUrl ? { photoUrl } : {}),
      botDifficulty: resolvedDiff,
      favoriteCharacter: resolvedChar,
      gamesPlayed: localProfile.gamesPlayed,
      wins: localProfile.wins,
      kicks: localProfile.kicks,
      ...readVerifiedCounters(data),
    };

    // Keep the local/offline career counters on this device. Cloud verified
    // counters are read-only to clients and are written only by the backend.
    writePlayerProfile({
      displayName: synced.displayName,
      botDifficulty: synced.botDifficulty,
      gamesPlayed: localProfile.gamesPlayed,
      wins: localProfile.wins,
      kicks: localProfile.kicks,
    });
    return synced;
  }

  const initialName = clampDisplayName(localProfile.displayName || user.displayName, 'Người chơi');
  const photoUrl = clampPhotoUrl(user.photoURL);
  const created: CloudUserProfile = {
    uid: user.uid,
    displayName: initialName,
    ...(photoUrl ? { photoUrl } : {}),
    botDifficulty: localProfile.botDifficulty,
    favoriteCharacter,
    gamesPlayed: localProfile.gamesPlayed,
    wins: localProfile.wins,
    kicks: localProfile.kicks,
    verifiedGamesPlayed: 0,
    verifiedWins: 0,
    verifiedKicks: 0,
  };

  try {
    await setDoc(doc(db, 'users', user.uid), {
      uid: user.uid,
      displayName: initialName,
      ...(photoUrl ? { photoUrl } : {}),
      botDifficulty: localProfile.botDifficulty,
      favoriteCharacter,
      gamesPlayed: 0,
      wins: 0,
      kicks: 0,
      verifiedGamesPlayed: 0,
      verifiedWins: 0,
      verifiedKicks: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  writePlayerProfile({
    displayName: created.displayName,
    botDifficulty: created.botDifficulty,
    gamesPlayed: localProfile.gamesPlayed,
    wins: localProfile.wins,
    kicks: localProfile.kicks,
  });
  return created;
}

export async function saveCloudProfilePreferences(
  user: User,
  profile: PlayerProfile,
  favoriteCharacter: CharacterId
): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const userPath = `users/${user.uid}`;
  const cleanName = clampDisplayName(profile.displayName || user.displayName, 'Người chơi');
  const photoUrl = clampPhotoUrl(user.photoURL);

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      await updateDoc(userRef, {
        displayName: cleanName,
        ...(photoUrl ? { photoUrl } : {}),
        botDifficulty: profile.botDifficulty,
        favoriteCharacter,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: cleanName,
        ...(photoUrl ? { photoUrl } : {}),
        botDifficulty: profile.botDifficulty,
        favoriteCharacter,
        gamesPlayed: 0,
        wins: 0,
        kicks: 0,
        verifiedGamesPlayed: 0,
        verifiedWins: 0,
        verifiedKicks: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function recordCloudMatchResult(
  user: User,
  entry: Omit<LocalMatchRecord, 'id' | 'playedAtMs'>
): Promise<void> {
  const matchRef = doc(collection(db, 'matches'));
  const matchPath = `matches/${matchRef.id}`;
  const cleanParticipants = entry.participantNames
    .map((name) => clampDisplayName(name, 'Người chơi'))
    .slice(0, 4);
  while (cleanParticipants.length < 2) {
    cleanParticipants.push('Người chơi');
  }
  const matchPayload = {
    ownerUid: user.uid,
    mode: entry.mode,
    diceMode: entry.diceMode,
    roomCode: String(entry.roomCode ?? '').slice(0, 12),
    winnerSeat: Math.max(0, Math.min(3, Math.floor(entry.winnerSeat))),
    winnerName: clampDisplayName(entry.winnerName, 'Người chơi'),
    playerSeat: Math.max(0, Math.min(3, Math.floor(entry.playerSeat))),
    playerWon: Boolean(entry.playerWon),
    playerKicks: Math.max(0, Math.min(200, Math.floor(entry.playerKicks))),
    turns: Math.max(1, Math.min(5000, Math.floor(entry.turns))),
    participantNames: cleanParticipants,
    integrity: 'client_reported',
    rankedEligible: false,
    playedAt: serverTimestamp(),
  };

  try {
    await setDoc(matchRef, matchPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, matchPath);
  }
}

export async function fetchMyCloudMatchHistory(uid: string): Promise<CloudMatchRecord[]> {
  try {
    const q = query(
      collection(db, 'matches'),
      where('ownerUid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawMode = data.mode;
        const mode: LocalMatchRecord['mode'] =
          rawMode === 'ai' || rawMode === 'local' || rawMode === 'online'
            ? rawMode
            : 'online';
        return {
          id: d.id,
          ownerUid: String(data.ownerUid ?? uid),
          mode,
          diceMode: (data.diceMode === 'one' ? 'one' : 'two') as LocalMatchRecord['diceMode'],
          roomCode: String(data.roomCode ?? ''),
          winnerSeat: Number(data.winnerSeat ?? 0) as LocalMatchRecord['winnerSeat'],
          winnerName: String(data.winnerName ?? ''),
          playerSeat: Number(data.playerSeat ?? 3) as LocalMatchRecord['playerSeat'],
          playerWon: Boolean(data.playerWon),
          playerKicks: Number(data.playerKicks ?? 0),
          turns: Number(data.turns ?? 1),
          participantNames: Array.isArray(data.participantNames)
            ? data.participantNames.map(String)
            : [],
          playedAtMs: timestampToMs(data.playedAt),
        };
      })
      .sort((a, b) => b.playedAtMs - a.playedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'matches');
  }
}

export async function fetchGlobalLeaderboard(): Promise<LeaderboardEntryRecord[]> {
  try {
    const q = query(
      collection(db, 'leaderboard'),
      orderBy('verifiedWins', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          displayName: String(data.displayName ?? 'Người chơi'),
          favoriteCharacter: (data.favoriteCharacter ?? 'classic') as CharacterId,
          gamesPlayed: Math.max(0, Number(data.verifiedGamesPlayed) || 0),
          wins: Math.max(0, Number(data.verifiedWins) || 0),
          kicks: Math.max(0, Number(data.verifiedKicks) || 0),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      })
      .sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.kicks !== a.kicks) return b.kicks - a.kicks;
        return b.gamesPlayed - a.gamesPlayed;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leaderboard');
  }
}
