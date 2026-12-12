import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../../server.ts';
import { getLegalMoves } from './rules.ts';
import type { ClientToServerMessage, RoomSnapshot, ServerToClientMessage } from './protocol.ts';
import type { PersistedRoomRecord, RoomStore } from '../server/roomStore.ts';

interface TestClient {
  ws: WebSocket;
  messages: ServerToClientMessage[];
  send: (msg: ClientToServerMessage) => void;
  waitFor: (predicate: (msg: ServerToClientMessage) => boolean, timeoutMs?: number) => Promise<ServerToClientMessage>;
  close: () => Promise<void>;
}

async function connectClient(wsUrl: string, origin?: string): Promise<TestClient> {
  const ws = new WebSocket(wsUrl, origin ? { headers: { origin } } : undefined);
  const messages: ServerToClientMessage[] = [];
  const waiters: Array<{
    predicate: (msg: ServerToClientMessage) => boolean;
    resolve: (msg: ServerToClientMessage) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];

  ws.on('message', (raw) => {
    const parsed = JSON.parse(String(raw)) as ServerToClientMessage;
    messages.push(parsed);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].predicate(parsed)) {
        const w = waiters.splice(i, 1)[0];
        clearTimeout(w.timer);
        w.resolve(parsed);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', (err) => reject(err));
  });

  return {
    ws,
    messages,
    send: (msg) => ws.send(JSON.stringify(msg)),
    waitFor: (predicate, timeoutMs = 4000) => {
      const existing = messages.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for WebSocket message after ${timeoutMs}ms`));
        }, timeoutMs);
        waiters.push({ predicate, resolve, reject, timer });
      });
    },
    close: () =>
      new Promise((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        ws.once('close', () => resolve());
        ws.close();
      }),
  };
}

test('P0/P1 multiplayer: two clients create/join room, chat, roll/move, disconnect and reconnect', async () => {
  const srv = await startServer({ port: 0, attachVite: false, allowedOrigins: '*' });
  const baseHttp = `http://127.0.0.1:${srv.port}`;
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;

  const clientA = await connectClient(wsUrl);
  let clientB: TestClient | null = null;
  let clientBReconnected: TestClient | null = null;

  try {
    // 1. Health endpoint + CORS header verification
    const healthRes = await fetch(`${baseHttp}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), '*');
    const healthJson = (await healthRes.json()) as { ok: boolean; activeRooms: number };
    assert.equal(healthJson.ok, true);

    // 2. Client A creates a room
    clientA.send({
      type: 'room:create',
      playerName: 'An',
      diceMode: 'two',
      clientId: 'device_a_001',
    });
    const joinedA = (await clientA.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(joinedA.mySeat, 3);
    const roomCode = joinedA.roomCode;
    assert.equal(roomCode.length, 8);

    // 3. REST room lookup returns room metadata with CORS
    const lookupRes = await fetch(`${baseHttp}/api/rooms/${roomCode}`);
    assert.equal(lookupRes.status, 200);
    const lookupJson = (await lookupRes.json()) as {
      exists: boolean;
      status: string;
      playersCount: number;
    };
    assert.equal(lookupJson.exists, true);
    assert.equal(lookupJson.status, 'LOBBY');
    assert.equal(lookupJson.playersCount, 1);

    // 4. Client B joins the same room
    clientB = await connectClient(wsUrl);
    clientB.send({
      type: 'room:join',
      roomCode,
      playerName: 'Binh',
      clientId: 'device_b_002',
    });
    const joinedB = (await clientB.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(joinedB.mySeat, 0);
    assert.equal(joinedB.room.seats[0].name, 'Binh');
    assert.equal(joinedB.room.seats[3].name, 'An');

    // 5. Chat sync between both clients
    clientA.send({ type: 'chat:send', text: 'Chào Bình nhé!' });
    const chatOnB = (await clientB.waitFor(
      (m) =>
        m.type === 'room:state' &&
        m.event === 'chat' &&
        m.room.chat.some((c) => c.text === 'Chào Bình nhé!')
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.equal(chatOnB.room.chat.at(-1)?.sender, 'An');

    // 6. Host starts the match and completes seat 3's turn until turn transitions deterministically to seat 0 (Binh)
    clientA.send({ type: 'room:start' });
    const startedOnB = (await clientB.waitFor(
      (m) => m.type === 'room:state' && m.room.status === 'PLAYING' && m.room.gameState !== null
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.equal(startedOnB.room.gameState?.currentSeat, 3);
    assert.equal(startedOnB.room.gameState?.phase, 'ROLL');

    const activeClientB = clientB;
    assert.ok(activeClientB);
    let latestRoom: RoomSnapshot = startedOnB.room;
    // Two-dice doubles can grant bonus rolls. Keep progressing until the turn changes,
    // with a generous guard to catch a genuinely stuck server without flaking on RNG.
    for (let step = 0; step < 64 && latestRoom.gameState?.currentSeat === 3; step++) {
      const idxBefore = activeClientB.messages.length;
      if (latestRoom.gameState.phase === 'ROLL') {
        clientA.send({ type: 'game:roll' });
        const rolledOnB = (await activeClientB.waitFor(
          (m) => activeClientB.messages.indexOf(m) >= idxBefore && m.type === 'room:state' && m.event === 'rolled'
        )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
        latestRoom = rolledOnB.room;
        assert.ok(latestRoom.gameState);
        assert.ok(latestRoom.gameState.lastDice.length >= 1);
      } else if (latestRoom.gameState.phase === 'MOVE') {
        const moves = getLegalMoves(latestRoom.gameState);
        assert.ok(moves.length > 0);
        clientA.send({ type: 'game:move', move: moves[0] });
        const movedOnB = (await activeClientB.waitFor(
          (m) =>
            activeClientB.messages.indexOf(m) >= idxBefore &&
            m.type === 'room:state' &&
            (m.event === 'moved' || m.event === 'kicked' || m.event === 'won')
        )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
        latestRoom = movedOnB.room;
      } else if (latestRoom.gameState.phase === 'NO_MOVES') {
        const nextTurnOnB = (await activeClientB.waitFor(
          (m) =>
            activeClientB.messages.indexOf(m) >= idxBefore &&
            m.type === 'room:state' &&
            m.room.gameState?.currentSeat === 0
        )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
        latestRoom = nextTurnOnB.room;
      }
    }

    assert.equal(latestRoom.gameState?.currentSeat, 0);
    assert.equal(latestRoom.gameState?.phase, 'ROLL');

    // 6b. Client B rolls on seat 0 and Client A observes the synced roll
    const idxBeforeB = clientA.messages.length;
    activeClientB.send({ type: 'game:roll' });
    const rolledByBOnA = (await clientA.waitFor(
      (m) =>
        clientA.messages.indexOf(m) >= idxBeforeB &&
        m.type === 'room:state' &&
        m.event === 'rolled'
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.ok(rolledByBOnA.room.gameState);
    assert.ok(rolledByBOnA.room.gameState.lastDice.length >= 1);

    // 7. Disconnect Client B and verify host sees connected=false for seat 0
    await clientB.close();
    const afterDisconnect = (await clientA.waitFor(
      (m) => m.type === 'room:state' && m.room.seats[0].connected === false
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.equal(afterDisconnect.room.seats[0].occupantClientId, 'device_b_002');
    assert.equal(afterDisconnect.room.seats[0].connected, false);

    // 8. Reconnect Client B with the same clientId and verify seat & gameState restore
    clientBReconnected = await connectClient(wsUrl);
    clientBReconnected.send({
      type: 'room:join',
      roomCode,
      playerName: 'Binh',
      clientId: 'device_b_002',
      resumeToken: joinedB.resumeToken,
    });
    const rejoinedB = (await clientBReconnected.waitFor(
      (m) => m.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(rejoinedB.mySeat, 0);
    assert.equal(rejoinedB.room.status, 'PLAYING');
    assert.equal(rejoinedB.room.seats[0].connected, true);
    assert.ok(rejoinedB.room.gameState);
  } finally {
    await clientA.close();
    if (clientB) await clientB.close();
    if (clientBReconnected) await clientBReconnected.close();
    await srv.close();
  }
});

test('WEBSOCKET_ALLOWED_ORIGINS enforces GitHub Pages origin and supports create/join/disconnect/restore', async () => {
  const githubPagesOrigin = 'https://diaryofagianna.github.io';
  const srv = await startServer({
    port: 0,
    attachVite: false,
    allowedOrigins: githubPagesOrigin,
  });
  const baseHttp = `http://127.0.0.1:${srv.port}`;
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;

  let clientA: TestClient | null = null;
  let clientB: TestClient | null = null;
  let clientARestored: TestClient | null = null;

  try {
    // 1. Disallowed or missing origins are rejected on /ws upgrade
    await assert.rejects(() => connectClient(wsUrl, 'https://evil.example.com'));
    await assert.rejects(() => connectClient(wsUrl));

    // 1b. Same-origin WebSocket upgrade is allowed even when allowedOrigins lists an external domain
    const sameOriginClient = await connectClient(wsUrl, baseHttp);
    await sameOriginClient.close();

    // 2. /api/health serves Railway internal checks (no Origin) and echoes CORS for GitHub Pages only
    const probeHealth = await fetch(`${baseHttp}/api/health`);
    assert.equal(probeHealth.status, 200);
    assert.equal(probeHealth.headers.get('access-control-allow-origin'), null);
    await probeHealth.body?.cancel();

    const ghpHealth = await fetch(`${baseHttp}/api/health`, {
      headers: { Origin: githubPagesOrigin },
    });
    assert.equal(ghpHealth.status, 200);
    assert.equal(ghpHealth.headers.get('access-control-allow-origin'), githubPagesOrigin);
    await ghpHealth.body?.cancel();

    const badHealth = await fetch(`${baseHttp}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(badHealth.headers.get('access-control-allow-origin'), null);
    await badHealth.body?.cancel();

    // 3. Two GitHub Pages clients create and join a room, start, disconnect, and restore session
    clientA = await connectClient(wsUrl, githubPagesOrigin);
    clientA.send({
      type: 'room:create',
      playerName: 'HostGHP',
      diceMode: 'two',
      clientId: 'ghp_host_001',
    });
    const created = (await clientA.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    const roomCode = created.roomCode;

    const lookupRes = await fetch(`${baseHttp}/api/rooms/${roomCode}`, {
      headers: { Origin: githubPagesOrigin },
    });
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupRes.headers.get('access-control-allow-origin'), githubPagesOrigin);
    await lookupRes.body?.cancel();

    clientB = await connectClient(wsUrl, githubPagesOrigin);
    clientB.send({
      type: 'room:join',
      roomCode,
      playerName: 'GuestGHP',
      clientId: 'ghp_guest_002',
    });
    const joinedGuest = (await clientB.waitFor((m) => m.type === 'room:joined')) as Extract<ServerToClientMessage, { type: 'room:joined' }>;

    clientA.send({ type: 'room:start' });
    await clientB.waitFor((m) => m.type === 'room:state' && m.room.status === 'PLAYING');

    // Host disconnects and restores session with same clientId
    await clientA.close();
    const disconnectedView = (await clientB.waitFor(
      (m) => m.type === 'room:state' && m.room.seats[3].connected === false
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.equal(disconnectedView.room.seats[3].connected, false);

    clientARestored = await connectClient(wsUrl, githubPagesOrigin);
    clientARestored.send({
      type: 'room:join',
      roomCode,
      playerName: 'HostGHP',
      clientId: 'ghp_host_001',
      resumeToken: created.resumeToken,
    });
    const restored = (await clientARestored.waitFor(
      (m) => m.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(restored.mySeat, 3);
    assert.equal(restored.room.status, 'PLAYING');
    assert.equal(restored.room.seats[3].connected, true);
    assert.ok(restored.room.gameState);
  } finally {
    if (clientA) await clientA.close();
    if (clientB) await clientB.close();
    if (clientARestored) await clientARestored.close();
    await srv.close();
  }
});

test('HTTP REST fallback supports room create, join, start, roll/move, chat, leave, and mixed WS + HTTP sync', async () => {
  const srv = await startServer({ port: 0, attachVite: false, allowedOrigins: '*' });
  const baseHttp = `http://127.0.0.1:${srv.port}`;
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
  let wsGuest: TestClient | null = null;

  try {
    // 1. Host creates a room via HTTP POST /api/rooms (simulating blocked WebSocket upgrades)
    const createRes = await fetch(`${baseHttp}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'HttpHost',
        diceMode: 'two',
        clientId: 'http_host_001',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      type: string;
      roomCode: string;
      mySeat: number;
      resumeToken: string;
      room: RoomSnapshot;
    };
    assert.equal(created.type, 'room:joined');
    assert.equal(created.mySeat, 3);
    assert.equal(created.room.seats[3].name, 'HttpHost');
    assert.equal(created.room.seats[3].connected, true);
    const roomCode = created.roomCode;

    // 2. Guest joins via WebSocket to verify mixed HTTP host + WS guest interoperability
    wsGuest = await connectClient(wsUrl);
    wsGuest.send({
      type: 'room:join',
      roomCode,
      playerName: 'WsGuest',
      clientId: 'ws_guest_002',
    });
    const joinedGuest = (await wsGuest.waitFor(
      (m) => m.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(joinedGuest.mySeat, 0);

    // 3. Another player joining a nonexistent room over HTTP receives 404 + clean error message
    const missingJoinRes = await fetch(`${baseHttp}/api/rooms/NOPE99/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Guest', clientId: 'missing_003' }),
    });
    assert.equal(missingJoinRes.status, 404);
    const missingJson = (await missingJoinRes.json()) as { type: string; message: string };
    assert.equal(missingJson.type, 'room:error');
    assert.ok(missingJson.message.includes('NOPE99'));

    // 4. Host chats and starts match via HTTP POST /api/rooms/:code/action
    const chatRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'http_host_001',
        resumeToken: created.resumeToken,
        action: { type: 'chat:send', text: 'Chào từ HTTP!' },
      }),
    });
    assert.equal(chatRes.status, 200);
    await chatRes.body?.cancel();
    await wsGuest.waitFor(
      (m) =>
        m.type === 'room:state' &&
        m.event === 'chat' &&
        m.room.chat.some((c) => c.text === 'Chào từ HTTP!')
    );

    const startRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'http_host_001',
        resumeToken: created.resumeToken,
        action: { type: 'room:start' },
      }),
    });
    assert.equal(startRes.status, 200);
    await startRes.body?.cancel();
    const startedWs = (await wsGuest.waitFor(
      (m) => m.type === 'room:state' && m.room.status === 'PLAYING'
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.equal(startedWs.room.gameState?.currentSeat, 3);

    // 5. Host rolls dice via HTTP and guest receives broadcast over WS
    const rollRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'http_host_001',
        resumeToken: created.resumeToken,
        action: { type: 'game:roll' },
      }),
    });
    assert.equal(rollRes.status, 200);
    const rollData = (await rollRes.json()) as {
      type: string;
      event?: string;
      room: RoomSnapshot;
    };
    assert.equal(rollData.event, 'rolled');
    assert.ok(rollData.room.gameState);
    assert.ok(rollData.room.gameState.lastDice.length >= 1);

    await wsGuest.waitFor(
      (m) => m.type === 'room:state' && m.event === 'rolled'
    );

    // 6. Snapshot endpoint returns fresh room state & preserves HTTP seat connectivity
    const snapRes = await fetch(
      `${baseHttp}/api/rooms/${roomCode}/snapshot?clientId=http_host_001`,
      { headers: { 'X-Room-Resume-Token': created.resumeToken } }
    );
    assert.equal(snapRes.status, 200);
    const snapData = (await snapRes.json()) as {
      type: string;
      mySeat: number;
      room: RoomSnapshot;
    };
    assert.equal(snapData.type, 'room:state');
    assert.equal(snapData.mySeat, 3);
    assert.equal(snapData.room.seats[3].connected, true);

    // 7. Second HTTP client joins an open room via POST /api/rooms/:code/join and leaves cleanly
    const httpGuestRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'HttpGuest', clientId: 'http_guest_004' }),
    });
    assert.equal(httpGuestRes.status, 200);
    const httpGuestJoined = (await httpGuestRes.json()) as {
      type: string;
      room: RoomSnapshot;
    };
    assert.equal(httpGuestJoined.type, 'room:joined');

    const leaveRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'http_host_001',
        resumeToken: created.resumeToken,
        action: { type: 'room:leave' },
      }),
    });
    assert.equal(leaveRes.status, 200);
    const leaveJson = (await leaveRes.json()) as { left?: boolean };
    assert.equal(leaveJson.left, true);
  } finally {
    if (wsGuest) await wsGuest.close();
    await srv.close();
  }
});


