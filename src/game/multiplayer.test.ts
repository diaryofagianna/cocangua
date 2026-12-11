import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../../server.ts';
import { getLegalMoves } from './rules.ts';
import type { ClientToServerMessage, RoomSnapshot, ServerToClientMessage } from './protocol.ts';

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
    assert.equal(roomCode.length, 6);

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
    assert.match(joinedB.resumeToken ?? '', /^[a-f0-9]{64}$/);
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

    // 6. Host starts the match and rolls dice; verify state syncs to Client B
    clientA.send({ type: 'room:start' });
    const startedOnB = (await clientB.waitFor(
      (m) => m.type === 'room:state' && m.room.status === 'PLAYING' && m.room.gameState !== null
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    assert.equal(startedOnB.room.gameState?.currentSeat, 3);
    assert.equal(startedOnB.room.gameState?.phase, 'ROLL');

    clientA.send({ type: 'game:roll' });
    const rolledOnB = (await clientB.waitFor(
      (m) => m.type === 'room:state' && m.event === 'rolled'
    )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
    let latestRoom: RoomSnapshot = rolledOnB.room;
    assert.ok(latestRoom.gameState);
    assert.equal(latestRoom.gameState.lastDice.length, latestRoom.gameState.diceMode === 'one' ? 1 : 2);
    assert.ok(latestRoom.gameState.lastDice.every((die) => Number.isInteger(die) && die >= 1 && die <= 6));

    if (latestRoom.gameState.phase === 'MOVE') {
      const moves = getLegalMoves(latestRoom.gameState);
      assert.ok(moves.length > 0);
      clientA.send({ type: 'game:move', move: moves[0] });
      const movedOnB = (await clientB.waitFor(
        (m) =>
          m.type === 'room:state' &&
          (m.event === 'moved' || m.event === 'kicked' || m.event === 'won')
      )) as Extract<ServerToClientMessage, { type: 'room:state' }>;
      latestRoom = movedOnB.room;
      assert.ok(latestRoom.gameState);
    }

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

    // 2. /api/health serves Railway internal checks (no Origin) and echoes CORS for GitHub Pages only
    const probeHealth = await fetch(`${baseHttp}/api/health`);
    assert.equal(probeHealth.status, 200);
    assert.equal(probeHealth.headers.get('access-control-allow-origin'), null);

    const ghpHealth = await fetch(`${baseHttp}/api/health`, {
      headers: { Origin: githubPagesOrigin },
    });
    assert.equal(ghpHealth.status, 200);
    assert.equal(ghpHealth.headers.get('access-control-allow-origin'), githubPagesOrigin);

    const badHealth = await fetch(`${baseHttp}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(badHealth.headers.get('access-control-allow-origin'), null);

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

    clientB = await connectClient(wsUrl, githubPagesOrigin);
    clientB.send({
      type: 'room:join',
      roomCode,
      playerName: 'GuestGHP',
      clientId: 'ghp_guest_002',
    });
    await clientB.waitFor((m) => m.type === 'room:joined');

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
    assert.match(restored.resumeToken ?? '', /^[a-f0-9]{64}$/);
    assert.notEqual(restored.resumeToken, created.resumeToken);
    assert.ok(restored.room.gameState);
  } finally {
    if (clientA) await clientA.close();
    if (clientB) await clientB.close();
    if (clientARestored) await clientARestored.close();
    await srv.close();
  }
});



test('multiplayer security: public client IDs cannot resume seats without the private token; reconnect supersedes old sockets', async () => {
  const srv = await startServer({ port: 0, attachVite: false });
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
  const host = await connectClient(wsUrl);
  let intruder: TestClient | null = null;
  let resumedHost: TestClient | null = null;
  let replay: TestClient | null = null;

  try {
    host.send({
      type: 'room:create',
      playerName: 'Host',
      diceMode: 'two',
      clientId: 'public_host_id',
    });
    const created = (await host.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.match(created.resumeToken ?? '', /^[a-f0-9]{64}$/);
    assert.equal('resumeToken' in created.room, false);

    intruder = await connectClient(wsUrl);
    intruder.send({
      type: 'room:join',
      roomCode: created.roomCode,
      playerName: 'Impersonator',
      clientId: 'public_host_id',
    });
    const deniedWithoutToken = await intruder.waitFor((m) => m.type === 'room:error');
    assert.match((deniedWithoutToken as Extract<ServerToClientMessage, { type: 'room:error' }>).message, /khôi phục phiên/i);

    intruder.send({
      type: 'room:join',
      roomCode: created.roomCode,
      playerName: 'Impersonator',
      clientId: 'public_host_id',
      resumeToken: '0'.repeat(64),
    });
    const deniedWithWrongToken = await intruder.waitFor(
      (m) => m.type === 'room:error' && m !== deniedWithoutToken
    );
    assert.match((deniedWithWrongToken as Extract<ServerToClientMessage, { type: 'room:error' }>).message, /khôi phục phiên/i);

    // A new client ID may join normally and receives its own private recovery token.
    intruder.send({
      type: 'room:join',
      roomCode: created.roomCode,
      playerName: 'Binh',
      clientId: 'new_player_id',
    });
    const joinedIntruder = (await intruder.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(joinedIntruder.mySeat, 0);
    assert.match(joinedIntruder.resumeToken ?? '', /^[a-f0-9]{64}$/);

    // The actual owner can resume with the private token; the earlier socket is closed.
    resumedHost = await connectClient(wsUrl);
    resumedHost.send({
      type: 'room:join',
      roomCode: created.roomCode,
      playerName: 'Host',
      clientId: 'public_host_id',
      resumeToken: created.resumeToken,
    });
    const resumed = (await resumedHost.waitFor((m) => m.type === 'room:joined')) as Extract<
      ServerToClientMessage,
      { type: 'room:joined' }
    >;
    assert.equal(resumed.mySeat, 3);
    assert.match(resumed.resumeToken ?? '', /^[a-f0-9]{64}$/);
    assert.notEqual(resumed.resumeToken, created.resumeToken);
    assert.equal('resumeToken' in resumed.room, false);
    assert.equal(resumed.room.hostClientId, 'public_host_id');
    assert.equal(resumed.room.seats[3].connected, true);

    await new Promise<void>((resolve) => {
      if (host.ws.readyState === WebSocket.CLOSED) {
        resolve();
        return;
      }
      host.ws.once('close', () => resolve());
    });
    assert.equal(host.ws.readyState, WebSocket.CLOSED);

    replay = await connectClient(wsUrl);
    replay.send({
      type: 'room:join',
      roomCode: created.roomCode,
      playerName: 'Replay',
      clientId: 'public_host_id',
      resumeToken: created.resumeToken,
    });
    const replayDenied = await replay.waitFor((m) => m.type === 'room:error');
    assert.match((replayDenied as Extract<ServerToClientMessage, { type: 'room:error' }>).message, /khôi phục phiên/i);

    resumedHost.send({ type: 'room:start' });
    const started = await resumedHost.waitFor(
      (m) => m.type === 'room:state' && m.room.status === 'PLAYING'
    );
    assert.equal((started as Extract<ServerToClientMessage, { type: 'room:state' }>).room.seats[3].connected, true);
  } finally {
    await host.close();
    if (intruder) await intruder.close();
    if (resumedHost) await resumedHost.close();
    if (replay) await replay.close();
    await srv.close();
  }
});
