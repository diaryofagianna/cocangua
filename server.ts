import express from 'express';
import { Buffer } from 'node:buffer';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { CLOCKWISE_SEATS, SEAT_THEMES, type SeatIndex } from './src/game/boardGeometry.ts';
import { DEFAULT_SEAT_CHARACTERS, isCharacterId, type CharacterId } from './src/game/characters.ts';
import {
  applyMove,
  applyRoll,
  chooseBotMove,
  createInitialGameState,
  resolveNoMoves,
  type DiceMode,
  type GameState,
  type PlayerConfig,
  type SeatControl,
} from './src/game/rules.ts';
import type {
  ChatMessage,
  ClientToServerMessage,
  RoomSeatInfo,
  RoomSnapshot,
  ServerToClientMessage,
} from './src/game/protocol.ts';
import { getFirebaseAdminServices } from './src/server/firebaseAdmin.ts';
import { createRankedBackend, type RankedBackend, type RankedParticipant, type VerifiedIdentity } from './src/server/rankedService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ServerRoom {
  roomCode: string;
  hostClientId: string;
  status: 'LOBBY' | 'PLAYING';
  diceMode: DiceMode;
  seats: Record<SeatIndex, RoomSeatInfo>;
  gameState: GameState | null;
  chat: ChatMessage[];
  clients: Map<string, WebSocket>;
  timer: NodeJS.Timeout | null;
  updatedAt: number;
  /** Private bearer tokens used only to resume an occupied seat. Never serialized in room snapshots. */
  resumeTokens: Map<string, string>;
  clientUids: Map<string, string | null>;
  seatUids: Record<SeatIndex, string | null>;
  rankedMatchId: string | null;
  rankedSeq: number;
  rankedLastHash: string | null;
  /** Prevent overlapping ranked operations across a reconnect/new socket. */
  rankedOperationInFlight: boolean;
}

type AliveWebSocket = WebSocket & { isAlive?: boolean };

const rooms = new Map<string, ServerRoom>();
const MAX_ACTIVE_ROOMS = 500;
const MAX_MESSAGES_PER_SECOND = 40;

function isSeatIndex(val: unknown): val is SeatIndex {
  return val === 0 || val === 1 || val === 2 || val === 3;
}

function isSeatControl(val: unknown): val is SeatControl {
  return val === 'human' || val === 'bot' || val === 'off';
}

function sanitizeClientId(raw: unknown): string {
  if (typeof raw !== 'string') return `c_${randomBytes(16).toString('hex')}`;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
  return cleaned.length >= 3 ? cleaned : `c_${randomBytes(16).toString('hex')}`;
}

function createResumeToken(): string {
  return randomBytes(32).toString('hex');
}