test('claiming an open seat returns a rotated resume token that restores the claimed seat', async () => {
  const srv = await startServer({ port: 0, attachVite: false, allowedOrigins: '*' });
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
  const clients: TestClient[] = [];

  const connect = async () => {
    const client = await connectClient(wsUrl);
    clients.push(client);
    return client;
  };

  try {
    const host = await connect();
    host.send({ type: 'room:create', playerName: 'Host', diceMode: 'two', clientId: 'claim_host_01' });
    const created = (await host.waitFor((message) => message.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;

    const first = await connect();
    first.send({ type: 'room:join', roomCode: created.roomCode, playerName: 'First', clientId: 'claim_first_01' });
    const firstJoin = (await first.waitFor((message) => message.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(firstJoin.mySeat, 0);

    for (const [name, id] of [['Second', 'claim_second_01'], ['Third', 'claim_third_01']] as const) {
      const player = await connect();
      player.send({ type: 'room:join', roomCode: created.roomCode, playerName: name, clientId: id });
      await player.waitFor((message) => message.type === 'room:joined');
    }

    const spectator = await connect();
    spectator.send({ type: 'room:join', roomCode: created.roomCode, playerName: 'Spectator', clientId: 'claim_spectator_01' });
    const spectatorJoin = (await spectator.waitFor((message) => message.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(spectatorJoin.mySeat, null);

    first.send({ type: 'room:leave' });
    await host.waitFor((message) =>
      message.type === 'room:state' && message.room.seats[0].occupantClientId === null
    );

    spectator.send({ type: 'room:claim_seat', targetSeat: 0 });
    const tokenMessage = (await spectator.waitFor((message) => message.type === 'room:resume_token')) as Extract<
      ServerToClientMessage,
      { type: 'room:resume_token' }
    >;
    assert.match(tokenMessage.resumeToken, /^[a-f0-9]{64}$/);

    await spectator.close();
    const restored = await connect();
    restored.send({
      type: 'room:join',
      roomCode: created.roomCode,
      playerName: 'Spectator',
      clientId: 'claim_spectator_01',
      resumeToken: tokenMessage.resumeToken,
    });
    const claimedSeatRestored = (await restored.waitFor((message) => message.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(claimedSeatRestored.mySeat, 0);
    assert.match(claimedSeatRestored.resumeToken ?? '', /^[a-f0-9]{64}$/);
  } finally {
    await Promise.all(clients.map((client) => client.close()));
    await srv.close();
  }
});

class MemoryRoomStore implements RoomStore {
  private records = new Map<string, PersistedRoomRecord>();

  async loadActive(now: number): Promise<PersistedRoomRecord[]> {
    return [...this.records.values()]
      .filter((record) => record.expiresAt > now)
      .map((record) => JSON.parse(JSON.stringify(record)) as PersistedRoomRecord);
  }

  async save(record: PersistedRoomRecord): Promise<void> {
    this.records.set(record.snapshot.roomCode, JSON.parse(JSON.stringify(record)) as PersistedRoomRecord);
  }

  async delete(roomCode: string): Promise<void> {
    this.records.delete(roomCode);
  }

  async deleteExpired(now: number): Promise<number> {
    let removed = 0;
    for (const [code, record] of this.records.entries()) {
      if (record.expiresAt <= now) {
        this.records.delete(code);
        removed += 1;
      }
    }
    return removed;
  }

  get(roomCode: string): PersistedRoomRecord | undefined {
    const value = this.records.get(roomCode);
    return value ? JSON.parse(JSON.stringify(value)) as PersistedRoomRecord : undefined;
  }
}

test('durable room recovery: private resume tokens survive server restart and restore an in-progress game', async () => {
  const store = new MemoryRoomStore();
  let srv = await startServer({
    port: 0,
    attachVite: false,
    allowedOrigins: '*',
    roomStore: store,
  });
  let host: TestClient | null = null;
  let guest: TestClient | null = null;
  let attacker: TestClient | null = null;
  let restoredHost: TestClient | null = null;
  let restoredGuest: TestClient | null = null;

  try {
    const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
    host = await connectClient(wsUrl);
    host.send({
      type: 'room:create',
      playerName: 'Host',
      diceMode: 'two',
      clientId: 'durable_host_01',
    });
    const created = (await host.waitFor((message) => message.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.ok(created.resumeToken);
    const roomCode = created.roomCode;

    guest = await connectClient(wsUrl);
    guest.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'durable_guest_02',
    });
    const joinedGuest = (await guest.waitFor((message) => message.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(joinedGuest.mySeat, 0);
    assert.ok(joinedGuest.resumeToken);

    // A public client ID and a room code are not sufficient to take an occupied seat.
    attacker = await connectClient(wsUrl);
    attacker.send({
      type: 'room:join',
      roomCode,
      playerName: 'Impersonator',
      clientId: 'durable_guest_02',
      resumeToken: 'not-the-private-resume-token',
    });
    const rejected = await attacker.waitFor((message) =>
      message.type === 'room:error' && message.message.includes('mã khôi phục')
    );
    assert.equal(rejected.type, 'room:error');
    await attacker.close();
    attacker = null;

    host.send({ type: 'room:start' });
    const started = (await guest.waitFor(
      (message) => message.type === 'room:state' && message.room.status === 'PLAYING'
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.ok(started.room.gameState);
    const persistedBeforeRestart = store.get(roomCode);
    assert.ok(persistedBeforeRestart);
    assert.equal(persistedBeforeRestart.snapshot.status, 'PLAYING');
    assert.deepEqual(persistedBeforeRestart.snapshot.gameState, started.room.gameState);
    assert.equal(Object.keys(persistedBeforeRestart.resumeTokens).length, 2);
    assert.match(persistedBeforeRestart.resumeTokens['durable_guest_02'], /^[a-f0-9]{64}$/);
    assert.notEqual(persistedBeforeRestart.resumeTokens['durable_guest_02'], joinedGuest.resumeToken);

    // Close both players first so their disconnect state is durably flushed,
    // then restart the server while keeping only the external room store.
    await host.close();
    host = null;
    await guest.close();
    guest = null;

    // Simulate Render restarting: in-memory room registry is discarded; Firestore-like store remains.
    await srv.close();

    srv = await startServer({
      port: 0,
      attachVite: false,
      allowedOrigins: '*',
      roomStore: store,
    });
    const restoredUrl = `ws://127.0.0.1:${srv.port}/ws`;

    restoredHost = await connectClient(restoredUrl);
    restoredHost.send({
      type: 'room:join',
      roomCode,
      playerName: 'Host',
      clientId: 'durable_host_01',
      resumeToken: created.resumeToken,
    });
    const hostJoinedAgain = (await restoredHost.waitFor(
      (message) => message.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(hostJoinedAgain.mySeat, 3);
    assert.equal(hostJoinedAgain.room.status, 'PLAYING');
    assert.deepEqual(hostJoinedAgain.room.gameState, started.room.gameState);
    assert.ok(hostJoinedAgain.resumeToken);

    restoredGuest = await connectClient(restoredUrl);
    restoredGuest.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'durable_guest_02',
      resumeToken: joinedGuest.resumeToken,
    });
    const guestJoinedAgain = (await restoredGuest.waitFor(
      (message) => message.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(guestJoinedAgain.mySeat, 0);
    assert.equal(guestJoinedAgain.room.status, 'PLAYING');
    assert.equal(guestJoinedAgain.room.seats[3].connected, true);
    assert.equal(guestJoinedAgain.room.seats[0].connected, true);
    assert.deepEqual(guestJoinedAgain.room.gameState, started.room.gameState);
    assert.ok(guestJoinedAgain.resumeToken);

    // Resume tokens rotate after a successful recovery; replaying the pre-restart token is rejected.
    const replay = await connectClient(restoredUrl);
    replay.send({
      type: 'room:join',
      roomCode,
      playerName: 'Old session',
      clientId: 'durable_guest_02',
      resumeToken: joinedGuest.resumeToken,
    });
    const replayRejected = await replay.waitFor((message) =>
      message.type === 'room:error' && message.message.includes('mã khôi phục')
    );
    assert.equal(replayRejected.type, 'room:error');
    await replay.close();
  } finally {
    if (host) await host.close();
    if (guest) await guest.close();
    if (attacker) await attacker.close();
    if (restoredHost) await restoredHost.close();
    if (restoredGuest) await restoredGuest.close();
    await srv.close();
  }
});


test('durable room recovery: restores two independent rooms after server restart', async () => {
  const store = new MemoryRoomStore();
  let srv = await startServer({
    port: 0,
    attachVite: false,
    allowedOrigins: '*',
    roomStore: store,
  });
  const originalHosts: TestClient[] = [];
  let restoredHostA: TestClient | null = null;
  let restoredHostB: TestClient | null = null;

  try {
    const initialWsUrl = `ws://127.0.0.1:${srv.port}/ws`;
    const createRoom = async (playerName: string, clientId: string) => {
      const client = await connectClient(initialWsUrl);
      originalHosts.push(client);
      client.send({
        type: 'room:create',
        playerName,
        diceMode: 'two',
        clientId,
      });
      const joined = (await client.waitFor(
        (message) => message.type === 'room:joined'
      )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
      assert.ok(joined.resumeToken);
      return { client, roomCode: joined.roomCode, resumeToken: joined.resumeToken };
    };

    const roomA = await createRoom('Room A Host', 'multi_room_host_a');
    const roomB = await createRoom('Room B Host', 'multi_room_host_b');
    assert.notEqual(roomA.roomCode, roomB.roomCode);
    assert.equal((await store.loadActive(Date.now())).length, 2);
    assert.ok(store.get(roomA.roomCode));
    assert.ok(store.get(roomB.roomCode));

    // Persist the final disconnect snapshots before simulating a Render restart.
    await Promise.all(originalHosts.map((client) => client.close()));
    originalHosts.length = 0;
    await srv.close();

    srv = await startServer({
      port: 0,
      attachVite: false,
      allowedOrigins: '*',
      roomStore: store,
    });
    const restoredBaseHttp = `http://127.0.0.1:${srv.port}`;
    const restoredWsUrl = `ws://127.0.0.1:${srv.port}/ws`;

    // Both room records must be visible independently after restart.
    const [lookupA, lookupB] = await Promise.all([
      fetch(`${restoredBaseHttp}/api/rooms/${roomA.roomCode}`),
      fetch(`${restoredBaseHttp}/api/rooms/${roomB.roomCode}`),
    ]);
    assert.equal(lookupA.status, 200);
    assert.equal(lookupB.status, 200);
    await Promise.all([lookupA.body?.cancel(), lookupB.body?.cancel()]);

    restoredHostA = await connectClient(restoredWsUrl);
    restoredHostA.send({
      type: 'room:join',
      roomCode: roomA.roomCode,
      playerName: 'Room A Host',
      clientId: 'multi_room_host_a',
      resumeToken: roomA.resumeToken,
    });
    const joinedA = (await restoredHostA.waitFor(
      (message) => message.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(joinedA.roomCode, roomA.roomCode);
    assert.equal(joinedA.mySeat, 3);

    restoredHostB = await connectClient(restoredWsUrl);
    restoredHostB.send({
      type: 'room:join',
      roomCode: roomB.roomCode,
      playerName: 'Room B Host',
      clientId: 'multi_room_host_b',
      resumeToken: roomB.resumeToken,
    });
    const joinedB = (await restoredHostB.waitFor(
      (message) => message.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(joinedB.roomCode, roomB.roomCode);
    assert.equal(joinedB.mySeat, 3);
    assert.notEqual(joinedA.roomCode, joinedB.roomCode);
  } finally {
    await Promise.all(originalHosts.map((client) => client.close()));
    if (restoredHostA) await restoredHostA.close();
    if (restoredHostB) await restoredHostB.close();
    await srv.close();
  }
});

class FailingSaveRoomStore extends MemoryRoomStore {
  failNextSaves = 0;

  override async save(record: PersistedRoomRecord): Promise<void> {
    if (this.failNextSaves > 0) {
      this.failNextSaves -= 1;
      throw new Error('Simulated Firestore write failure');
    }
    await super.save(record);
  }
}

test('reconnect staged commit: Firestore save() failure preserves resume token, active socket, and allows retry', async () => {
  const store = new FailingSaveRoomStore();
  const srv = await startServer({
    port: 0,
    attachVite: false,
    allowedOrigins: '*',
    roomStore: store,
  });
  const baseHttp = `http://127.0.0.1:${srv.port}`;
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;

  let host: TestClient | null = null;
  let guest: TestClient | null = null;
  let guestFailedWs: TestClient | null = null;
  let guestRecoveredWs: TestClient | null = null;
  let guestTakeoverFailWs: TestClient | null = null;
  let replayWs: TestClient | null = null;

  try {
    host = await connectClient(wsUrl);
    host.send({
      type: 'room:create',
      playerName: 'Host',
      diceMode: 'two',
      clientId: 'staged_host_01',
    });
    const created = (await host.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    const roomCode = created.roomCode;

    guest = await connectClient(wsUrl);
    guest.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'staged_guest_02',
    });
    const joinedGuest = (await guest.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(joinedGuest.mySeat, 0);
    assert.ok(joinedGuest.resumeToken);
    const initialToken = joinedGuest.resumeToken;

    host.send({ type: 'room:start' });
    await host.waitFor((m) => m.type === 'room:state' && m.room.status === 'PLAYING');

    // Disconnect guest and capture the persisted token hash before reconnect attempt.
    await guest.close();
    guest = null;
    await host.waitFor((m) => m.type === 'room:state' && m.room.seats[0].connected === false);
    const persistedBeforeFail = store.get(roomCode);
    assert.ok(persistedBeforeFail);
    const initialTokenHash = persistedBeforeFail.resumeTokens['staged_guest_02'];
    assert.match(initialTokenHash, /^[a-f0-9]{64}$/);
    const chatCountBeforeFail = persistedBeforeFail.snapshot.chat.length;

    // 1. Simulate Firestore save() failure during WS reconnect.
    store.failNextSaves = 1;
    guestFailedWs = await connectClient(wsUrl);
    guestFailedWs.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'staged_guest_02',
      resumeToken: initialToken,
    });
    const joinErr = (await guestFailedWs.waitFor((m) => m.type === 'room:error')) as Extract<
      ServerToClientMessage,
      { type: 'room:error' }
    >;
    assert.ok(joinErr.message.includes('Không thể lưu trạng thái phòng'));
    await guestFailedWs.close();
    guestFailedWs = null;

    // Persisted record and in-memory state must remain untouched on failed commit.
    const persistedAfterFail = store.get(roomCode);
    assert.ok(persistedAfterFail);
    assert.equal(persistedAfterFail.resumeTokens['staged_guest_02'], initialTokenHash);
    assert.equal(persistedAfterFail.snapshot.seats[0].connected, false);
    assert.equal(persistedAfterFail.snapshot.chat.length, chatCountBeforeFail);

    // 2. Once Firestore recovers, retrying with the SAME initial token succeeds and rotates it.
    guestRecoveredWs = await connectClient(wsUrl);
    guestRecoveredWs.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'staged_guest_02',
      resumeToken: initialToken,
    });
    const recovered = (await guestRecoveredWs.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(recovered.mySeat, 0);
    assert.equal(recovered.room.status, 'PLAYING');
    assert.equal(recovered.room.seats[0].connected, true);
    assert.ok(recovered.resumeToken);
    assert.notEqual(recovered.resumeToken, initialToken);
    const rotatedToken1 = recovered.resumeToken;

    // Old token must now be rejected after successful commit rotation.
    replayWs = await connectClient(wsUrl);
    replayWs.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'staged_guest_02',
      resumeToken: initialToken,
    });
    const replayErr = (await replayWs.waitFor((m) => m.type === 'room:error')) as Extract<
      ServerToClientMessage,
      { type: 'room:error' }
    >;
    assert.ok(replayErr.message.includes('mã khôi phục'));
    await replayWs.close();
    replayWs = null;

    // 3. Failed takeover over WS must NOT close the already-active socket or invalidate rotatedToken1.
    store.failNextSaves = 1;
    guestTakeoverFailWs = await connectClient(wsUrl);
    guestTakeoverFailWs.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'staged_guest_02',
      resumeToken: rotatedToken1,
    });
    await guestTakeoverFailWs.waitFor((m) => m.type === 'room:error');
    await guestTakeoverFailWs.close();
    guestTakeoverFailWs = null;
    assert.equal(guestRecoveredWs.ws.readyState, WebSocket.OPEN);

    // Verify existing active socket can still send actions/chat cleanly.
    guestRecoveredWs.send({ type: 'chat:send', text: 'Vẫn kết nối!' });
    await host.waitFor(
      (m) => m.type === 'room:state' && m.room.chat.some((c) => c.text === 'Vẫn kết nối!')
    );

    // 4. Retry WS takeover after recovery: succeeds, rotates token, and closes prior WS only after commit.
    const closedPromise = new Promise<void>((resolve) => {
      if (guestRecoveredWs!.ws.readyState === WebSocket.CLOSED) {
        resolve();
        return;
      }
      guestRecoveredWs!.ws.once('close', () => resolve());
    });
    const guestTakeoverOkWs = await connectClient(wsUrl);
    guestTakeoverOkWs.send({
      type: 'room:join',
      roomCode,
      playerName: 'Guest',
      clientId: 'staged_guest_02',
      resumeToken: rotatedToken1,
    });
    const takeoverJoined = (await guestTakeoverOkWs.waitFor(
      (m) => m.type === 'room:joined'
    )) as Extract<ServerToClientMessage, { type: 'room:joined' }>;
    assert.equal(takeoverJoined.mySeat, 0);
    assert.ok(takeoverJoined.resumeToken);
    assert.notEqual(takeoverJoined.resumeToken, rotatedToken1);
    const rotatedToken2 = takeoverJoined.resumeToken;
    await closedPromise;
    const activeHost = host;
    assert.ok(activeHost);
    const msgCountBeforeClose = activeHost.messages.length;
    await guestTakeoverOkWs.close();
    await activeHost.waitFor(
      (m) =>
        activeHost.messages.lastIndexOf(m) >= msgCountBeforeClose &&
        m.type === 'room:state' &&
        m.room.seats[0].connected === false
    );

    // 5. Failed HTTP POST /api/rooms/:code/join preserves rotatedToken2; retry succeeds and rotates it.
    store.failNextSaves = 1;
    const httpFailRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'Guest',
        clientId: 'staged_guest_02',
        resumeToken: rotatedToken2,
      }),
    });
    assert.equal(httpFailRes.status, 503);
    await httpFailRes.body?.cancel();

    const httpOkRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'Guest',
        clientId: 'staged_guest_02',
        resumeToken: rotatedToken2,
      }),
    });
    assert.equal(httpOkRes.status, 200);
    const httpOkJson = (await httpOkRes.json()) as {
      type: string;
      mySeat: number;
      resumeToken?: string;
    };
    assert.equal(httpOkJson.type, 'room:joined');
    assert.equal(httpOkJson.mySeat, 0);
    assert.ok(httpOkJson.resumeToken);
    assert.notEqual(httpOkJson.resumeToken, rotatedToken2);

    const httpReplayRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'Guest',
        clientId: 'staged_guest_02',
        resumeToken: rotatedToken2,
      }),
    });
    assert.equal(httpReplayRes.status, 403);
    await httpReplayRes.body?.cancel();
  } finally {
    if (host) await host.close();
    if (guest) await guest.close();
    if (guestFailedWs) await guestFailedWs.close();
    if (guestRecoveredWs) await guestRecoveredWs.close();
    if (guestTakeoverFailWs) await guestTakeoverFailWs.close();
    if (replayWs) await replayWs.close();
    await srv.close();
  }
});

