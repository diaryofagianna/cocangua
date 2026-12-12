import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAuthenticatedUserCloseRoom,
  hasActiveNonOwnerClients,
  hasActiveRoomClients,
  isRoomAbandoned,
  ROOM_ABANDONED_TTL_MS,
} from './roomLifecycle.ts';

function createPresence() {
  return {
    clients: new Map<string, { readyState: number }>(),
    httpClients: new Map<string, number>(),
    clientUids: new Map<string, string | null>(),
  };
}

test('only the authenticated room creator can close a room', () => {
  assert.equal(canAuthenticatedUserCloseRoom('owner-1', 'owner-1'), true);
  assert.equal(canAuthenticatedUserCloseRoom('owner-1', 'other-user'), false);
  assert.equal(canAuthenticatedUserCloseRoom('owner-1', null), false);
  assert.equal(canAuthenticatedUserCloseRoom(null, 'user-1'), false);
});

test('an owner may close their room when only their own client sessions are active', () => {
  const room = createPresence();
  room.clients.set('owner-tab', { readyState: 1 });
  room.httpClients.set('owner-tab', 9_900);
  room.clientUids.set('owner-tab', 'owner-1');
  assert.equal(hasActiveRoomClients(room, 10_000), true);
  assert.equal(hasActiveNonOwnerClients(room, 'owner-1', 10_000), false);
});

test('a connected guest or another account prevents owner closure', () => {
  const room = createPresence();
  room.clients.set('owner-tab', { readyState: 1 });
  room.clients.set('guest-tab', { readyState: 1 });
  room.clientUids.set('owner-tab', 'owner-1');
  room.clientUids.set('guest-tab', null);
  assert.equal(hasActiveNonOwnerClients(room, 'owner-1', 10_000), true);

  room.clientUids.set('guest-tab', 'owner-2');
  assert.equal(hasActiveNonOwnerClients(room, 'owner-1', 10_000), true);
});

test('closed sockets and expired HTTP presence do not keep a room active', () => {
  const room = createPresence();
  room.clients.set('closed-tab', { readyState: 3 });
  room.httpClients.set('stale-http', 1_000);
  assert.equal(hasActiveRoomClients(room, 130_000), false);
  assert.equal(hasActiveNonOwnerClients(room, 'owner-1', 130_000), false);
});

test('active rooms are never considered abandoned, even after the idle threshold', () => {
  const now = 100_000;
  assert.equal(isRoomAbandoned(1, true, now), false);
  assert.equal(isRoomAbandoned(now - ROOM_ABANDONED_TTL_MS + 1, false, now), false);
});

test('unattended rooms release their quota after the configured idle threshold', () => {
  const now = 100_000;
  assert.equal(isRoomAbandoned(now - ROOM_ABANDONED_TTL_MS, false, now), true);
  assert.equal(isRoomAbandoned(now, false, now), false);
});

test('unconfirmed httpClients entries without membership do not count as active or block owner closure', () => {
  const room = createPresence();
  room.clients.set('owner-tab', { readyState: 1 });
  room.clientUids.set('owner-tab', 'owner-1');
  room.httpClients.set('unconfirmed-attacker', 9_900);
  assert.equal(hasActiveNonOwnerClients(room, 'owner-1', 10_000), false);

  room.clients.clear();
  assert.equal(hasActiveRoomClients(room, 10_000), false);
});
