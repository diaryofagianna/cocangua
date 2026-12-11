import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after, before } from 'node:test';
import {
  assertFails, assertSucceeds, initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getDoc, getDocs, setDoc, serverTimestamp, updateDoc,
} from 'firebase/firestore';

const projectId = 'demo-cocangua';
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
const [host, portValue] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const port = Number(portValue || 8080);
let environment;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { host, port, rules },
  });
});

after(async () => {
  await environment?.cleanup();
});

test('legacy leaderboard is publicly readable and all client writes are denied', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore();
    await setDoc(doc(firestore, 'leaderboard/player-a'), {
      uid: 'player-a', displayName: 'A', favoriteCharacter: 'classic',
      gamesPlayed: 5, wins: 3, kicks: 2, updatedAt: new Date(),
    });
  });

  const owner = environment.authenticatedContext('player-a', { email_verified: true }).firestore();
  const other = environment.authenticatedContext('player-b', { email_verified: true }).firestore();
  const anonymous = environment.unauthenticatedContext().firestore();

  await assertSucceeds(getDoc(doc(owner, 'leaderboard/player-a')));
  await assertSucceeds(getDocs(collection(other, 'leaderboard')));
  await assertFails(setDoc(doc(owner, 'leaderboard/player-a'), { uid: 'player-a', wins: 999 }));
  await assertFails(updateDoc(doc(owner, 'leaderboard/player-a'), { wins: 999 }));
  await assertFails(deleteDoc(doc(owner, 'leaderboard/player-a')));
  await assertFails(setDoc(doc(anonymous, 'leaderboard/attacker'), { uid: 'attacker' }));
});

test('ranked season entries can be read but never written by clients', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore();
    await setDoc(doc(firestore, 'rankedSeasons/season-test/entries/player-a'), {
      uid: 'player-a', displayName: 'A', rating: 1016, matchesPlayed: 1,
      wins: 1, losses: 0, seasonId: 'season-test', algorithmVersion: 'elo-multi-v1',
    });
  });
  const user = environment.authenticatedContext('player-a').firestore();
  await assertSucceeds(getDoc(doc(user, 'rankedSeasons/season-test/entries/player-a')));
  await assertFails(setDoc(doc(user, 'rankedSeasons/season-test/entries/player-a'), {
    uid: 'player-a', rating: 999999,
  }));
  await assertFails(updateDoc(doc(user, 'rankedSeasons/season-test/entries/player-a'), { rating: 999999 }));
});

test('ranked match and result documents are readable by participants only', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore();
    await setDoc(doc(firestore, 'rankedMatches/match-a'), {
      participantUids: ['player-a', 'player-b'], status: 'rated',
    });
    await setDoc(doc(firestore, 'matchResults/match-a'), {
      participantUids: ['player-a', 'player-b'], winnerUid: 'player-a',
    });
  });
  const participant = environment.authenticatedContext('player-a').firestore();
  const outsider = environment.authenticatedContext('player-c').firestore();

  await assertSucceeds(getDoc(doc(participant, 'rankedMatches/match-a')));
  await assertFails(getDoc(doc(outsider, 'rankedMatches/match-a')));
  await assertSucceeds(getDoc(doc(participant, 'matchResults/match-a')));
  await assertFails(getDoc(doc(outsider, 'matchResults/match-a')));
  await assertFails(updateDoc(doc(participant, 'rankedMatches/match-a'), { status: 'rated' }));
  await assertFails(setDoc(doc(participant, 'matchResults/forged'), { winnerUid: 'player-a' }));
});

test('ranked events and rating ledger cannot be read or written by clients', async () => {
  const user = environment.authenticatedContext('player-a').firestore();
  await assertFails(getDoc(doc(user, 'rankedMatches/match-a/events/00000001')));
  await assertFails(setDoc(doc(user, 'rankedMatches/match-a/events/00000002'), { kind: 'move' }));
  await assertFails(getDoc(doc(user, 'ratingLedger/match-a')));
  await assertFails(setDoc(doc(user, 'ratingLedger/forged'), { ratings: [] }));
});

test('client-created history must be marked client_reported and never ranked eligible', async () => {
  const user = environment.authenticatedContext('player-a', { email_verified: true }).firestore();
  const base = {
    ownerUid: 'player-a', mode: 'online', diceMode: 'two', roomCode: 'ABC123',
    winnerSeat: 3, winnerName: 'A', playerSeat: 3, playerWon: true,
    playerKicks: 0, turns: 12, participantNames: ['A', 'B'], playedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(user, 'matches/forged-ranked'), {
    ...base, integrity: 'client_reported', rankedEligible: true,
  }));
  await assertFails(setDoc(doc(user, 'matches/missing-integrity'), {
    ...base, rankedEligible: false,
  }));
  await assertSucceeds(setDoc(doc(user, 'matches/client-history'), {
    ...base, integrity: 'client_reported', rankedEligible: false,
  }));
});