test('HTTP action and snapshot reject unjoined clients and unauthorized actions without spoofing presence or host', async () => {
  const srv = await startServer({ port: 0, attachVite: false, allowedOrigins: '*' });
  const baseHttp = `http://127.0.0.1:${srv.port}`;

  try {
    // 1. Host creates room over HTTP
    const createRes = await fetch(`${baseHttp}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'RealHost',
        diceMode: 'two',
        clientId: 'real_host_001',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      roomCode: string;
      resumeToken: string;
      room: RoomSnapshot;
    };
    const roomCode = created.roomCode;

    // 2. Unjoined caller with arbitrary clientId cannot create HTTP presence via /action or /snapshot
    const spoofActionRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'fake_attacker_999',
        action: { type: 'game:roll' },
      }),
    });
    assert.equal(spoofActionRes.status, 403);
    await spoofActionRes.body?.cancel();

    const spoofSnapRes = await fetch(
      `${baseHttp}/api/rooms/${roomCode}/snapshot?clientId=fake_attacker_999`
    );
    assert.equal(spoofSnapRes.status, 403);
    await spoofSnapRes.body?.cancel();

    // 3. Impersonating the real host without the private resumeToken is rejected
    const badTokenRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'real_host_001',
        resumeToken: 'wrong-token',
        action: { type: 'room:start' },
      }),
    });
    assert.equal(badTokenRes.status, 403);
    await badTokenRes.body?.cancel();

    // 4. Joined guest gets a valid resumeToken, but unauthorized/invalid actions return 403/400 (no silent no-op 200)
    const joinRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'RealGuest',
        clientId: 'real_guest_002',
      }),
    });
    assert.equal(joinRes.status, 200);
    const joinedGuest = (await joinRes.json()) as {
      resumeToken?: string;
      mySeat: number | null;
    };
    assert.ok(joinedGuest.resumeToken);

    const unauthorizedStart = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'real_guest_002',
        resumeToken: joinedGuest.resumeToken,
        action: { type: 'room:start' },
      }),
    });
    assert.equal(unauthorizedStart.status, 403);
    await unauthorizedStart.body?.cancel();

    const invalidRoll = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'real_guest_002',
        resumeToken: joinedGuest.resumeToken,
        action: { type: 'game:roll' },
      }),
    });
    assert.equal(invalidRoll.status, 409);
    await invalidRoll.body?.cancel();

    const unknownAction = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'real_guest_002',
        resumeToken: joinedGuest.resumeToken,
        action: { type: 'bogus:noop' },
      }),
    });
    assert.equal(unknownAction.status, 400);
    await unknownAction.body?.cancel();

    // 5. Real host leaves; hostClientId moves only to the real confirmed guest (never to fake_attacker_999)
    const leaveRes = await fetch(`${baseHttp}/api/rooms/${roomCode}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: 'real_host_001',
        resumeToken: created.resumeToken,
        action: { type: 'room:leave' },
      }),
    });
    assert.equal(leaveRes.status, 200);
    const leaveData = (await leaveRes.json()) as { room: RoomSnapshot };
    assert.equal(leaveData.room.hostClientId, 'real_guest_002');
  } finally {
    await srv.close();
  }
});

