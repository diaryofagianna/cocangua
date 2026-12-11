import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove,
  applyRoll,
  chooseBotMove,
  createInitialGameState,
  getLegalMoves,
  isHorseFinished,
  resolveNoMoves,
} from './rules.ts';
import { OUTER_TRACK_COORDS, getGlobalTrackIndex } from './boardGeometry.ts';

test('board geometry has 52 distinct outer track cells and symmetric gates', () => {
  assert.equal(OUTER_TRACK_COORDS.length, 52);
  const seen = new Set(OUTER_TRACK_COORDS.map((c) => `${c.row},${c.col}`));
  assert.equal(seen.size, 52);
  assert.equal(getGlobalTrackIndex(0, 51), 51);
  assert.equal(getGlobalTrackIndex(1, 51), 12);
  assert.equal(getGlobalTrackIndex(2, 51), 25);
  assert.equal(getGlobalTrackIndex(3, 51), 38);
});

test('two-dice deploy allows deploying on 1, 6, or doubles', () => {
  const s1 = createInitialGameState({ diceMode: 'two', startingSeat: 3 });
  const rolled16 = applyRoll(s1, [2, 6]);
  const moves16 = getLegalMoves(rolled16);
  assert.equal(moves16.filter((m) => m.kind === 'DEPLOY').length, 4);

  const rolledDouble = applyRoll(s1, [4, 4]);
  assert.equal(rolledDouble.grantedBonusRoll, true);
  assert.equal(
    getLegalMoves(rolledDouble).some((m) => m.kind === 'DEPLOY'),
    true
  );

  const rolledNoDeploy = applyRoll(s1, [3, 5]);
  assert.equal(rolledNoDeploy.phase, 'NO_MOVES');
  const afterSkip = resolveNoMoves(rolledNoDeploy);
  assert.equal(afterSkip.phase, 'ROLL');
  assert.equal(afterSkip.currentSeat, 0); // Clockwise next after 3 is 0
});

test('no jumping rule blocks moving past another horse on the track', () => {
  const state = createInitialGameState({ diceMode: 'one', startingSeat: 3 });
  state.horses[3][0].zone = 'TRACK';
  state.horses[3][0].progress = 2;
  // Opponent horse sits 2 steps ahead at seat 3 progress 4 (global 43 = seat 0 progress 43)
  state.horses[0][0].zone = 'TRACK';
  state.horses[0][0].progress = 43;
  assert.equal(
    getGlobalTrackIndex(3, 4),
    getGlobalTrackIndex(0, 43)
  );

  // Rolling 4 would jump over progress 4 -> blocked!
  const rolled4 = applyRoll(state, [4]);
  const movePast = getLegalMoves(rolled4).find((m) => m.horseId === 0);
  assert.equal(movePast, undefined);

  // Rolling 2 lands directly on progress 4 -> legal KICK!
  const rolled2 = applyRoll(state, [2]);
  const kickMove = getLegalMoves(rolled2).find((m) => m.horseId === 0);
  assert.ok(kickMove);
  assert.deepEqual(kickMove.kicks, { seat: 0, horseId: 0 });

  const afterKick = applyMove(rolled2, kickMove);
  assert.equal(afterKick.horses[0][0].zone, 'STABLE');
  assert.equal(afterKick.horses[0][0].progress, -1);
  assert.equal(afterKick.stats.kicksBySeat[3], 1);
});

test('finish lane climbing and win detection at slots 3, 4, 5, 6', () => {
  const state = createInitialGameState({ diceMode: 'two', startingSeat: 3 });
  // Put 3 horses already in slots 6, 5, 4 and the 4th horse at gate (progress 51)
  state.horses[3][0] = { id: 0, seat: 3, zone: 'FINISH', progress: 6 };
  state.horses[3][1] = { id: 1, seat: 3, zone: 'FINISH', progress: 5 };
  state.horses[3][2] = { id: 2, seat: 3, zone: 'FINISH', progress: 4 };
  state.horses[3][3] = { id: 3, seat: 3, zone: 'TRACK', progress: 51 };

  assert.equal(isHorseFinished(state, 3), false);

  // Roll [2, 3]: can enter slot 2 (blocked from 4,5,6), then climb to 3 with 3!
  const rolled = applyRoll(state, [2, 3]);
  const enterSlot2 = getLegalMoves(rolled).find(
    (m) => m.horseId === 3 && m.kind === 'ENTER_FINISH' && m.toProgress === 2
  );
  assert.ok(enterSlot2);

  // Also check cannot enter slot 5 because slot 4 & 5 are occupied
  const enterSlot5 = getLegalMoves(rolled).find(
    (m) => m.horseId === 3 && m.kind === 'ENTER_FINISH' && m.toProgress === 5
  );
  assert.equal(enterSlot5, undefined);

  const afterEnter = applyMove(rolled, enterSlot2);
  assert.equal(afterEnter.phase, 'MOVE');
  assert.deepEqual(afterEnter.remainingDice, [3]);

  const climbTo3 = getLegalMoves(afterEnter).find(
    (m) => m.horseId === 3 && m.kind === 'CLIMB_FINISH' && m.toProgress === 3
  );
  assert.ok(climbTo3);

  const afterWin = applyMove(afterEnter, climbTo3);
  assert.equal(afterWin.phase, 'GAME_OVER');
  assert.equal(afterWin.winner, 3);
});

test('bot always chooses a valid move when legal moves exist', () => {
  const state = createInitialGameState({ diceMode: 'two', startingSeat: 0 });
  const rolled = applyRoll(state, [1, 5]);
  const choice = chooseBotMove(rolled);
  assert.ok(choice);
  const next = applyMove(rolled, choice);
  assert.equal(next.horses[0].some((h) => h.zone === 'TRACK'), true);
});
