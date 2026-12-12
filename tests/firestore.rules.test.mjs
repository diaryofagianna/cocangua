import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after, before } from 'node:test';
import { Firestore } from '@google-cloud/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  terminate,
  updateDoc,
} from 'firebase/firestore';

async function assertSucceeds(promise) {
  return await promise;
}

async function assertFails(promise) {
  let error;
  try {
    await promise;
  } catch (caught) {
    error = caught;
  }
  assert.ok(
    error && String(error.code ?? '').toLowerCase() === 'permission-denied',
    `Expected permission-denied, got ${error ? String(error.code ?? error) : 'success'}`,
  );
}

const emulatorHostEnv = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = 'demo-cocangua';
const [host, rawPort] = (emulatorHostEnv ?? '127.0.0.1:8080').split(':');
const port = Number(rawPort || 8080);
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
const apps = [];
const dbs = [];
let adminDb = null;
let appSequence = 0;

function requireEmulator(t) {
  if (!emulatorHostEnv) {
    t.skip('Run through npm run test:emulator.');
    return false;
  }
  return true;
}

function getAdminDb() {
  if (!adminDb) {
    adminDb = new Firestore({ projectId });
  }
  return adminDb;
}

// Emulator CI uses the single default database because Firestore Emulator does not yet support multiple databases.
function makeClient(identity, options = {}) {
  const app = initializeApp(
    { projectId },
    `rules-test-${identity ?? 'anonymous'}-${appSequence++}`,
  );
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, port, {
    ...(identity
      ? {
          mockUserToken: {
            sub: identity,
            user_id: identity,
            email_verified: options.emailVerified ?? true,
          },
        }
      : {}),
  });
  dbs.push(db);
  return db;
}

before(async () => {
  // The named production database has its own deploy config; the Emulator runs this same Rules file on (default).
  assert.ok(rules.includes('match /leaderboard/{userId}'));
  assert.ok(rules.includes('match /rankedSeasons/{seasonId}/entries/{userId}'));
  assert.ok(rules.includes('match /rankedMatches/{matchId}'));
});

after(async () => {
  await Promise.all(dbs.map((db) => terminate(db).catch(() => undefined)));
  await Promise.all(apps.map((app) => deleteApp(app).catch(() => undefined)));
  if (adminDb) {
    await adminDb.terminate().catch(() => undefined);
  }
});

test('legacy leaderboard is publicly readable and all client writes are denied', async (t) => {
  if (!requireEmulator(t)) return;

  await getAdminDb().doc('leaderboard/player-a').set({
    uid: 'player-a',
    displayName: 'A',
    favoriteCharacter: 'classic',
    gamesPlayed: 5,
    wins: 3,
    kicks: 2,
    verifiedGamesPlayed: 5,
    verifiedWins: 3,
    verifiedKicks: 2,
    updatedAt: new Date(),
  });

  const owner = makeClient('player-a');
  const other = makeClient('player-b');
  const anonymous = makeClient();

  await assertSucceeds(getDoc(doc(owner, 'leaderboard/player-a')));
  await assertSucceeds(getDocs(query(collection(other, 'leaderboard'), limit(25))));
  await assertFails(getDocs(query(collection(other, 'leaderboard'), limit(26))));
  await assertFails(setDoc(doc(owner, 'leaderboard/player-a'), { uid: 'player-a', wins: 999 }));
  await assertFails(updateDoc(doc(owner, 'leaderboard/player-a'), { wins: 999 }));
  await assertFails(deleteDoc(doc(owner, 'leaderboard/player-a')));
  await assertFails(setDoc(doc(anonymous, 'leaderboard/attacker'), { uid: 'attacker' }));
});

