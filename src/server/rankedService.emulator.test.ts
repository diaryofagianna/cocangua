import assert from 'node:assert/strict';
import test from 'node:test';
import { Firestore } from '@google-cloud/firestore';
import { createInitialGameState, applyMove, getLegalMoves } from '../game/rules.ts';
import { createRankedBackend } from './rankedService.ts';
import type { Auth } from 'firebase-admin/auth';
import type { AppCheck } from 'firebase-admin/app-check';

const projectId = 'demo-cocangua';
const databaseId = 'ai-studio-cocangua-88f95c5a-4cc5-4ffc-bdaf-0d961bc3235a';

test('Admin service persists, replays and rates a verified match exactly once in the app database', async (t) => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    t.skip('Run through npm run test:emulator.');
    return;
  }

  const firestore = new Firestore({ projectId, databaseId });
  try {
    const auth = {
      verifyIdToken: async () => ({ uid: 'player-a', email_verified: true }),
    } as unknown as Auth;
    const appCheck = {
      verifyToken: async () => ({ appId: 'test-app' }),
    } as unknown as AppCheck;
    const backend = createRankedBackend({ auth, appCheck, firestore });

    const state = createInitialGameState({
      players: {
        3: { control: 'human', name: 'A' },
        0: { control: 'human', name: 'B' },
        1: { control: 'off' },
        2: { control: 'off' },
      },
      startingSeat: 3,
    });

    // Deterministic endgame fixture: the final legal move wins through the actual rules engine.
    state.phase = 'MOVE';
    state.remainingDice = [6];
    state.lastDice = [6];
    state.horses[3][0] = { id: 0, seat: 3, zone: 'FINISH', progress: 3 };
    state.horses[3][1] = { id: 1, seat: 3, zone: 'FINISH', progress: 4 };
    state.horses[3][2] = { id: 2, seat: 3, zone: 'FINISH', progress: 5 };
    state.horses[3][3] = { id: 3, seat: 3, zone: 'TRACK', progress: 51 };
    const winningMove = getLegalMoves(state).find(
      (move) => move.horseId === 3 && move.kind === 'ENTER_FINISH',
    );
    assert.ok(winningMove);
    const finalState = applyMove(state, winningMove);
    assert.equal(finalState.phase, 'GAME_OVER');
    assert.equal(finalState.winner, 3);

    const matchId = `ranked-test-${Date.now()}`;
    await backend.createMatch({
      matchId,
      seasonId: 'season-emulator',
      participants: [
        { uid: 'player-a', seat: 3, displayName: 'A' },
        { uid: 'player-b', seat: 0, displayName: 'B' },
      ],
      diceMode: 'two',
      initialState: state,
      serverVersion: 'emulator',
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

    const duplicate = await backend.appendEvent({
      matchId,
      commandId: 'command-final-move-001',
      actorUid: 'player-a',
      actorSeat: 3,
      expectedSeq: 0,
      event: { kind: 'move', move: winningMove },
      resultingState: finalState,
    });
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.seq, 1);

    await assert.rejects(() => backend.appendEvent({
      matchId,
      commandId: 'command-final-move-001',
      actorUid: 'player-a',
      actorSeat: 3,
      expectedSeq: 0,
      event: { kind: 'resolve_no_moves' },
      resultingState: finalState,
    }), /reused with a different action/i);

    // Simulate duplicate finalize requests racing after a reconnect/retry.
    const [first, second] = await Promise.all([
      backend.verifyAndRateMatch(matchId),
      backend.verifyAndRateMatch(matchId),
    ]);
    assert.deepEqual(
      [first.status, second.status].sort(),
      ['already_rated', 'rated'],
    );
    assert.equal(first.winnerUid, 'player-a');
    assert.equal(second.winnerUid, 'player-a');
    assert.equal(first.ratings.reduce((sum, item) => sum + item.ratingDelta, 0), 0);
    assert.equal(second.ratings.reduce((sum, item) => sum + item.ratingDelta, 0), 0);

    const ledger = await firestore.collection('ratingLedger').doc(matchId).get();
    assert.equal(ledger.exists, true);
    const winner = await firestore.collection('rankedSeasons').doc('season-emulator')
      .collection('entries').doc('player-a').get();
    const loser = await firestore.collection('rankedSeasons').doc('season-emulator')
      .collection('entries').doc('player-b').get();
    assert.equal(winner.data()?.matchesPlayed, 1);
    assert.equal(winner.data()?.wins, 1);
    assert.equal(loser.data()?.matchesPlayed, 1);
    assert.equal(loser.data()?.losses, 1);
    assert.equal((await firestore.collection('rankedMatches').doc(matchId).get()).data()?.status, 'rated');
  } finally {
    await firestore.terminate();
  }
});
