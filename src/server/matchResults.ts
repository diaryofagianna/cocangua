import { FieldValue } from '@google-cloud/firestore';
import { CLOCKWISE_SEATS, type SeatIndex } from '../game/boardGeometry.ts';
import type { RoomSeatInfo } from '../game/protocol.ts';
import type { GameState } from '../game/rules.ts';
import { getFirebaseAdminServices } from './firebaseAdmin.ts';

interface MatchParticipant {
  uid: string;
  seat: SeatIndex;
  name: string;
  favoriteCharacter: string;
  kicks: number;
  won: boolean;
}

export interface AuthoritativeMatchResultInput {
  matchId: string;
  roomCode: string;
  seats: Record<SeatIndex, RoomSeatInfo>;
  seatUids: Record<SeatIndex, string | null>;
  gameState: GameState;
}

/**
 * Persists a server-computed online result exactly once. All browser-side
 * Firestore writes to match history and leaderboard documents are denied.
 */
export async function saveAuthoritativeMatchResult(
  input: AuthoritativeMatchResultInput
): Promise<void> {
  const { matchId, roomCode, seats, seatUids, gameState } = input;
  if (gameState.phase !== 'GAME_OVER' || gameState.winner === null) {
    throw new Error('A match result can only be saved after the server resolves a winner.');
  }

  const winnerSeat = gameState.winner;
  const winnerName = gameState.players[winnerSeat].name.slice(0, 24);
  const participantNames = CLOCKWISE_SEATS
    .filter((seat) => gameState.players[seat].control !== 'off')
    .map((seat) => gameState.players[seat].name.slice(0, 24))
    .slice(0, 4);
  const participants: MatchParticipant[] = [];
  const seenUids = new Set<string>();

  for (const seat of CLOCKWISE_SEATS) {
    const uid = seatUids[seat];
    if (!uid || seenUids.has(uid) || seats[seat].control !== 'human') continue;
    seenUids.add(uid);
    participants.push({
      uid,
      seat,
      name: gameState.players[seat].name.slice(0, 24),
      favoriteCharacter: String(seats[seat].character ?? 'classic'),
      kicks: Math.max(0, Math.min(200, Math.floor(gameState.stats.kicksBySeat[seat] ?? 0))),
      won: winnerSeat === seat,
    });
  }

  const firestore = getFirebaseAdminServices().firestore;
  const resultRef = firestore.collection('matchResults').doc(matchId);
  const userRefs = participants.map((participant) =>
    firestore.collection('users').doc(participant.uid)
  );
  const leaderboardRefs = participants.map((participant) =>
    firestore.collection('leaderboard').doc(participant.uid)
  );
  const historyRefs = participants.map((participant) => {
    const safeUid = participant.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 88);
    return firestore.collection('matches').doc(`${matchId}_${safeUid}`);
  });

  await firestore.runTransaction(async (transaction) => {
    const existingResult = await transaction.get(resultRef);
    if (existingResult.exists) return;

    // Firestore transactions require all reads to happen before the first write.
    const [userSnapshots, leaderboardSnapshots] = await Promise.all([
      Promise.all(userRefs.map((reference) => transaction.get(reference))),
      Promise.all(leaderboardRefs.map((reference) => transaction.get(reference))),
    ]);

    const participantUids = participants.map((participant) => participant.uid);
    transaction.create(resultRef, {
      matchId,
      mode: 'online',
      roomCode: roomCode.slice(0, 12),
      diceMode: gameState.diceMode,
      winnerSeat,
      winnerName,
      participantNames,
      participantUids,
      participants: participants.map((participant) => ({
        uid: participant.uid,
        seat: participant.seat,
        name: participant.name,
        playerWon: participant.won,
        playerKicks: participant.kicks,
      })),
      turns: Math.max(1, Math.min(5000, Math.floor(gameState.stats.turns))),
      integrity: 'server_verified',
      rankedEligible: false,
      playedAt: FieldValue.serverTimestamp(),
    });

    for (let index = 0; index < participants.length; index += 1) {
      const participant = participants[index];
      const userSnapshot = userSnapshots[index];
      const leaderboardSnapshot = leaderboardSnapshots[index];
      const userData = userSnapshot.data() ?? {};
      const leaderboardData = leaderboardSnapshot.data() ?? {};
      const displayName = String(userData.displayName || participant.name).slice(0, 24);
      const favoriteCharacter = String(
        userData.favoriteCharacter || leaderboardData.favoriteCharacter || participant.favoriteCharacter
      );
      const verifiedGamesPlayed = Math.max(0, Number(userData.verifiedGamesPlayed) || 0) + 1;
      const verifiedWins = Math.max(0, Number(userData.verifiedWins) || 0) + (participant.won ? 1 : 0);
      const verifiedKicks = Math.max(0, Number(userData.verifiedKicks) || 0) + participant.kicks;
      const now = FieldValue.serverTimestamp();

      transaction.set(userRefs[index], {
        uid: participant.uid,
        displayName,
        botDifficulty: userData.botDifficulty === 'casual' ? 'casual' : 'smart',
        favoriteCharacter,
        gamesPlayed: Number.isSafeInteger(userData.gamesPlayed) ? userData.gamesPlayed : 0,
        wins: Number.isSafeInteger(userData.wins) ? userData.wins : 0,
        kicks: Number.isSafeInteger(userData.kicks) ? userData.kicks : 0,
        verifiedGamesPlayed,
        verifiedWins,
        verifiedKicks,
        ...(!userSnapshot.exists ? { createdAt: now } : {}),
        updatedAt: now,
      }, { merge: true });

      transaction.set(leaderboardRefs[index], {
        uid: participant.uid,
        displayName,
        favoriteCharacter,
        verifiedGamesPlayed,
        verifiedWins,
        verifiedKicks,
        updatedAt: now,
      }, { merge: true });

      transaction.create(historyRefs[index], {
        ownerUid: participant.uid,
        matchId,
        mode: 'online',
        diceMode: gameState.diceMode,
        roomCode: roomCode.slice(0, 12),
        winnerSeat,
        winnerName,
        playerSeat: participant.seat,
        playerWon: participant.won,
        playerKicks: participant.kicks,
        turns: Math.max(1, Math.min(5000, Math.floor(gameState.stats.turns))),
        participantNames,
        participantUids,
        integrity: 'server_verified',
        rankedEligible: false,
        playedAt: FieldValue.serverTimestamp(),
      });
    }
  });
}