test('cloud profile requires verified email, accepts legacy initial counters, and keeps career/verified counters immutable afterwards', async (t) => {
  if (!requireEmulator(t)) return;

  const unverified = makeClient('player-unverified', { emailVerified: false });
  await assertFails(setDoc(doc(unverified, 'users/player-unverified'), {
    uid: 'player-unverified',
    displayName: 'Unverified',
    botDifficulty: 'smart',
    favoriteCharacter: 'classic',
    gamesPlayed: 0,
    wins: 0,
    kicks: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));

  const user = makeClient('player-a');
  const profileRef = doc(user, 'users/player-a');

  await assertSucceeds(setDoc(profileRef, {
    uid: 'player-a',
    displayName: 'Player A',
    botDifficulty: 'smart',
    favoriteCharacter: 'classic',
    gamesPlayed: 5,
    wins: 3,
    kicks: 7,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));

  await assertFails(updateDoc(profileRef, {
    gamesPlayed: 1,
    updatedAt: serverTimestamp(),
  }));

  await assertFails(updateDoc(profileRef, {
    wins: 1,
    updatedAt: serverTimestamp(),
  }));

  await assertFails(updateDoc(profileRef, {
    verifiedWins: 1,
    updatedAt: serverTimestamp(),
  }));

  await assertSucceeds(updateDoc(profileRef, {
    displayName: 'Player A Updated',
    updatedAt: serverTimestamp(),
  }));
});

test('ranked season entries can be read but never written by clients', async (t) => {
  if (!requireEmulator(t)) return;

  await getAdminDb().doc('rankedSeasons/season-test/entries/player-a').set({
    uid: 'player-a',
    displayName: 'A',
    rating: 1016,
    matchesPlayed: 1,
    wins: 1,
    losses: 0,
    seasonId: 'season-test',
    algorithmVersion: 'elo-multi-v1',
  });

  const user = makeClient('player-a');
  await assertSucceeds(getDoc(doc(user, 'rankedSeasons/season-test/entries/player-a')));
  await assertSucceeds(getDocs(query(collection(user, 'rankedSeasons/season-test/entries'), limit(25))));
  await assertFails(getDocs(query(collection(user, 'rankedSeasons/season-test/entries'), limit(26))));
  await assertFails(setDoc(doc(user, 'rankedSeasons/season-test/entries/player-a'), {
    uid: 'player-a',
    rating: 999999,
  }));
  await assertFails(updateDoc(doc(user, 'rankedSeasons/season-test/entries/player-a'), { rating: 999999 }));
});

test('existing plural seasonal leaderboard path remains read-only', async (t) => {
  if (!requireEmulator(t)) return;

  await getAdminDb().doc('leaderboards/season-test/entries/player-a').set({
    uid: 'player-a',
    rating: 1200,
    wins: 2,
    matchesPlayed: 3,
  });

  const user = makeClient('player-a');
  await assertSucceeds(getDoc(doc(user, 'leaderboards/season-test/entries/player-a')));
  await assertSucceeds(getDocs(query(collection(user, 'leaderboards/season-test/entries'), limit(25))));
  await assertFails(getDocs(query(collection(user, 'leaderboards/season-test/entries'), limit(26))));
  await assertFails(updateDoc(doc(user, 'leaderboards/season-test/entries/player-a'), {
    rating: 999999,
  }));
});

test('ranked match and result documents are readable by participants only', async (t) => {
  if (!requireEmulator(t)) return;

  await getAdminDb().doc('rankedMatches/match-a').set({
    participantUids: ['player-a', 'player-b'],
    status: 'rated',
  });
  await getAdminDb().doc('matchResults/match-a').set({
    participantUids: ['player-a', 'player-b'],
    winnerUid: 'player-a',
  });

  const participant = makeClient('player-a');
  const outsider = makeClient('player-c');

  await assertSucceeds(getDoc(doc(participant, 'rankedMatches/match-a')));
  await assertFails(getDocs(collection(participant, 'rankedMatches')));
  await assertFails(getDoc(doc(outsider, 'rankedMatches/match-a')));
  await assertSucceeds(getDoc(doc(participant, 'matchResults/match-a')));
  await assertFails(getDocs(collection(participant, 'matchResults')));
  await assertFails(getDoc(doc(outsider, 'matchResults/match-a')));
  await assertFails(updateDoc(doc(participant, 'rankedMatches/match-a'), { status: 'rated' }));
  await assertFails(setDoc(doc(participant, 'matchResults/forged'), { winnerUid: 'player-a' }));
});

test('ranked events, command receipts, rating ledger, and onlineRooms cannot be read or written by clients', async (t) => {
  if (!requireEmulator(t)) return;

  const user = makeClient('player-a');
  await assertFails(getDoc(doc(user, 'rankedMatches/match-a/events/00000001')));
  await assertFails(setDoc(doc(user, 'rankedMatches/match-a/events/00000002'), { kind: 'move' }));
  await assertFails(getDoc(doc(user, 'rankedMatches/match-a/commands/cmd-1')));
  await assertFails(setDoc(doc(user, 'rankedMatches/match-a/commands/cmd-1'), { kind: 'move' }));
  await assertFails(getDoc(doc(user, 'ratingLedger/match-a')));
  await assertFails(setDoc(doc(user, 'ratingLedger/forged'), { ratings: [] }));
  await assertFails(getDoc(doc(user, 'ratingEvents/match-a')));
  await assertFails(setDoc(doc(user, 'ratingEvents/forged'), { ratings: [] }));
  await assertFails(getDoc(doc(user, 'onlineRooms/ROOM1234')));
  await assertFails(setDoc(doc(user, 'onlineRooms/ROOM1234'), { status: 'LOBBY' }));
});

test('client-created history must be marked client_reported and never ranked eligible', async (t) => {
  if (!requireEmulator(t)) return;

  const user = makeClient('player-a');
  const base = {
    ownerUid: 'player-a',
    mode: 'online',
    diceMode: 'two',
    roomCode: 'ABC123',
    winnerSeat: 3,
    winnerName: 'A',
    playerSeat: 3,
    playerWon: true,
    playerKicks: 0,
    turns: 12,
    participantNames: ['A', 'B'],
    playedAt: serverTimestamp(),
  };

  await assertFails(setDoc(doc(user, 'matches/forged-ranked'), {
    ...base,
    integrity: 'client_reported',
    rankedEligible: true,
  }));
  await assertFails(setDoc(doc(user, 'matches/missing-integrity'), {
    ...base,
    rankedEligible: false,
  }));
  await assertSucceeds(setDoc(doc(user, 'matches/client-history'), {
    ...base,
    integrity: 'client_reported',
    rankedEligible: false,
  }));
  await assertFails(updateDoc(doc(user, 'matches/client-history'), { playerWon: false }));
  await assertFails(deleteDoc(doc(user, 'matches/client-history')));

  // Backward compatibility: older published clients do not send markers.
  // The /matches collection is never used as ranked evidence.
  await assertSucceeds(setDoc(doc(user, 'matches/legacy-client-history'), base));
});
