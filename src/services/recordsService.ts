import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type { SeatIndex } from '../game/boardGeometry.ts';
import type { CharacterId } from '../game/characters.ts';
import {
  writePlayerProfile,
  type LocalMatchRecord,
  type MatchMode,
  type PlayerProfile,
} from '../game/playerProfile.ts';
import type { BotDifficulty, DiceMode } from '../game/rules.ts';

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  botDifficulty: BotDifficulty;
  favoriteCharacter: CharacterId;
  gamesPlayed: number;
  wins: number;
  kicks: number;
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

function sanitizeParticipantNames(names: string[]): string[] {
  const cleaned = names
    .map((n) => clampDisplayName(n, 'Người chơi'))
    .slice(0, 4);
  while (cleaned.length < 2) {
    cleaned.push('Máy');
  }
  return cleaned;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function syncUserProfileOnLogin(
  user: User,
  localProfile: PlayerProfile,
  favoriteCharacter: CharacterId
): Promise<CloudUserProfile> {
  const userPath = `users/${user.uid}`;
  const boardPath = `leaderboard/${user.uid}`;

  let existingSnap;
  try {
    existingSnap = await getDoc(doc(db, 'users', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const data = existingSnap.data() as Partial<CloudUserProfile>;
    const mergedGames = Math.max(data.gamesPlayed ?? 0, localProfile.gamesPlayed);
    const mergedWins = Math.min(
      mergedGames,
      Math.max(data.wins ?? 0, localProfile.wins)
    );
    const mergedKicks = Math.max(data.kicks ?? 0, localProfile.kicks);
    const resolvedName = clampDisplayName(
      data.displayName || localProfile.displayName || user.displayName,
      'Người chơi'
    );
    const resolvedDiff: BotDifficulty =
      data.botDifficulty === 'casual' ? 'casual' : 'smart';
    const resolvedChar: CharacterId =
      (data.favoriteCharacter as CharacterId | undefined) ?? favoriteCharacter;

    const syncedPhotoUrl = clampPhotoUrl(user.photoURL ?? data.photoUrl);
    const synced: CloudUserProfile = {
      uid: user.uid,
      displayName: resolvedName,
      ...(syncedPhotoUrl ? { photoUrl: syncedPhotoUrl } : {}),
      botDifficulty: resolvedDiff,
      favoriteCharacter: resolvedChar,
      gamesPlayed: mergedGames,
      wins: mergedWins,
      kicks: mergedKicks,
    };

    // If local had newer progress than cloud, update both user & leaderboard
    if (
      mergedGames > (data.gamesPlayed ?? 0) ||
      mergedWins > (data.wins ?? 0) ||
      mergedKicks > (data.kicks ?? 0)
    ) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', user.uid), {
        displayName: synced.displayName,
        ...(syncedPhotoUrl ? { photoUrl: syncedPhotoUrl } : {}),
        botDifficulty: synced.botDifficulty,
        favoriteCharacter: synced.favoriteCharacter,
        gamesPlayed: synced.gamesPlayed,
        wins: synced.wins,
        kicks: synced.kicks,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'leaderboard', user.uid),
        {
          uid: user.uid,
          displayName: synced.displayName,
          favoriteCharacter: synced.favoriteCharacter,
          gamesPlayed: synced.gamesPlayed,
          wins: synced.wins,
          kicks: synced.kicks,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
    }

    writePlayerProfile({
      displayName: synced.displayName,
      botDifficulty: synced.botDifficulty,
      gamesPlayed: synced.gamesPlayed,
      wins: synced.wins,
      kicks: synced.kicks,
    });

    return synced;
  }

  // First-time cloud profile creation
  const initialName = clampDisplayName(
    localProfile.displayName || user.displayName,
    'Người chơi'
  );
  const gamesPlayed = Math.max(0, Math.min(1000000, Math.floor(localProfile.gamesPlayed)));
  const wins = Math.max(0, Math.min(gamesPlayed, Math.floor(localProfile.wins)));
  const kicks = Math.max(0, Math.min(10000000, Math.floor(localProfile.kicks)));
  const photoUrl = clampPhotoUrl(user.photoURL);

  const created: CloudUserProfile = {
    uid: user.uid,
    displayName: initialName,
    ...(photoUrl ? { photoUrl } : {}),
    botDifficulty: localProfile.botDifficulty,
    favoriteCharacter,
    gamesPlayed,
    wins,
    kicks,
  };

  try {
    await setDoc(doc(db, 'users', user.uid), {
      ...created,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  try {
    await setDoc(doc(db, 'leaderboard', user.uid), {
      uid: user.uid,
      displayName: created.displayName,
      favoriteCharacter: created.favoriteCharacter,
      gamesPlayed: created.gamesPlayed,
      wins: created.wins,
      kicks: created.kicks,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, boardPath);
  }

  writePlayerProfile({
    displayName: created.displayName,
    botDifficulty: created.botDifficulty,
    gamesPlayed: created.gamesPlayed,
    wins: created.wins,
    kicks: created.kicks,
  });

  return created;
}

export async function saveCloudProfilePreferences(
  user: User,
  profile: PlayerProfile,
  favoriteCharacter: CharacterId
): Promise<void> {
  const cleanName = clampDisplayName(profile.displayName || user.displayName, 'Người chơi');
  const photoUrl = clampPhotoUrl(user.photoURL);
  const gamesPlayed = Math.max(0, Math.min(1000000, Math.floor(profile.gamesPlayed)));
  const wins = Math.max(0, Math.min(gamesPlayed, Math.floor(profile.wins)));
  const kicks = Math.max(0, Math.min(10000000, Math.floor(profile.kicks)));

  const userRef = doc(db, 'users', user.uid);
  const userPath = `users/${user.uid}`;
  try {
    const existingSnap = await getDoc(userRef);
    const batch = writeBatch(db);
    if (existingSnap.exists()) {
      batch.update(userRef, {
        displayName: cleanName,
        botDifficulty: profile.botDifficulty,
        favoriteCharacter,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userRef, {
        uid: user.uid,
        displayName: cleanName,
        ...(photoUrl ? { photoUrl } : {}),
        botDifficulty: profile.botDifficulty,
        favoriteCharacter,
        gamesPlayed,
        wins,
        kicks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(
      doc(db, 'leaderboard', user.uid),
      {
        uid: user.uid,
        displayName: cleanName,
        favoriteCharacter,
        gamesPlayed,
        wins,
        kicks,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function recordCompletedCloudMatch(params: {
  user: User;
  mode: MatchMode;
  diceMode: DiceMode;
  roomCode: string;
  winnerSeat: SeatIndex;
  winnerName: string;
  playerSeat: SeatIndex;
  playerWon: boolean;
  playerKicks: number;
  turns: number;
  participantNames: string[];
  nextProfile: PlayerProfile;
  favoriteCharacter: CharacterId;
}): Promise<CloudMatchRecord> {
  const {
    user,
    mode,
    diceMode,
    roomCode,
    winnerSeat,
    winnerName,
    playerSeat,
    playerWon,
    playerKicks,
    turns,
    participantNames,
    nextProfile,
    favoriteCharacter,
  } = params;

  const matchRef = doc(collection(db, 'matches'));
  const cleanWinnerName = clampDisplayName(winnerName, 'Người thắng');
  const cleanRoomCode = roomCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
  const cleanParticipants = sanitizeParticipantNames(participantNames);
  const safeTurns = Math.max(1, Math.min(5000, Math.floor(turns)));
  const safeKicks = Math.max(0, Math.min(200, Math.floor(playerKicks)));
  const cleanName = clampDisplayName(nextProfile.displayName || user.displayName, 'Người chơi');
  const gamesPlayed = Math.max(1, Math.min(1000000, Math.floor(nextProfile.gamesPlayed)));
  const wins = Math.max(0, Math.min(gamesPlayed, Math.floor(nextProfile.wins)));
  const totalKicks = Math.max(0, Math.min(10000000, Math.floor(nextProfile.kicks)));

  const matchPayload = {
    ownerUid: user.uid,
    mode,
    diceMode,
    roomCode: cleanRoomCode,
    winnerSeat,
    winnerName: cleanWinnerName,
    playerSeat,
    playerWon,
    playerKicks: safeKicks,
    turns: safeTurns,
    participantNames: cleanParticipants,
    playedAt: serverTimestamp(),
  };

  const photoUrl = clampPhotoUrl(user.photoURL);
  const userRef = doc(db, 'users', user.uid);

  try {
    const existingSnap = await getDoc(userRef);
    const batch = writeBatch(db);
    batch.set(matchRef, matchPayload);
    if (existingSnap.exists()) {
      batch.update(userRef, {
        displayName: cleanName,
        botDifficulty: nextProfile.botDifficulty,
        favoriteCharacter,
        gamesPlayed,
        wins,
        kicks: totalKicks,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userRef, {
        uid: user.uid,
        displayName: cleanName,
        ...(photoUrl ? { photoUrl } : {}),
        botDifficulty: nextProfile.botDifficulty,
        favoriteCharacter,
        gamesPlayed,
        wins,
        kicks: totalKicks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(
      doc(db, 'leaderboard', user.uid),
      {
        uid: user.uid,
        displayName: cleanName,
        favoriteCharacter,
        gamesPlayed,
        wins,
        kicks: totalKicks,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matches/${matchRef.id}`);
  }

  return {
    id: matchRef.id,
    ownerUid: user.uid,
    mode,
    diceMode,
    roomCode: cleanRoomCode,
    winnerSeat,
    winnerName: cleanWinnerName,
    playerSeat,
    playerWon,
    playerKicks: safeKicks,
    turns: safeTurns,
    participantNames: cleanParticipants,
    playedAtMs: Date.now(),
  };
}

export async function fetchMyCloudMatchHistory(uid: string): Promise<CloudMatchRecord[]> {
  const path = 'matches';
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
        return {
          id: d.id,
          ownerUid: String(data.ownerUid ?? uid),
          mode: (data.mode === 'online' || data.mode === 'local' ? data.mode : 'ai') as MatchMode,
          diceMode: (data.diceMode === 'one' ? 'one' : 'two') as DiceMode,
          roomCode: String(data.roomCode ?? ''),
          winnerSeat: Number(data.winnerSeat ?? 0) as SeatIndex,
          winnerName: String(data.winnerName ?? ''),
          playerSeat: Number(data.playerSeat ?? 3) as SeatIndex,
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
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudMatchRecord(matchId: string): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await deleteDoc(doc(db, 'matches', matchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchGlobalLeaderboard(): Promise<LeaderboardEntryRecord[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('wins', '>=', 0),
      orderBy('wins', 'desc'),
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
          gamesPlayed: Number(data.gamesPlayed ?? 0),
          wins: Number(data.wins ?? 0),
          kicks: Number(data.kicks ?? 0),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      })
      .sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.kicks !== a.kicks) return b.kicks - a.kicks;
        return b.gamesPlayed - a.gamesPlayed;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