test('idempotent room:create deduplicates HTTP retries and WS-to-HTTP fallback without creating duplicate rooms', async () => {
  const srv = await startServer({ port: 0, attachVite: false, allowedOrigins: '*' });
  const baseHttp = `http://127.0.0.1:${srv.port}`;
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
  let wsClient: TestClient | null = null;

  try {
    // 1. Retrying POST /api/rooms with the same clientId + requestId returns the same room
    const firstRes = await fetch(`${baseHttp}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'WakeHost',
        diceMode: 'two',
        clientId: 'wake_client_01',
        requestId: 'req_cold_start_001',
      }),
    });
    assert.equal(firstRes.status, 201);
    const firstJson = (await firstRes.json()) as {
      roomCode: string;
      resumeToken: string;
      clientId: string;
    };

    const retryRes = await fetch(`${baseHttp}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'WakeHost',
        diceMode: 'two',
        clientId: 'wake_client_01',
        requestId: 'req_cold_start_001',
      }),
    });
    assert.equal(retryRes.status, 200);
    const retryJson = (await retryRes.json()) as {
      roomCode: string;
      resumeToken: string;
      clientId: string;
    };
    assert.equal(retryJson.roomCode, firstJson.roomCode);
    assert.equal(retryJson.resumeToken, firstJson.resumeToken);
    assert.equal(retryJson.clientId, 'wake_client_01');

    // 2. WS room:create followed by HTTP fallback with the same clientId + requestId reuses the WS room
    wsClient = await connectClient(wsUrl);
    wsClient.send({
      type: 'room:create',
      playerName: 'WsWakeHost',
      diceMode: 'one',
      clientId: 'wake_ws_client_02',
      requestId: 'req_cold_start_002',
    });
    const wsJoined = (await wsClient.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;

    const fallbackHttpRes = await fetch(`${baseHttp}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'WsWakeHost',
        diceMode: 'one',
        clientId: 'wake_ws_client_02',
        requestId: 'req_cold_start_002',
      }),
    });
    assert.equal(fallbackHttpRes.status, 200);
    const fallbackJson = (await fallbackHttpRes.json()) as {
      roomCode: string;
      resumeToken: string;
    };
    assert.equal(fallbackJson.roomCode, wsJoined.roomCode);
    assert.equal(fallbackJson.resumeToken, wsJoined.resumeToken);

    // 3. A distinct requestId creates a genuinely separate room
    const distinctRes = await fetch(`${baseHttp}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName: 'WakeHost',
        diceMode: 'two',
        clientId: 'wake_client_01',
        requestId: 'req_cold_start_003',
      }),
    });
    assert.equal(distinctRes.status, 201);
    const distinctJson = (await distinctRes.json()) as { roomCode: string };
    assert.notEqual(distinctJson.roomCode, firstJson.roomCode);
    assert.notEqual(distinctJson.roomCode, wsJoined.roomCode);

    const healthRes = await fetch(`${baseHttp}/api/health`);
    const healthJson = (await healthRes.json()) as { activeRooms: number };
    assert.equal(healthJson.activeRooms, 3);
  } finally {
    if (wsClient) await wsClient.close();
    await srv.close();
  }
});





test('invalid optional WebSocket auth ticket falls back to guest without blocking room creation', async () => {
  const srv = await startServer({ port: 0, attachVite: false, allowedOrigins: '*' });
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
  const client = await connectClient(wsUrl);

  try {
    // Simulate a ticket lost during a Render restart, expired, or bound to a
    // different client IP. The socket must remain usable as a guest.
    client.send({ type: 'auth:ticket', ticket: 'invalid-or-expired-ticket' });
    client.send({
      type: 'room:create',
      playerName: 'Guest',
      diceMode: 'two',
      clientId: 'guest_ticket_fallback_01',
    });

    const joined = (await client.waitFor((msg) => msg.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;

    assert.equal(joined.mySeat, 3);
    assert.equal(joined.room.seats[3].name, 'Guest');
    assert.equal(client.ws.readyState, WebSocket.OPEN);
    assert.equal(
      client.messages.some(
        (msg) => msg.type === 'room:error' && msg.message.includes('Vé xác thực')
      ),
      false
    );
  } finally {
    await client.close();
    await srv.close();
  }
});
