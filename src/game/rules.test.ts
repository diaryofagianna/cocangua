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
import { SoundEffects } from '../utils/sound.ts';
import {
  I18N,
  LANG_OPTIONS,
  createLocalizedPlayers,
  formatGameLog,
  readStoredLang,
  writeStoredLang,
} from '../i18n.ts';
import {
  CHARACTER_IDS,
  DEFAULT_SEAT_CHARACTERS,
  ZODIAC_IDS,
  isCharacterId,
  readStoredCharacters,
  writeStoredCharacters,
} from './characters.ts';
import {
  DEFAULT_PLAYER_PROFILE,
  readPlayerProfile,
  recordMatchOutcome,
  writePlayerProfile,
} from './playerProfile.ts';

test('1. board geometry has 52 distinct outer track cells and symmetric gates', () => {
  assert.equal(OUTER_TRACK_COORDS.length, 52);
  const seen = new Set(OUTER_TRACK_COORDS.map((c) => `${c.row},${c.col}`));
  assert.equal(seen.size, 52);
  assert.equal(getGlobalTrackIndex(0, 51), 51);
  assert.equal(getGlobalTrackIndex(1, 51), 12);
  assert.equal(getGlobalTrackIndex(2, 51), 25);
  assert.equal(getGlobalTrackIndex(3, 51), 38);
});

test('2. two-dice deploy allows deploying on 1, 6, or doubles', () => {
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
  assert.equal(afterSkip.currentSeat, 0);
});

test('3. one-dice mode deploys only on 1 or 6 and grants bonus roll', () => {
  const s1 = createInitialGameState({ diceMode: 'one', startingSeat: 3 });
  const rolled3 = applyRoll(s1, [3]);
  assert.equal(rolled3.phase, 'NO_MOVES');

  const rolled1 = applyRoll(s1, [1]);
  assert.equal(rolled1.grantedBonusRoll, true);
  assert.equal(getLegalMoves(rolled1).filter((m) => m.kind === 'DEPLOY').length, 4);
});

test('4. consecutive bonus rolls are capped at 2 turns before passing', () => {
  let state = createInitialGameState({ diceMode: 'one', startingSeat: 3 });
  state = applyRoll(state, [6]);
  assert.equal(state.grantedBonusRoll, true);
  const m1 = getLegalMoves(state)[0];
  state = applyMove(state, m1);
  assert.equal(state.currentSeat, 3);
  assert.equal(state.consecutiveBonusRolls, 1);

  state = applyRoll(state, [6]);
  assert.equal(state.grantedBonusRoll, true);
  const m2 = getLegalMoves(state).find((m) => m.kind === 'TRACK_MOVE')!;
  state = applyMove(state, m2);
  assert.equal(state.currentSeat, 3);
  assert.equal(state.consecutiveBonusRolls, 2);

  // 3rd consecutive 6 should not grant another bonus roll
  state = applyRoll(state, [6]);
  assert.equal(state.grantedBonusRoll, false);
});

test('5. no jumping rule blocks moving past another horse on the track', () => {
  const state = createInitialGameState({ diceMode: 'one', startingSeat: 3 });
  state.horses[3][0].zone = 'TRACK';
  state.horses[3][0].progress = 2;
  state.horses[0][0].zone = 'TRACK';
  state.horses[0][0].progress = 43;
  assert.equal(getGlobalTrackIndex(3, 4), getGlobalTrackIndex(0, 43));

  const rolled4 = applyRoll(state, [4]);
  const movePast = getLegalMoves(rolled4).find((m) => m.horseId === 0);
  assert.equal(movePast, undefined);

  const rolled2 = applyRoll(state, [2]);
  const kickMove = getLegalMoves(rolled2).find((m) => m.horseId === 0);
  assert.ok(kickMove);
  assert.deepEqual(kickMove.kicks, { seat: 0, horseId: 0 });

  const afterKick = applyMove(rolled2, kickMove);
  assert.equal(afterKick.horses[0][0].zone, 'STABLE');
  assert.equal(afterKick.horses[0][0].progress, -1);
  assert.equal(afterKick.stats.kicksBySeat[3], 1);
});

test('6. cannot overshoot gate cell (progress 51) on outer track', () => {
  const state = createInitialGameState({ diceMode: 'one', startingSeat: 3 });
  state.horses[3][0].zone = 'TRACK';
  state.horses[3][0].progress = 49;

  const rolled4 = applyRoll(state, [4]);
  assert.equal(getLegalMoves(rolled4).length, 0);

  const rolled2 = applyRoll(state, [2]);
  const gateMove = getLegalMoves(rolled2).find((m) => m.toProgress === 51);
  assert.ok(gateMove);
});

