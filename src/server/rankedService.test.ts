import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppCheck } from 'firebase-admin/app-check';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { calculateMultiplayerElo, createRankedBackend } from './rankedService.ts';

function makeBackend(options?: { emailVerified?: boolean; requireAppCheck?: boolean }) {
  const auth = {
    verifyIdToken: async (token: string, checkRevoked?: boolean) => {
      assert.equal(token, 'valid-id-token');
      assert.equal(checkRevoked, true);
      return { uid: 'player-a', email_verified: options?.emailVerified ?? true };
    },
  } as unknown as Auth;
  const appCheck = {
    verifyToken: async (token: string) => {
      assert.equal(token, 'valid-app-check-token');
      return { appId: 'test-app' };
    },
  } as unknown as AppCheck;
  return createRankedBackend({
    auth,
    appCheck,
    firestore: {} as Firestore,
    requireAppCheck: options?.requireAppCheck,
  });
}

test('Firebase ID token verification derives the UID and checks revocation', async () => {
  const identity = await makeBackend().verifyIdentity('valid-id-token');
  assert.deepEqual(identity, { uid: 'player-a', emailVerified: true });
});

test('unverified Firebase accounts cannot enter ranked play', async () => {
  await assert.rejects(
    () => makeBackend({ emailVerified: false }).verifyIdentity('valid-id-token'),
    /verified email/i,
  );
});

test('App Check is enforced when configured', async () => {
  const backend = makeBackend({ requireAppCheck: true });
  await assert.rejects(() => backend.verifyIdentity('valid-id-token'), /App Check/i);
  assert.equal(
    (await backend.verifyIdentity('valid-id-token', 'valid-app-check-token')).uid,
    'player-a',
  );
});

test('WebSocket tickets are random, one-use, and bound to the verified UID', async () => {
  const backend = makeBackend();
  const identity = await backend.verifyIdentity('valid-id-token');
  const ticket = backend.issueWsTicket(identity);
  assert.match(ticket, /^[a-f0-9]{64}$/);
  assert.deepEqual(backend.consumeWsTicket(ticket), identity);
  assert.equal(backend.consumeWsTicket(ticket), null);
  assert.equal(backend.consumeWsTicket('unknown-ticket'), null);
});

test('multiplayer Elo v1 is deterministic and zero-sum for 2, 3 and 4 players', () => {
  const scenarios = [
    [{ uid: 'a', rating: 1000 }, { uid: 'b', rating: 1000 }],
    [{ uid: 'a', rating: 1000 }, { uid: 'b', rating: 1000 }, { uid: 'c', rating: 1000 }],
    [
      { uid: 'a', rating: 1250 }, { uid: 'b', rating: 1000 },
      { uid: 'c', rating: 980 }, { uid: 'd', rating: 1120 },
    ],
  ];
  for (const participants of scenarios) {
    const result = calculateMultiplayerElo(participants, 'a');
    assert.equal(result.reduce((sum, item) => sum + item.ratingDelta, 0), 0);
    assert.ok(result.every((item) => item.ratingAfter === item.ratingBefore + item.ratingDelta));
    assert.deepEqual(calculateMultiplayerElo(participants, 'a'), result);
  }
});

test('multiplayer Elo treats non-winners as tied when the game has no placement order', () => {
  const result = calculateMultiplayerElo([
    { uid: 'winner', rating: 1000 },
    { uid: 'second', rating: 1000 },
    { uid: 'third', rating: 1000 },
  ], 'winner');
  assert.equal(result.find((item) => item.uid === 'winner')?.ratingDelta, 16);
  assert.equal(result.find((item) => item.uid === 'second')?.ratingDelta, -8);
  assert.equal(result.find((item) => item.uid === 'third')?.ratingDelta, -8);
});

test('multiplayer Elo rejects duplicate identities, unknown winners and invalid player counts', () => {
  assert.throws(() => calculateMultiplayerElo([{ uid: 'a', rating: 1000 }], 'a'));
  assert.throws(() => calculateMultiplayerElo([
    { uid: 'a', rating: 1000 }, { uid: 'a', rating: 1000 },
  ], 'a'));
  assert.throws(() => calculateMultiplayerElo([
    { uid: 'a', rating: 1000 }, { uid: 'b', rating: 1000 },
  ], 'c'));
});

test('WebSocket ticket issuance is rate-limited per verified UID', async () => {
  const backend = makeBackend();
  const identity = await backend.verifyIdentity('valid-id-token');
  for (let index = 0; index < 10; index += 1) {
    assert.match(backend.issueWsTicket(identity), /^[a-f0-9]{64}$/);
  }
  assert.throws(() => backend.issueWsTicket(identity), /rate limit/i);
});
