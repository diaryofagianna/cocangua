import assert from 'node:assert/strict';
import test from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { AppCheck } from 'firebase-admin/app-check';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import {
  createInitialGameState,
  applyMove,
  getLegalMoves,
} from '../game/rules.ts';
import { createRankedBackend } from './rankedService.ts';

test('Admin backend durably records, replays, rates once, and returns idempotent finalization', async (t) => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    t.skip('Run with FIRESTORE_EMULATOR_HOST through npm run test:emulator.');
    return;
  }

  const app = initializeApp({ projectId: 'demo-cocangua' }, `ranked-test-${Date.now()}`);
  const firestore = getFirestore(app);
  const auth = {
    verifyIdToken: async () => ({ uid: 'player-a', email_verified: true }),
  } as unknown as Auth;
  const appCheck = {
    verifyToken: async () => ({ appId: 'test-app' }),
  } as unknown as AppCheck;
  const backend = createRankedBackend({ auth, appCheck, firestore: firestore as Firestore });

  const state = createInitialGameState({
    players: {
      3: { control: 'human', name: 'A' },
      0: { control: 'human', name: 'B' },
      1: { control: 'off' },
      2: { control: 'off' },
    },
    startingSeat: 3,
  });
  // Synthetic but deterministic end-position fixture: the tested final move is
  // validated by the actual rules engine, and replay must derive GAME_OVER itself.
  state.phase = 'MOVE';
  state.remainingDice = [6];
  state.lastDice = [6];
  state.horses[3][0] = { id: 0, seat: 3, zone: 'FINISH', progress: 3 };
  state.horses[3][1] = { id: 1, seat: 3, zone: 'FINISH', progress: 4 };
  state.horses[3][2] = { id: 2, seat: 3, zone: 'FINISH', progress: 5 };
  state.horses[3][3] = { id: 3, seat: 3, zone: 'FINISH', progress: 5 };

  const winningMove = getLegalMoves(state).find((move) => move.horseId === 3 && move.kind === 'CLIMB_FINISH');
  assert.ok(winningMove);
  const finalState = applyMove(state, winningMove);
  assert.equal(finalState.phase, 'GAME_OVER');
  assert.equal(finalState.winner, 3);

  const matchId = `ranked-emulator-${Date.now()}`;
  await backend.createMatch({
    matchId,
    seasonId: 'season-emulator',
    participants: [
      { uid: 'player-a', seat: 3, displayName: 'A' },
      { uid: 'player-b', seat: 0, displayName: 'B' },
    ],
    diceMode: 'two',
    initialState: state,
    serverVersion: 'emulator-test',
  });

  const appended = await backend.appendEvent({
    matchId,
    commandId: 'command-final-move-001',
    actorUid: 'player-a',
    actorSeat: 3,
    expectedSeq: 0,
    event: { kind: 'move', move: winningMove },
    resultingState: finalState,
  });
  assert.equal(appended.seq, 1);
  assert.equal(appended.duplicate, false);
  assert.equal(appended.status, 'verification_pending');

  const duplicateAppend = await backend.appendEvent({
    matchId,
    commandId: 'command-final-move-001',
    actorUid: 'player-a',
    actorSeat: 3,
    expectedSeq: 0,
    event: { kind: 'move', move: winningMove },
    resultingState: finalState,
  });
  assert.equal(duplicateAppend.duplicate, true);
  assert.equal(duplicateAppend.seq, 1);

  const firstFinalize = await backend.verifyAndRateMatch(matchId);
  assert.equal(firstFinalize.status, 'rated');
  assert.equal(firstFinalize.winnerUid, 'player-a');
  assert.equal(firstFinalize.ratings.reduce((sum, rating) => sum + rating.ratingDelta, 0), 0);

  const secondFinalize = await backend.verifyAndRateMatch(matchId);
  assert.equal(secondFinalize.status, 'already_rated');
  assert.equal(secondFinalize.winnerUid, 'player-a');

  const ledger = await firestore.collection('ratingLedger').doc(matchId).get();
  assert.equal(ledger.exists, true);
  const winnerEntry = await firestore.collection('rankedSeasons').doc('season-emulator')
    .collection('entries').doc('player-a').get();
  const loserEntry = await firestore.collection('rankedSeasons').doc('season-emulator')
    .collection('entries').doc('player-b').get();
  assert.equal(winnerEntry.data()?.matchesPlayed, 1);
  assert.equal(winnerEntry.data()?.wins, 1);
  assert.equal(loserEntry.data()?.matchesPlayed, 1);
  assert.equal(loserEntry.data()?.losses, 1);
  assert.equal((await firestore.collection('rankedMatches').doc(matchId).get()).data()?.status, 'rated');

  await deleteApp(app);
});