test('7. friendly horse cannot be kicked on track or finish lane', () => {
  const state = createInitialGameState({ diceMode: 'one', startingSeat: 3 });
  state.horses[3][0] = { id: 0, seat: 3, zone: 'TRACK', progress: 2 };
  state.horses[3][1] = { id: 1, seat: 3, zone: 'TRACK', progress: 5 };

  const rolled3 = applyRoll(state, [3]);
  const movesFor0 = getLegalMoves(rolled3).filter((m) => m.horseId === 0);
  assert.equal(movesFor0.length, 0);
});

test('8. finish lane climbing and win detection at slots 3, 4, 5, 6', () => {
  const state = createInitialGameState({ diceMode: 'two', startingSeat: 3 });
  state.horses[3][0] = { id: 0, seat: 3, zone: 'FINISH', progress: 6 };
  state.horses[3][1] = { id: 1, seat: 3, zone: 'FINISH', progress: 5 };
  state.horses[3][2] = { id: 2, seat: 3, zone: 'FINISH', progress: 4 };
  state.horses[3][3] = { id: 3, seat: 3, zone: 'TRACK', progress: 51 };

  assert.equal(isHorseFinished(state, 3), false);

  const rolled = applyRoll(state, [2, 3]);
  const enterSlot2 = getLegalMoves(rolled).find(
    (m) => m.horseId === 3 && m.kind === 'ENTER_FINISH' && m.toProgress === 2
  );
  assert.ok(enterSlot2);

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

test('9. bot always chooses a valid move when legal moves exist', () => {
  const state = createInitialGameState({ diceMode: 'two', startingSeat: 0 });
  const rolled = applyRoll(state, [1, 5]);
  const choice = chooseBotMove(rolled);
  assert.ok(choice);
  const next = applyMove(rolled, choice);
  assert.equal(next.horses[0].some((h) => h.zone === 'TRACK'), true);
});

test('10. skipping disabled seats advances clockwise to next active seat', () => {
  const state = createInitialGameState({
    diceMode: 'one',
    startingSeat: 3,
    players: {
      3: { seat: 3, name: 'Xanh', control: 'human' },
      0: { seat: 0, name: 'Off', control: 'off' },
      1: { seat: 1, name: 'Tím', control: 'bot' },
      2: { seat: 2, name: 'Đỏ', control: 'off' },
    },
  });
  const noMoves = applyRoll(state, [4]);
  assert.equal(noMoves.phase, 'NO_MOVES');
  const nextTurn = resolveNoMoves(noMoves);
  assert.equal(nextTurn.currentSeat, 1);
});

test('11. audio adapter handles all sound triggers safely without browser AudioContext', () => {
  const sfx = new SoundEffects();
  assert.doesNotThrow(() => {
    sfx.unlock();
    sfx.playDiceRoll();
    sfx.playDiceLand();
    sfx.playTurnStart();
    sfx.playNoMoves();
    sfx.playChatPing();
    sfx.playSelect();
    sfx.playHop();
    sfx.playDeploy();
    sfx.playKick();
    sfx.playFinishSlot();
    sfx.playVictory();
    sfx.playMascotChime();
  });
});

test('12. audio adapter toggles and persists mute state safely', () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };

  try {
    const sfx = new SoundEffects();
    assert.equal(sfx.muted, false);
    assert.equal(sfx.toggleMuted(), true);
    assert.equal(store.get('co_ca_ngua_muted'), '1');

    const reloaded = new SoundEffects();
    assert.equal(reloaded.muted, true);
    assert.equal(reloaded.setMuted(false), false);
    assert.equal(store.get('co_ca_ngua_muted'), '0');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('13. i18n dictionaries for vn, ru, and en have matching populated keys and localized players', () => {
  assert.deepEqual(
    LANG_OPTIONS.map((o) => o.code),
    ['vn', 'ru', 'en']
  );
  const vnKeys = Object.keys(I18N.vn).sort();
  for (const code of ['vn', 'ru', 'en'] as const) {
    const dict = I18N[code];
    assert.deepEqual(Object.keys(dict).sort(), vnKeys);
    assert.equal(dict.rulesSections.length, 5);
    assert.equal(dict.quickReactions.length, 4);
    assert.ok(dict.turnLabel(3).includes('3'));
    assert.ok(dict.victoryWinner('An').includes('An'));

    const players = createLocalizedPlayers(code);
    assert.equal(players[3].control, 'human');
    assert.equal(players[0].control, 'bot');
    assert.ok(players[3].name.length > 0);
  }
});

test('14. language selection persists to localStorage and falls back to vn safely', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };

  try {
    assert.equal(readStoredLang(), 'vn');
    writeStoredLang('ru');
    assert.equal(readStoredLang(), 'ru');
    writeStoredLang('en');
    assert.equal(readStoredLang(), 'en');
    store.set('co_ca_ngua_lang', 'invalid');
    assert.equal(readStoredLang(), 'vn');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('15. 12 zodiacs + classic horse have localized labels and heritage subtitle is removed', () => {
  assert.equal(ZODIAC_IDS.length, 12);
  assert.equal(CHARACTER_IDS.length, 13);
  assert.equal(CHARACTER_IDS[0], 'classic');

  for (const code of ['vn', 'ru', 'en'] as const) {
    const dict = I18N[code];
    assert.ok(!/bản sắc việt nam|vietnamese heritage|вьетнамская/i.test(dict.brandSubtitle));
    for (const id of CHARACTER_IDS) {
      assert.ok(dict.characterNames[id]?.length > 0);
      assert.ok(dict.characterTaglines[id]?.length > 0);
    }
  }
});

test('16. seat character selections persist cleanly to localStorage with safe fallback', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };

  try {
    assert.deepEqual(readStoredCharacters(), DEFAULT_SEAT_CHARACTERS);
    assert.equal(isCharacterId('thin'), true);
    assert.equal(isCharacterId('classic'), true);
    assert.equal(isCharacterId('unknown_pet'), false);

    const custom = { 0: 'classic', 1: 'dau', 2: 'tuat', 3: 'hoi' } as const;
    writeStoredCharacters({ ...custom });
    assert.deepEqual(readStoredCharacters(), custom);

    store.set('co_ca_ngua_characters', '{"3":"invalid","0":"suu"}');
    const partial = readStoredCharacters();
    assert.equal(partial[3], DEFAULT_SEAT_CHARACTERS[3]);
    assert.equal(partial[0], 'suu');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('17. double-roll second die still allows deploy, identical dice deduplicate, and casual bot plays validly', () => {
  const state = createInitialGameState({
    diceMode: 'two',
    startingSeat: 3,
    players: {
      3: { seat: 3, name: 'Bot Casual', control: 'bot', botDifficulty: 'casual' },
      0: { seat: 0, name: 'A', control: 'bot', botDifficulty: 'smart' },
      1: { seat: 1, name: 'B', control: 'off' },
      2: { seat: 2, name: 'C', control: 'off' },
    },
  });
  state.horses[3][0] = { id: 0, seat: 3, zone: 'TRACK', progress: 0 };

  // Rolled double 4-4: horse 0 moves off start tile, then remaining [4] should allow deploying horse 1!
  const rolled = applyRoll(state, [4, 4]);
  const horse0Moves = getLegalMoves(rolled).filter((m) => m.horseId === 0);
  // Deduplicated: only 1 move of length 1 (not two identical 4-step moves) plus optional sum move (8)
  assert.equal(horse0Moves.filter((m) => m.dieIndices.length === 1).length, 1);

  const moveOffStart = horse0Moves.find((m) => m.dieIndices.length === 1)!;
  const afterFirstDie = applyMove(rolled, moveOffStart);
  assert.deepEqual(afterFirstDie.remainingDice, [4]);

  const deployAfterClearingStart = getLegalMoves(afterFirstDie).filter(
    (m) => m.kind === 'DEPLOY'
  );
  assert.equal(deployAfterClearingStart.length, 3);

  const casualChoice = chooseBotMove(afterFirstDie);
  assert.ok(casualChoice);
});

test('18. structured game logs localize across vn, ru, and en', () => {
  const base = createInitialGameState({ diceMode: 'one', startingSeat: 3 });
  const rolled = applyRoll(base, [6]);
  const deployed = applyMove(rolled, getLegalMoves(rolled)[0]);
  const latest = deployed.logs[0];
  assert.equal(latest.eventKey, 'deploy');

  assert.ok(formatGameLog('vn', latest).includes('xuất chuồng'));
  assert.ok(formatGameLog('ru', latest).includes('выводит'));
  assert.ok(formatGameLog('en', latest).includes('deployed'));
});

test('19. player profile persists display name, difficulty, and career stats safely', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };

  try {
    assert.deepEqual(readPlayerProfile(), DEFAULT_PLAYER_PROFILE);
    writePlayerProfile({
      displayName: 'Minh',
      botDifficulty: 'casual',
      gamesPlayed: 2,
      wins: 1,
      kicks: 3,
    });
    const updated = recordMatchOutcome(true, 4);
    assert.equal(updated.displayName, 'Minh');
    assert.equal(updated.botDifficulty, 'casual');
    assert.equal(updated.gamesPlayed, 3);
    assert.equal(updated.wins, 2);
    assert.equal(updated.kicks, 7);

    store.set('co_ca_ngua_profile', '{"gamesPlayed":-5,"botDifficulty":"invalid"}');
    const sanitized = readPlayerProfile();
    assert.equal(sanitized.gamesPlayed, 0);
    assert.equal(sanitized.botDifficulty, 'smart');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});