function hasValidResumeToken(expected: string | undefined, supplied: unknown): boolean {
  if (!expected || typeof supplied !== 'string') return false;
  const expectedBytes = Buffer.from(expected, 'utf8');
  const suppliedBytes = Buffer.from(supplied, 'utf8');
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

function rollSecureServerDice(diceMode: DiceMode): number[] {
  const count = diceMode === 'one' ? 1 : 2;
  return Array.from({ length: count }, () => randomInt(1, 7));
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned || fallback;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => chars[randomInt(0, chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function sendToSocket(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function toSnapshot(room: ServerRoom): RoomSnapshot {
  return {
    roomCode: room.roomCode,
    hostClientId: room.hostClientId,
    status: room.status,
    diceMode: room.diceMode,
    seats: room.seats,
    gameState: room.gameState,
    chat: room.chat.slice(-24),
  };
}

function broadcastRoom(
  room: ServerRoom,
  event?: 'rolled' | 'moved' | 'kicked' | 'won' | 'chat'
): void {
  room.updatedAt = Date.now();
  const payload: ServerToClientMessage = {
    type: 'room:state',
    room: toSnapshot(room),
    event,
  };
  for (const ws of room.clients.values()) {
    sendToSocket(ws, payload);
  }
}

function findSeatByClientId(room: ServerRoom, clientId: string): SeatIndex | null {
  for (const seat of CLOCKWISE_SEATS) {
    if (room.seats[seat].occupantClientId === clientId) {
      return seat;
    }
  }
  return null;
}

function clearRoomTimer(room: ServerRoom): void {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
}

function reassignHostIfNeeded(room: ServerRoom): void {
  const hostWs = room.clients.get(room.hostClientId);
  if (hostWs && hostWs.readyState === WebSocket.OPEN) return;

  for (const seat of CLOCKWISE_SEATS) {
    const cid = room.seats[seat].occupantClientId;
    if (cid && cid !== room.hostClientId) {
      const candidateWs = room.clients.get(cid);
      if (candidateWs && candidateWs.readyState === WebSocket.OPEN) {
        room.hostClientId = cid;
        return;
      }
    }
  }
  for (const [cid, ws] of room.clients.entries()) {
    if (ws.readyState === WebSocket.OPEN) {
      room.hostClientId = cid;
      return;
    }
  }
}

function scheduleServerAutomation(room: ServerRoom, rankedBackend: RankedBackend | null = null): void {
  clearRoomTimer(room);
  if (room.status !== 'PLAYING' || !room.gameState) return;
  const gs = room.gameState;
  if (gs.phase === 'GAME_OVER') return;

  if (gs.phase === 'NO_MOVES') {
    room.timer = setTimeout(async () => {
      if (!room.gameState || room.status !== 'PLAYING') return;
      const currentState = room.gameState;
      const nextState = resolveNoMoves(currentState);
      if (room.rankedMatchId && rankedBackend) {
        const actorUid = room.seatUids[currentState.currentSeat];
        if (!actorUid) {
          await rankedBackend.abortMatch(room.rankedMatchId, 'ranked participant identity missing during automatic turn resolution').catch(() => undefined);
          room.rankedMatchId = null;
        } else {
          try {
            const appended = await rankedBackend.appendEvent({
              matchId: room.rankedMatchId,
              commandId: `server-no-moves-${randomBytes(16).toString('hex')}`,
              actorUid,
              actorSeat: currentState.currentSeat,
              expectedSeq: room.rankedSeq,
              event: { kind: 'resolve_no_moves' },
              resultingState: nextState,
            });
            room.rankedSeq = Math.max(room.rankedSeq, appended.seq);
            room.rankedLastHash = appended.eventHash;
          } catch {
            await rankedBackend.abortMatch(room.rankedMatchId, 'ranked event persistence failed').catch(() => undefined);
            room.rankedMatchId = null;
          }
        }
      }
      room.gameState = nextState;
      broadcastRoom(room);
      scheduleServerAutomation(room, rankedBackend);
    }, 950);
    return;
  }

  const currentPlayer = gs.players[gs.currentSeat];
  const seatInfo = room.seats[gs.currentSeat];
  const isDisconnectedHuman =
    currentPlayer.control === 'human' &&
    Boolean(seatInfo.occupantClientId) &&
    !seatInfo.connected;

  // Bot plays immediately; disconnected human gets a 14s reconnect grace window before auto-move
  if (currentPlayer.control === 'bot' || isDisconnectedHuman) {
    const delay = isDisconnectedHuman ? 14000 : gs.phase === 'ROLL' ? 650 : 700;
    if (gs.phase === 'ROLL') {
      room.timer = setTimeout(() => {
        if (!room.gameState || room.status !== 'PLAYING') return;
        const dice = rollSecureServerDice(room.gameState.diceMode);
        room.gameState = applyRoll(room.gameState, dice);
        broadcastRoom(room, 'rolled');
        scheduleServerAutomation(room, rankedBackend);
      }, delay);
    } else if (gs.phase === 'MOVE') {
      room.timer = setTimeout(() => {
        if (!room.gameState || room.status !== 'PLAYING') return;
        const move = chooseBotMove(room.gameState);
        if (!move) {
          room.gameState = resolveNoMoves({ ...room.gameState, phase: 'NO_MOVES' });
          broadcastRoom(room);
        } else {
          const hadKick = Boolean(move.kicks);
          room.gameState = applyMove(room.gameState, move);
          const ev = room.gameState.winner !== null ? 'won' : hadKick ? 'kicked' : 'moved';
          broadcastRoom(room, ev);
        }
        scheduleServerAutomation(room, rankedBackend);
      }, delay);
    }
  }
}

function createInitialRoomSeats(
  hostClientId: string,
  hostName: string,
  seatCharacters?: Record<SeatIndex, CharacterId>
): Record<SeatIndex, RoomSeatInfo> {
  const pickChar = (s: SeatIndex): CharacterId =>
    seatCharacters && isCharacterId(seatCharacters[s])
      ? seatCharacters[s]
      : DEFAULT_SEAT_CHARACTERS[s];
  return {
    3: {
      seat: 3,
      control: 'human',
      name: hostName || 'Chủ phòng',
      character: pickChar(3),
      occupantClientId: hostClientId,
      connected: true,
    },
    0: {
      seat: 0,
      control: 'human',
      name: `Chờ bạn (${SEAT_THEMES[0].name})`,
      character: pickChar(0),
      occupantClientId: null,
      connected: false,
    },
    1: {
      seat: 1,
      control: 'bot',
      name: `Máy ${SEAT_THEMES[1].name}`,
      character: pickChar(1),
      occupantClientId: null,
      connected: false,
    },
    2: {
      seat: 2,
      control: 'bot',
      name: `Máy ${SEAT_THEMES[2].name}`,
      character: pickChar(2),
      occupantClientId: null,
      connected: false,
    },
  };
}

function buildPlayersForRoom(seats: Record<SeatIndex, RoomSeatInfo>): Record<SeatIndex, PlayerConfig> {
  const players = {} as Record<SeatIndex, PlayerConfig>;
  for (const s of CLOCKWISE_SEATS) {
    const info = seats[s];
    // Unoccupied human seats automatically become bots when game starts
    const effectiveControl: SeatControl =
      info.control === 'human' && !info.occupantClientId ? 'bot' : info.control;
    players[s] = {
      seat: s,
      name:
        effectiveControl === 'bot' && info.control === 'human'
          ? `Máy ${SEAT_THEMES[s].name}`
          : info.name,
      control: effectiveControl,
      character: isCharacterId(info.character) ? info.character : DEFAULT_SEAT_CHARACTERS[s],
      botDifficulty: 'smart',
    };
  }
  return players;
}

// Periodically clean up empty stale rooms (> 2 hours idle)
const roomCleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.clients.size === 0 && now - room.updatedAt > 2 * 60 * 60 * 1000) {
      clearRoomTimer(room);
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000);

function normalizeOrigin(raw: string | string[] | undefined): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== 'string') return '';
  const trimmed = first.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

function parseOriginList(raw: string | undefined): string[] {
  if (!raw) return [];
  const entries = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (entries.includes('*')) return [];
  return entries.map((entry) => normalizeOrigin(entry)).filter(Boolean);
}

export interface StartServerOptions {
  port?: number;
  attachVite?: boolean;
  allowedOrigins?: string | string[];
  rankedBackend?: RankedBackend | null;
}

export async function startServer(options: StartServerOptions = {}) {
  const rankedBackend =
    options.rankedBackend !== undefined
      ? options.rankedBackend
      : process.env.FIREBASE_ADMIN_ENABLED === 'true'
        ? (() => {
            const services = getFirebaseAdminServices();
            return createRankedBackend({
              ...services,
              requireAppCheck: process.env.FIREBASE_APP_CHECK_REQUIRED === 'true',
            });
          })()
        : null;
  const rankedMatchesEnabled = process.env.RANKED_MATCHES_ENABLED === 'true';
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
  });

  const rawAllowedOrigins = Array.isArray(options.allowedOrigins)
    ? options.allowedOrigins.join(',')
    : options.allowedOrigins;
  const wsAllowedOrigins = parseOriginList(
    rawAllowedOrigins ?? process.env.WEBSOCKET_ALLOWED_ORIGINS
  );
  const apiCorsOrigins = parseOriginList(
    process.env.CORS_ORIGIN?.trim() || rawAllowedOrigins || process.env.WEBSOCKET_ALLOWED_ORIGINS
  );

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (wsAllowedOrigins.length > 0) {
      const reqOrigin = normalizeOrigin(req.headers.origin);
      if (!reqOrigin || !wsAllowedOrigins.includes(reqOrigin)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  app.set('trust proxy', true);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use('/api', (req, res, next) => {
    const reqOrigin = normalizeOrigin(req.headers.origin);
    if (apiCorsOrigins.length === 0) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (reqOrigin && apiCorsOrigins.includes(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin as string);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Firebase-AppCheck');
    if (req.method === 'OPTIONS') {
      if (apiCorsOrigins.length > 0 && (!reqOrigin || !apiCorsOrigins.includes(reqOrigin))) {
        res.status(403).end();
        return;
      }
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      activeRooms: rooms.size,
      firebaseAdminConfigured: rankedBackend !== null,
      rankedMatchesEnabled,
    });
  });

  app.post('/api/ws-ticket', async (req, res) => {
    if (!rankedBackend) {
      res.status(503).json({ error: 'Authenticated multiplayer is not configured.' });
      return;
    }
    const authorization = req.headers.authorization ?? '';
    const tokenMatch = /^Bearer\s+(.+)$/i.exec(authorization);
    if (!tokenMatch) {
      res.status(401).json({ error: 'Firebase ID token required.' });
      return;
    }
    try {
      const appCheckToken =
        typeof req.headers['x-firebase-appcheck'] === 'string'
          ? req.headers['x-firebase-appcheck']
          : undefined;
      const identity = await rankedBackend.verifyIdentity(tokenMatch[1], appCheckToken);
      const ticket = rankedBackend.issueWsTicket(identity);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ ticket, expiresInSeconds: 60 });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.toLowerCase().includes('rate limit') || message.toLowerCase().includes('capacity')) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({ error: 'WebSocket ticket rate limit reached.' });
        return;
      }
      res.status(401).json({ error: 'Firebase identity could not be verified.' });
    }
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    const playersCount = CLOCKWISE_SEATS.filter((s) => room.seats[s].occupantClientId !== null).length;
    const openSeats = CLOCKWISE_SEATS.filter(
      (s) => room.seats[s].control !== 'off' && room.seats[s].occupantClientId === null
    ).length;
    res.json({
      exists: true,
      status: room.status,
      diceMode: room.diceMode,
      playersCount,
      openSeats,
    });
  });

  // WebSocket heartbeat to detect dropped mobile connections cleanly
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      const ws = client as AliveWebSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        return;
      }
      ws.isAlive = false;
      ws.ping();
    });
  }, 20000);

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let activeRoomCode: string | null = null;
    let activeClientId: string | null = null;
    let lastChatAt = 0;
    let messageWindowStartedAt = Date.now();
    let messagesInWindow = 0;
    let authenticatedIdentity: VerifiedIdentity | null = null;
    let firstFrameConsumed = false;

    // Preserve frame order on one socket. Keep the rate limit outside the queue
    // so an attacker cannot accumulate an unbounded backlog while a write awaits.
    let inboundMessageQueue: Promise<void> = Promise.resolve();
    ws.on('message', (raw) => {
      const receivedAt = Date.now();
      if (receivedAt - messageWindowStartedAt >= 1000) {
        messageWindowStartedAt = receivedAt;
        messagesInWindow = 0;
      }
      messagesInWindow += 1;
      if (messagesInWindow > MAX_MESSAGES_PER_SECOND) {
        ws.close(1008, 'Message rate limit exceeded');
        return;
      }

      inboundMessageQueue = inboundMessageQueue.then(async () => {
      if (ws.readyState !== WebSocket.OPEN) return;
      let msg: ClientToServerMessage;
      try {
        const parsed = JSON.parse(String(raw)) as unknown;
        if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
          sendToSocket(ws, { type: 'room:error', message: 'Dữ liệu không hợp lệ.' });
          return;
        }
        msg = parsed as ClientToServerMessage;
      } catch {
        sendToSocket(ws, { type: 'room:error', message: 'Dữ liệu không hợp lệ.' });
        return;
      }

      if (msg.type === 'auth:ticket') {
        if (firstFrameConsumed || activeRoomCode || !rankedBackend) {
          ws.close(1008, 'Authentication ticket must be the first frame');
          return;
        }
        firstFrameConsumed = true;
        const identity = rankedBackend.consumeWsTicket(msg.ticket);
        if (!identity) {
          ws.close(1008, 'Invalid or expired authentication ticket');
          return;
        }
        authenticatedIdentity = identity;
        return;
      }
      firstFrameConsumed = true;

      if (msg.type === 'room:create') {
        if (activeRoomCode) {
          sendToSocket(ws, { type: 'room:error', message: 'Kết nối này đã tham gia một phòng.' });
          return;
        }
        if (rooms.size >= MAX_ACTIVE_ROOMS) {
          sendToSocket(ws, { type: 'room:error', message: 'Máy chủ hiện đã đạt giới hạn số phòng. Vui lòng thử lại sau.' });
          return;
        }
        const cleanName = sanitizeName(msg.playerName, 'Người chơi');
        const clientId = sanitizeClientId(msg.clientId);
        const roomCode = generateRoomCode();
        const resumeToken = createResumeToken();

        const room: ServerRoom = {
          roomCode,
          hostClientId: clientId,
          status: 'LOBBY',
          diceMode: msg.diceMode === 'one' ? 'one' : 'two',
          seats: createInitialRoomSeats(clientId, cleanName, msg.seatCharacters),
          gameState: null,
          chat: [
            {
              id: `sys_${Date.now()}`,
              seat: null,
              sender: 'Hệ thống',
              text: `${cleanName} đã mở phòng ${roomCode}. Gửi mã phòng cho bạn bè để cùng chơi!`,
              timestamp: Date.now(),
            },
          ],
          clients: new Map([[clientId, ws]]),
          resumeTokens: new Map([[clientId, resumeToken]]),
          clientUids: new Map([[clientId, authenticatedIdentity?.uid ?? null]]),
          seatUids: { 0: null, 1: null, 2: null, 3: authenticatedIdentity?.uid ?? null },
          rankedMatchId: null,
          rankedSeq: 0,
          rankedLastHash: null,
          rankedOperationInFlight: false,
          timer: null,
          updatedAt: Date.now(),
        };

        rooms.set(roomCode, room);
        activeRoomCode = roomCode;
        activeClientId = clientId;

        sendToSocket(ws, {
          type: 'room:joined',
          roomCode,
          clientId,
          mySeat: 3,
          resumeToken,
          room: toSnapshot(room),
        });
        return;
      }

      if (msg.type === 'room:join') {
        if (activeRoomCode) {
          sendToSocket(ws, { type: 'room:error', message: 'Kết nối này đã tham gia một phòng.' });
          return;
        }
        const code = (typeof msg.roomCode === 'string' ? msg.roomCode : '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) {
          sendToSocket(ws, {
            type: 'room:error',
            message: `Không tìm thấy phòng "${code}". Vui lòng kiểm tra lại mã phòng.`,
          });
          return;
        }

        const cleanName = sanitizeName(msg.playerName, 'Bạn mới');
        const clientId = sanitizeClientId(msg.clientId);
        const existingSeat = findSeatByClientId(room, clientId);
        const expectedResumeToken = existingSeat === null ? undefined : room.resumeTokens.get(clientId);
        if (existingSeat !== null && !hasValidResumeToken(expectedResumeToken, msg.resumeToken)) {
          sendToSocket(ws, { type: 'room:error', message: `Không thể khôi phục phiên trong phòng ${code}. Mã khôi phục không hợp lệ.` });
          return;
        }
        if (existingSeat !== null && room.seatUids[existingSeat] &&
            room.seatUids[existingSeat] !== authenticatedIdentity?.uid) {
          sendToSocket(ws, { type: 'room:error', message: 'Tài khoản không khớp với người chơi đã giữ chỗ này.' });
          return;
        }
        const previousSocket = room.clients.get(clientId);
        room.clients.set(clientId, ws);
        room.clientUids.set(clientId, authenticatedIdentity?.uid ?? null);
        activeRoomCode = code;
        activeClientId = clientId;
        if (previousSocket && previousSocket !== ws) previousSocket.close(4001, 'Session resumed on another connection');

        // Reconnect existing seat only with the private resume token
        let mySeat = existingSeat;
        let resumeToken: string | null = null;
        if (mySeat !== null) {
          room.seatUids[mySeat] = room.seatUids[mySeat] ?? authenticatedIdentity?.uid ?? null;
          resumeToken = createResumeToken();
          room.resumeTokens.set(clientId, resumeToken);
          room.seats[mySeat].connected = true;
          room.seats[mySeat].name = cleanName;
          if (room.gameState) {
            room.gameState.players[mySeat].control = 'human';
            room.gameState.players[mySeat].name = cleanName;
            // Cancel grace-window bot takeover if it was waiting on this player
            if (room.gameState.currentSeat === mySeat && room.gameState.phase !== 'NO_MOVES') {
              clearRoomTimer(room);
            }
          }
        } else if (room.status === 'LOBBY') {
          // Find open human seat first, else convert a bot seat
          const openHuman = CLOCKWISE_SEATS.find(
            (s) => room.seats[s].control === 'human' && !room.seats[s].occupantClientId
          );
          const fallbackBot = CLOCKWISE_SEATS.find(
            (s) => room.seats[s].control === 'bot' && !room.seats[s].occupantClientId
          );
          const chosen = openHuman ?? fallbackBot ?? null;
          if (chosen !== null) {
            room.seats[chosen] = {
              seat: chosen,
              control: 'human',
              name: cleanName,
              character: room.seats[chosen].character ?? DEFAULT_SEAT_CHARACTERS[chosen],
              occupantClientId: clientId,
              connected: true,
            };
            mySeat = chosen;
            resumeToken = createResumeToken();
            room.resumeTokens.set(clientId, resumeToken);
            room.seatUids[chosen] = authenticatedIdentity?.uid ?? null;
          }
        }

        reassignHostIfNeeded(room);

        room.chat.push({
          id: `join_${Date.now()}_${Math.random()}`,
          seat: mySeat,
          sender: cleanName,
          text:
            mySeat !== null
              ? `${cleanName} đã vào bàn (${SEAT_THEMES[mySeat].name}).`
              : `${cleanName} đang xem trận đấu.`,
          timestamp: Date.now(),
        });
        room.chat = room.chat.slice(-40);

        sendToSocket(ws, {
          type: 'room:joined',
          roomCode: code,
          clientId,
          mySeat,
          ...(resumeToken ? { resumeToken } : {}),
          room: toSnapshot(room),
        });
        broadcastRoom(room, 'chat');
        return;
      }

      if (!activeRoomCode || !activeClientId) {
        sendToSocket(ws, { type: 'room:error', message: 'Bạn chưa tham gia phòng nào.' });
        return;
      }
      const room = rooms.get(activeRoomCode);
      if (!room) {
        sendToSocket(ws, { type: 'room:error', message: 'Phòng không còn tồn tại.' });
        return;
      }
      if (room.clients.get(activeClientId) !== ws) {
        sendToSocket(ws, { type: 'room:error', message: 'Phiên kết nối này đã được thay thế.' });
        ws.close(4001, 'Session replaced');
        return;
      }
      if (room.rankedOperationInFlight) {
        sendToSocket(ws, { type: 'room:error', message: 'Máy chủ đang ghi nhận thao tác ranked trước đó. Vui lòng thử lại sau khi trạng thái được cập nhật.' });
        return;
      }

      if (msg.type === 'room:leave') {
        const seat = findSeatByClientId(room, activeClientId);
        if (seat !== null) {
          room.seats[seat].occupantClientId = null;
          room.seats[seat].connected = false;
          if (room.status === 'LOBBY') {
            room.seats[seat].name = `Chờ bạn (${SEAT_THEMES[seat].name})`;
          } else if (room.gameState) {
            room.gameState.players[seat].control = 'bot';
            room.gameState.players[seat].name = `Máy (${SEAT_THEMES[seat].name})`;
            scheduleServerAutomation(room, rankedBackend);
          }
        }
        if (seat !== null && room.rankedMatchId && rankedBackend) {
          await rankedBackend.abortMatch(room.rankedMatchId, 'ranked participant left the room').catch(() => undefined);
          room.rankedMatchId = null;
        }
        room.clients.delete(activeClientId);
        room.clientUids.delete(activeClientId);
        if (seat !== null) room.seatUids[seat] = null;
        room.resumeTokens.delete(activeClientId);
        if (room.hostClientId === activeClientId) {
          reassignHostIfNeeded(room);
        }
        broadcastRoom(room);
        activeRoomCode = null;
        return;
      }

      if (msg.type === 'room:claim_seat' && room.status === 'LOBBY') {
        if (!isSeatIndex(msg.targetSeat)) return;
        const target = room.seats[msg.targetSeat];
        if (!target || target.occupantClientId !== null || target.control === 'off') return;
        const oldSeat = findSeatByClientId(room, activeClientId);
        const myName = oldSeat !== null ? room.seats[oldSeat].name : 'Người chơi';
        if (oldSeat !== null) {
          room.seats[oldSeat] = {
            seat: oldSeat,
            control: 'human',
            name: `Chờ bạn (${SEAT_THEMES[oldSeat].name})`,
            character: room.seats[oldSeat].character ?? DEFAULT_SEAT_CHARACTERS[oldSeat],
            occupantClientId: null,
            connected: false,
          };
        }
        if (oldSeat !== null) room.seatUids[oldSeat] = null;
        room.seatUids[msg.targetSeat] = room.clientUids.get(activeClientId) ?? null;
        room.seats[msg.targetSeat] = {
          seat: msg.targetSeat,
          control: 'human',
          name: myName,
          character: room.seats[msg.targetSeat].character ?? DEFAULT_SEAT_CHARACTERS[msg.targetSeat],
          occupantClientId: activeClientId,
          connected: true,
        };
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'room:configure_seat' && room.status === 'LOBBY') {
        if (room.hostClientId !== activeClientId) return;
        if (!isSeatIndex(msg.seat) || !isSeatControl(msg.control)) return;
        const info = room.seats[msg.seat];
        if (!info || info.occupantClientId !== null) return;
        info.control = msg.control;
        info.name =
          msg.control === 'bot'
            ? `Máy ${SEAT_THEMES[msg.seat].name}`
            : msg.control === 'off'
              ? 'Trống'
              : `Chờ bạn (${SEAT_THEMES[msg.seat].name})`;
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'room:set_seat_character' && room.status === 'LOBBY') {
        if (!isSeatIndex(msg.seat) || !isCharacterId(msg.character)) return;
        const info = room.seats[msg.seat];
        if (!info) return;
        const canEdit =
          room.hostClientId === activeClientId || info.occupantClientId === activeClientId;
        if (!canEdit) return;
        info.character = msg.character;
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'room:set_dice_mode' && room.status === 'LOBBY') {
        if (room.hostClientId !== activeClientId) return;
        room.diceMode = msg.diceMode === 'one' ? 'one' : 'two';
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'room:start') {
        if (room.hostClientId !== activeClientId) return;
        const players = buildPlayersForRoom(room.seats);
        const activeSeats = CLOCKWISE_SEATS.filter((seat) => players[seat].control !== 'off');
        if (activeSeats.length < 2) {
          sendToSocket(ws, { type: 'room:error', message: 'Cần ít nhất 2 người chơi hoặc máy để bắt đầu.' });
          return;
        }
        const initialState = createInitialGameState({
          diceMode: room.diceMode,
          players,
          startingSeat: 3,
        });

        if (msg.ranked === true) {
          if (!rankedMatchesEnabled || !rankedBackend) {
            sendToSocket(ws, { type: 'room:error', message: 'Ranked đang bị khóa cho đến khi backend xác thực được triển khai.' });
            return;
          }
          const eligible = activeSeats.every((seat) => {
            const occupantId = room.seats[seat].occupantClientId;
            return (
              room.seats[seat].control === 'human' &&
              occupantId !== null &&
              Boolean(room.seatUids[seat]) &&
              Boolean(room.clientUids.get(occupantId)) &&
              room.seatUids[seat] === room.clientUids.get(occupantId)
            );
          });
          const participantUids = activeSeats.map((seat) => room.seatUids[seat]);
          if (!eligible || activeSeats.length > 4 || new Set(participantUids).size !== activeSeats.length) {
            sendToSocket(ws, { type: 'room:error', message: 'Trận ranked chỉ chấp nhận 2–4 người đã xác thực, mỗi người một ghế; không dùng bot hoặc ghế trống.' });
            return;
          }
          const participants: RankedParticipant[] = activeSeats.map((seat) => ({
            uid: room.seatUids[seat]!,
            seat,
            displayName: room.seats[seat].name,
          }));
          const matchId = randomBytes(16).toString('hex');
          room.rankedOperationInFlight = true;
          try {
            const created = await rankedBackend.createMatch({
              matchId,
              seasonId: process.env.RANKED_SEASON_ID || 'season-2026-12',
              participants,
              diceMode: room.diceMode,
              initialState,
              serverVersion: process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GITHUB_SHA || 'local',
            });
            room.rankedMatchId = matchId;
            room.rankedSeq = 0;
            room.rankedLastHash = created.initialEventHash;
            room.rankedOperationInFlight = false;
          } catch {
            room.rankedOperationInFlight = false;
            sendToSocket(ws, { type: 'room:error', message: 'Không thể tạo trận ranked an toàn. Trận chưa bắt đầu.' });
            return;
          }
        }

        room.status = 'PLAYING';
        room.gameState = initialState;
        broadcastRoom(room);
        scheduleServerAutomation(room, rankedBackend);
        return;
      }

      if (msg.type === 'game:restart') {
        if (room.hostClientId !== activeClientId) return;
        if (room.rankedMatchId && rankedBackend) {
          await rankedBackend.abortMatch(room.rankedMatchId, 'ranked match was restarted').catch(() => undefined);
          room.rankedMatchId = null;
        }
        clearRoomTimer(room);
        if (msg.backToLobby) {
          room.status = 'LOBBY';
          room.gameState = null;
          broadcastRoom(room);
          return;
        }
        const players = buildPlayersForRoom(room.seats);
        room.status = 'PLAYING';
        room.gameState = createInitialGameState({
          diceMode: room.diceMode,
          players,
          startingSeat: 3,
        });
        broadcastRoom(room);
        scheduleServerAutomation(room, rankedBackend);
        return;
      }

      if (msg.type === 'game:roll') {
        if (room.status !== 'PLAYING' || !room.gameState) return;
        const gs = room.gameState;
        const mySeat = findSeatByClientId(room, activeClientId);
        if (mySeat === null || gs.currentSeat !== mySeat || gs.phase !== 'ROLL') return;

        const dice = rollSecureServerDice(gs.diceMode);
        const nextState = applyRoll(gs, dice);
        if (room.rankedMatchId && rankedBackend) {
          const actorUid = room.clientUids.get(activeClientId);
          if (!actorUid || typeof msg.commandId !== 'string') {
            sendToSocket(ws, { type: 'room:error', message: 'Lệnh ranked thiếu danh tính hoặc command ID.' });
            return;
          }
          room.rankedOperationInFlight = true;
          try {
            const appended = await rankedBackend.appendEvent({
              matchId: room.rankedMatchId,
              commandId: msg.commandId,
              actorUid,
              actorSeat: mySeat,
              expectedSeq: room.rankedSeq,
              event: { kind: 'roll', dice },
              intent: { kind: 'roll' },
              resultingState: nextState,
            });
            room.rankedSeq = Math.max(room.rankedSeq, appended.seq);
            room.rankedLastHash = appended.eventHash;
            room.rankedOperationInFlight = false;
            if (appended.duplicate) {
              sendToSocket(ws, { type: 'room:state', room: toSnapshot(room) });
              return;
            }
          } catch {
            await rankedBackend.abortMatch(room.rankedMatchId, 'ranked roll event could not be persisted').catch(() => undefined);
            room.rankedMatchId = null;
            room.rankedOperationInFlight = false;
            sendToSocket(ws, { type: 'room:error', message: 'Không thể lưu sự kiện ranked; trận được hủy và không cộng điểm.' });
            return;
          }
        }
        room.gameState = nextState;
        broadcastRoom(room, 'rolled');
        scheduleServerAutomation(room, rankedBackend);
        return;
      }

      if (msg.type === 'game:move') {
        if (room.status !== 'PLAYING' || !room.gameState) return;
        if (!msg.move || typeof msg.move !== 'object') return;
        const gs = room.gameState;
        const mySeat = findSeatByClientId(room, activeClientId);
        if (mySeat === null || gs.currentSeat !== mySeat || gs.phase !== 'MOVE') return;

        let rankedOperationLocked = false;
        try {
          const hadKick = Boolean(msg.move.kicks);
          const nextState = applyMove(gs, msg.move);
          if (room.rankedMatchId && rankedBackend) {
            const actorUid = room.clientUids.get(activeClientId);
            if (!actorUid || typeof msg.commandId !== 'string') {
              sendToSocket(ws, { type: 'room:error', message: 'Lệnh ranked thiếu danh tính hoặc command ID.' });
              return;
            }
            room.rankedOperationInFlight = true;
            rankedOperationLocked = true;
            try {
              const appended = await rankedBackend.appendEvent({
                matchId: room.rankedMatchId,
                commandId: msg.commandId,
                actorUid,
                actorSeat: mySeat,
                expectedSeq: room.rankedSeq,
                event: { kind: 'move', move: msg.move },
                intent: { kind: 'move', move: msg.move },
                resultingState: nextState,
              });
              if (appended.duplicate) {
                room.rankedOperationInFlight = false;
                rankedOperationLocked = false;
                sendToSocket(ws, { type: 'room:state', room: toSnapshot(room) });
                return;
              }
              room.rankedSeq = Math.max(room.rankedSeq, appended.seq);
              room.rankedLastHash = appended.eventHash;
            } catch {
              await rankedBackend.abortMatch(room.rankedMatchId, 'ranked move event could not be persisted').catch(() => undefined);
              room.rankedMatchId = null;
              room.rankedOperationInFlight = false;
              rankedOperationLocked = false;
              sendToSocket(ws, { type: 'room:error', message: 'Không thể lưu nước đi ranked; trận được hủy và không cộng điểm.' });
              return;
            }
          }
          room.gameState = nextState;
          const ev = nextState.winner !== null ? 'won' : hadKick ? 'kicked' : 'moved';
          broadcastRoom(room, ev);
          if (nextState.phase === 'GAME_OVER' && room.rankedMatchId && rankedBackend) {
            try {
              await rankedBackend.verifyAndRateMatch(room.rankedMatchId);
            } catch {
              await rankedBackend.abortMatch(room.rankedMatchId, 'deterministic ranked replay verification failed').catch(() => undefined);
              room.rankedMatchId = null;
              sendToSocket(ws, { type: 'room:error', message: 'Kết quả không vượt qua xác minh; không có điểm ranked nào được cộng.' });
            } finally {
              room.rankedOperationInFlight = false;
              rankedOperationLocked = false;
            }
          } else if (rankedOperationLocked) {
            room.rankedOperationInFlight = false;
            rankedOperationLocked = false;
          }
          scheduleServerAutomation(room, rankedBackend);
        } catch {
          if (rankedOperationLocked) room.rankedOperationInFlight = false;
          sendToSocket(ws, { type: 'room:error', message: 'Nước đi không hợp lệ.' });
        }
        return;
      }

      if (msg.type === 'chat:send') {
        const now = Date.now();
        if (now - lastChatAt < 350) return;
        lastChatAt = now;

        const text = typeof msg.text === 'string' ? msg.text.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
        if (!text) return;
        const seat = findSeatByClientId(room, activeClientId);
        const sender = seat !== null ? room.seats[seat].name : 'Khán giả';
        room.chat.push({
          id: `c_${now}_${Math.random()}`,
          seat,
          sender,
          text,
          timestamp: now,
        });
        room.chat = room.chat.slice(-40);
        broadcastRoom(room, 'chat');
      }
      }).catch((error) => {
        console.error('WebSocket message handler failed:', error);
        sendToSocket(ws, { type: 'room:error', message: 'Không thể xử lý yêu cầu lúc này.' });
      });
    });

    ws.on('close', () => {
      if (!activeRoomCode || !activeClientId) return;
      const room = rooms.get(activeRoomCode);
      if (!room || room.clients.get(activeClientId) !== ws) return;
      room.clients.delete(activeClientId);
      const seat = findSeatByClientId(room, activeClientId);
      if (seat !== null && room.rankedMatchId && rankedBackend) {
        void rankedBackend.abortMatch(room.rankedMatchId, 'ranked participant disconnected').catch(() => undefined);
        room.rankedMatchId = null;
      }
      room.clientUids.delete(activeClientId);
      if (seat !== null) {
        room.seats[seat].connected = false;
      }
      if (room.hostClientId === activeClientId) {
        reassignHostIfNeeded(room);
      }
      if (room.status === 'PLAYING') {
        scheduleServerAutomation(room, rankedBackend);
      }
      broadcastRoom(room);
    });
  });

  const attachVite = options.attachVite ?? process.env.NODE_ENV !== 'production';
  if (attachVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distIndex = path.join(distPath, 'index.html');
    if (fs.existsSync(distIndex)) {
      app.use(
        express.static(distPath, {
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(distIndex);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({ ok: true, service: 'cocangua-multiplayer', activeRooms: rooms.size });
      });
    }
  }

  if (rankedBackend) {
    // Resolve matches that committed their final event just before a process restart.
    const recovered = await rankedBackend.recoverPendingMatches();
    const orphaned = await rankedBackend.abortOrphanedInProgressMatches();
    if (recovered.processed > 0 || orphaned > 0 || recovered.failed > 0) {
      console.info('Ranked startup recovery:', { ...recovered, orphanedAborted: orphaned });
    }
  }

  const rankedRecoveryInterval = rankedBackend
    ? setInterval(() => {
        void rankedBackend.recoverPendingMatches().then((summary) => {
          if (summary.failed > 0) {
            console.warn(`Ranked recovery: ${summary.processed} finalized, ${summary.failed} still pending.`);
          }
        }).catch((error) => {
          console.error('Ranked pending-match recovery failed:', error);
        });
      }, 30_000)
    : null;

  const requestedPort = options.port ?? Number(process.env.PORT || 3000);
  await new Promise<void>((resolve) => {
    server.listen(requestedPort, '0.0.0.0', () => {
      resolve();
    });
  });

  const address = server.address();
  const activePort =
    typeof address === 'object' && address !== null ? address.port : requestedPort;
  if (options.port === undefined) {
    console.log(`Co Ca Ngua server listening on http://localhost:${activePort}`);
  }

  const closeServer = () =>
    new Promise<void>((resolve) => {
      clearInterval(heartbeatInterval);
      clearInterval(roomCleanupInterval);
      if (rankedRecoveryInterval) clearInterval(rankedRecoveryInterval);
      for (const room of rooms.values()) {
        clearRoomTimer(room);
      }
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close(() => {
        server.close(() => resolve());
      });
    });

  return { app, server, wss, port: activePort, close: closeServer };
}

const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectEntry) {
  startServer().then((handle) => {
    const shutdown = () => {
      handle.close().then(() => process.exit(0));
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  });
}
