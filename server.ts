import express from 'express';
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
  rollDiceValues,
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
  httpClients: Map<string, number>;
  lastChatAtByClient: Map<string, number>;
  timer: NodeJS.Timeout | null;
  updatedAt: number;
}

type AliveWebSocket = WebSocket & { isAlive?: boolean };

const rooms = new Map<string, ServerRoom>();

function isSeatIndex(val: unknown): val is SeatIndex {
  return val === 0 || val === 1 || val === 2 || val === 3;
}

function isSeatControl(val: unknown): val is SeatControl {
  return val === 'human' || val === 'bot' || val === 'off';
}

function sanitizeClientId(raw: unknown): string {
  if (typeof raw !== 'string') return `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
  return cleaned.length >= 3
    ? cleaned
    : `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned || fallback;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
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

const HTTP_PRESENCE_TTL_MS = 15000;

function isClientConnected(room: ServerRoom, clientId: string, now = Date.now()): boolean {
  const ws = room.clients.get(clientId);
  if (ws && ws.readyState === WebSocket.OPEN) return true;
  const lastHttp = room.httpClients.get(clientId);
  return typeof lastHttp === 'number' && now - lastHttp < HTTP_PRESENCE_TTL_MS;
}

function reassignHostIfNeeded(room: ServerRoom): void {
  if (isClientConnected(room, room.hostClientId)) return;

  for (const seat of CLOCKWISE_SEATS) {
    const cid = room.seats[seat].occupantClientId;
    if (cid && cid !== room.hostClientId && isClientConnected(room, cid)) {
      room.hostClientId = cid;
      return;
    }
  }
  const now = Date.now();
  for (const [cid, ws] of room.clients.entries()) {
    if (ws.readyState === WebSocket.OPEN) {
      room.hostClientId = cid;
      return;
    }
  }
  for (const [cid, lastHttp] of room.httpClients.entries()) {
    if (now - lastHttp < HTTP_PRESENCE_TTL_MS) {
      room.hostClientId = cid;
      return;
    }
  }
}

function scheduleServerAutomation(room: ServerRoom): void {
  clearRoomTimer(room);
  if (room.status !== 'PLAYING' || !room.gameState) return;
  const gs = room.gameState;
  if (gs.phase === 'GAME_OVER') return;

  if (gs.phase === 'NO_MOVES') {
    room.timer = setTimeout(() => {
      if (!room.gameState || room.status !== 'PLAYING') return;
      room.gameState = resolveNoMoves(room.gameState);
      broadcastRoom(room);
      scheduleServerAutomation(room);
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
        const dice = rollDiceValues(room.gameState.diceMode);
        room.gameState = applyRoll(room.gameState, dice);
        broadcastRoom(room, 'rolled');
        scheduleServerAutomation(room);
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
        scheduleServerAutomation(room);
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

type RoomEventKind = 'rolled' | 'moved' | 'kicked' | 'won' | 'chat';

function createServerRoom(params: {
  playerName: unknown;
  diceMode: unknown;
  clientId: unknown;
  seatCharacters?: Record<SeatIndex, CharacterId>;
  ws?: WebSocket;
}): {
  room: ServerRoom;
  roomCode: string;
  clientId: string;
  mySeat: SeatIndex;
  snapshot: RoomSnapshot;
} {
  const cleanName = sanitizeName(params.playerName, 'Người chơi');
  const clientId = sanitizeClientId(params.clientId);
  const roomCode = generateRoomCode();
  const now = Date.now();

  const room: ServerRoom = {
    roomCode,
    hostClientId: clientId,
    status: 'LOBBY',
    diceMode: params.diceMode === 'one' ? 'one' : 'two',
    seats: createInitialRoomSeats(clientId, cleanName, params.seatCharacters),
    gameState: null,
    chat: [
      {
        id: `sys_${now}`,
        seat: null,
        sender: 'Hệ thống',
        text: `${cleanName} đã mở phòng ${roomCode}. Gửi mã phòng cho bạn bè để cùng chơi!`,
        timestamp: now,
      },
    ],
    clients: params.ws ? new Map([[clientId, params.ws]]) : new Map(),
    httpClients: params.ws ? new Map() : new Map([[clientId, now]]),
    lastChatAtByClient: new Map(),
    timer: null,
    updatedAt: now,
  };

  rooms.set(roomCode, room);
  return {
    room,
    roomCode,
    clientId,
    mySeat: 3,
    snapshot: toSnapshot(room),
  };
}

function joinServerRoom(params: {
  roomCode: unknown;
  playerName: unknown;
  clientId: unknown;
  ws?: WebSocket;
}):
  | {
      ok: true;
      room: ServerRoom;
      roomCode: string;
      clientId: string;
      mySeat: SeatIndex | null;
      snapshot: RoomSnapshot;
    }
  | { ok: false; status: number; message: string } {
  const code = (typeof params.roomCode === 'string' ? params.roomCode : '').toUpperCase().trim();
  const room = rooms.get(code);
  if (!room) {
    return {
      ok: false,
      status: 404,
      message: `Không tìm thấy phòng "${code}". Vui lòng kiểm tra lại mã phòng.`,
    };
  }

  const cleanName = sanitizeName(params.playerName, 'Bạn mới');
  const clientId = sanitizeClientId(params.clientId);
  const now = Date.now();
  if (params.ws) {
    room.clients.set(clientId, params.ws);
  } else {
    room.httpClients.set(clientId, now);
  }

  let mySeat = findSeatByClientId(room, clientId);
  if (mySeat !== null) {
    room.seats[mySeat].connected = true;
    room.seats[mySeat].name = cleanName;
    if (room.gameState) {
      room.gameState.players[mySeat].control = 'human';
      room.gameState.players[mySeat].name = cleanName;
      if (room.gameState.currentSeat === mySeat && room.gameState.phase !== 'NO_MOVES') {
        clearRoomTimer(room);
      }
    }
  } else if (room.status === 'LOBBY') {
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
    }
  }

  reassignHostIfNeeded(room);

  room.chat.push({
    id: `join_${now}_${Math.random()}`,
    seat: mySeat,
    sender: cleanName,
    text:
      mySeat !== null
        ? `${cleanName} đã vào bàn (${SEAT_THEMES[mySeat].name}).`
        : `${cleanName} đang xem trận đấu.`,
    timestamp: now,
  });
  room.chat = room.chat.slice(-40);
  broadcastRoom(room, 'chat');

  return {
    ok: true,
    room,
    roomCode: code,
    clientId,
    mySeat,
    snapshot: toSnapshot(room),
  };
}

function handleRoomAction(
  room: ServerRoom,
  activeClientId: string,
  msg: ClientToServerMessage
): { ok: true; event?: RoomEventKind; left?: boolean } | { ok: false; message: string } {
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
        scheduleServerAutomation(room);
      }
    }
    room.clients.delete(activeClientId);
    room.httpClients.delete(activeClientId);
    if (room.hostClientId === activeClientId) {
      reassignHostIfNeeded(room);
    }
    broadcastRoom(room);
    return { ok: true, left: true };
  }

  if (msg.type === 'room:claim_seat' && room.status === 'LOBBY') {
    if (!isSeatIndex(msg.targetSeat)) return { ok: true };
    const target = room.seats[msg.targetSeat];
    if (!target || target.occupantClientId !== null || target.control === 'off') return { ok: true };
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
    room.seats[msg.targetSeat] = {
      seat: msg.targetSeat,
      control: 'human',
      name: myName,
      character: room.seats[msg.targetSeat].character ?? DEFAULT_SEAT_CHARACTERS[msg.targetSeat],
      occupantClientId: activeClientId,
      connected: true,
    };
    broadcastRoom(room);
    return { ok: true };
  }

  if (msg.type === 'room:configure_seat' && room.status === 'LOBBY') {
    if (room.hostClientId !== activeClientId) return { ok: true };
    if (!isSeatIndex(msg.seat) || !isSeatControl(msg.control)) return { ok: true };
    const info = room.seats[msg.seat];
    if (!info || info.occupantClientId !== null) return { ok: true };
    info.control = msg.control;
    info.name =
      msg.control === 'bot'
        ? `Máy ${SEAT_THEMES[msg.seat].name}`
        : msg.control === 'off'
          ? 'Trống'
          : `Chờ bạn (${SEAT_THEMES[msg.seat].name})`;
    broadcastRoom(room);
    return { ok: true };
  }

  if (msg.type === 'room:set_seat_character' && room.status === 'LOBBY') {
    if (!isSeatIndex(msg.seat) || !isCharacterId(msg.character)) return { ok: true };
    const info = room.seats[msg.seat];
    if (!info) return { ok: true };
    const canEdit =
      room.hostClientId === activeClientId || info.occupantClientId === activeClientId;
    if (!canEdit) return { ok: true };
    info.character = msg.character;
    broadcastRoom(room);
    return { ok: true };
  }

  if (msg.type === 'room:set_dice_mode' && room.status === 'LOBBY') {
    if (room.hostClientId !== activeClientId) return { ok: true };
    room.diceMode = msg.diceMode === 'one' ? 'one' : 'two';
    broadcastRoom(room);
    return { ok: true };
  }

  if (msg.type === 'room:start') {
    if (room.hostClientId !== activeClientId) return { ok: true };
    const players = buildPlayersForRoom(room.seats);
    const activeCount = CLOCKWISE_SEATS.filter((s) => players[s].control !== 'off').length;
    if (activeCount < 2) {
      return { ok: false, message: 'Cần ít nhất 2 người chơi hoặc máy để bắt đầu.' };
    }
    room.status = 'PLAYING';
    room.gameState = createInitialGameState({
      diceMode: room.diceMode,
      players,
      startingSeat: 3,
    });
    broadcastRoom(room);
    scheduleServerAutomation(room);
    return { ok: true };
  }

  if (msg.type === 'game:restart') {
    if (room.hostClientId !== activeClientId) return { ok: true };
    clearRoomTimer(room);
    if (msg.backToLobby) {
      room.status = 'LOBBY';
      room.gameState = null;
      broadcastRoom(room);
      return { ok: true };
    }
    const players = buildPlayersForRoom(room.seats);
    room.status = 'PLAYING';
    room.gameState = createInitialGameState({
      diceMode: room.diceMode,
      players,
      startingSeat: 3,
    });
    broadcastRoom(room);
    scheduleServerAutomation(room);
    return { ok: true };
  }

  if (msg.type === 'game:roll') {
    if (room.status !== 'PLAYING' || !room.gameState) return { ok: true };
    const gs = room.gameState;
    const mySeat = findSeatByClientId(room, activeClientId);
    if (mySeat === null || gs.currentSeat !== mySeat || gs.phase !== 'ROLL') return { ok: true };

    const dice = rollDiceValues(gs.diceMode);
    room.gameState = applyRoll(gs, dice);
    broadcastRoom(room, 'rolled');
    scheduleServerAutomation(room);
    return { ok: true, event: 'rolled' };
  }

  if (msg.type === 'game:move') {
    if (room.status !== 'PLAYING' || !room.gameState) return { ok: true };
    if (!msg.move || typeof msg.move !== 'object') return { ok: true };
    const gs = room.gameState;
    const mySeat = findSeatByClientId(room, activeClientId);
    if (mySeat === null || gs.currentSeat !== mySeat || gs.phase !== 'MOVE') return { ok: true };

    try {
      const hadKick = Boolean(msg.move.kicks);
      room.gameState = applyMove(gs, msg.move);
      const ev: RoomEventKind = room.gameState.winner !== null ? 'won' : hadKick ? 'kicked' : 'moved';
      broadcastRoom(room, ev);
      scheduleServerAutomation(room);
      return { ok: true, event: ev };
    } catch {
      return { ok: false, message: 'Nước đi không hợp lệ.' };
    }
  }

  if (msg.type === 'chat:send') {
    const now = Date.now();
    const lastChatAt = room.lastChatAtByClient.get(activeClientId) ?? 0;
    if (now - lastChatAt < 350) return { ok: true };
    room.lastChatAtByClient.set(activeClientId, now);

    const text = typeof msg.text === 'string' ? msg.text.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
    if (!text) return { ok: true };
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
    return { ok: true, event: 'chat' };
  }

  return { ok: true };
}

// Periodically clean up empty stale rooms (> 2 hours idle)
const roomCleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const hasHttpPresence = Array.from(room.httpClients.values()).some(
      (ts) => now - ts < HTTP_PRESENCE_TTL_MS
    );
    if (room.clients.size === 0 && !hasHttpPresence && now - room.updatedAt > 2 * 60 * 60 * 1000) {
      clearRoomTimer(room);
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000);
roomCleanupInterval.unref?.();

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

function extractHeaderHost(raw: string | string[] | undefined): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== 'string') return '';
  return first.split(',')[0].trim().toLowerCase();
}

function isSameOriginRequest(req: http.IncomingMessage, reqOrigin: string): boolean {
  if (!reqOrigin) return false;
  let originHost = '';
  try {
    originHost = new URL(reqOrigin).host.toLowerCase();
  } catch {
    return false;
  }
  const forwardedHost = extractHeaderHost(req.headers['x-forwarded-host']);
  const directHost = extractHeaderHost(req.headers.host);
  if (originHost && (originHost === forwardedHost || originHost === directHost)) {
    return true;
  }
  const appUrlOrigin = normalizeOrigin(process.env.APP_URL);
  return Boolean(appUrlOrigin) && reqOrigin === appUrlOrigin;
}

export interface StartServerOptions {
  port?: number;
  attachVite?: boolean;
  allowedOrigins?: string | string[];
}

export async function startServer(options: StartServerOptions = {}) {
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
    if (pathname === '/ws') {
      if (wsAllowedOrigins.length > 0) {
        const reqOrigin = normalizeOrigin(req.headers.origin);
        const allowed =
          Boolean(reqOrigin) &&
          (wsAllowedOrigins.includes(reqOrigin) || isSameOriginRequest(req, reqOrigin));
        if (!allowed) {
          socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  app.set('trust proxy', true);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use('/api', (req, res, next) => {
    const reqOrigin = normalizeOrigin(req.headers.origin);
    const sameOrigin = isSameOriginRequest(req, reqOrigin);
    if (apiCorsOrigins.length === 0) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (reqOrigin && (apiCorsOrigins.includes(reqOrigin) || sameOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin as string);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      if (
        apiCorsOrigins.length > 0 &&
        (!reqOrigin || (!apiCorsOrigins.includes(reqOrigin) && !sameOrigin))
      ) {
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
    res.json({ ok: true, activeRooms: rooms.size });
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

  app.post('/api/rooms', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      playerName?: unknown;
      diceMode?: unknown;
      clientId?: unknown;
      seatCharacters?: Record<SeatIndex, CharacterId>;
    };
    const created = createServerRoom({
      playerName: body.playerName,
      diceMode: body.diceMode,
      clientId: body.clientId,
      seatCharacters: body.seatCharacters,
    });
    res.status(201).json({
      type: 'room:joined',
      roomCode: created.roomCode,
      clientId: created.clientId,
      mySeat: created.mySeat,
      room: created.snapshot,
    });
  });

  app.post('/api/rooms/:code/join', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      playerName?: unknown;
      clientId?: unknown;
    };
    const joined = joinServerRoom({
      roomCode: code,
      playerName: body.playerName,
      clientId: body.clientId,
    });
    if (!joined.ok) {
      res.status(joined.status).json({ type: 'room:error', message: joined.message });
      return;
    }
    res.json({
      type: 'room:joined',
      roomCode: joined.roomCode,
      clientId: joined.clientId,
      mySeat: joined.mySeat,
      room: joined.snapshot,
    });
  });

  app.get('/api/rooms/:code/snapshot', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ type: 'room:error', message: 'Phòng không còn tồn tại.' });
      return;
    }
    const rawCid = typeof req.query.clientId === 'string' ? req.query.clientId : '';
    const clientId = rawCid ? sanitizeClientId(rawCid) : '';
    let mySeat: SeatIndex | null = null;
    if (clientId) {
      room.httpClients.set(clientId, Date.now());
      mySeat = findSeatByClientId(room, clientId);
      if (mySeat !== null && !room.seats[mySeat].connected) {
        room.seats[mySeat].connected = true;
        if (room.gameState) {
          room.gameState.players[mySeat].control = 'human';
          if (room.gameState.currentSeat === mySeat && room.gameState.phase !== 'NO_MOVES') {
            clearRoomTimer(room);
          }
        }
        broadcastRoom(room);
      }
    }
    res.json({
      type: 'room:state',
      room: toSnapshot(room),
      mySeat,
    });
  });

  app.post('/api/rooms/:code/action', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ type: 'room:error', message: 'Phòng không còn tồn tại.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      clientId?: unknown;
      action?: ClientToServerMessage;
    };
    const clientId = sanitizeClientId(body.clientId);
    const msg = body.action;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      res.status(400).json({ type: 'room:error', message: 'Dữ liệu không hợp lệ.' });
      return;
    }
    if (msg.type !== 'room:leave') {
      room.httpClients.set(clientId, Date.now());
    }
    const result = handleRoomAction(room, clientId, msg);
    if (!result.ok) {
      res.status(400).json({ type: 'room:error', message: result.message });
      return;
    }
    res.json({
      type: 'room:state',
      room: toSnapshot(room),
      mySeat: findSeatByClientId(room, clientId),
      event: result.event,
      left: Boolean(result.left),
    });
  });

  // WebSocket heartbeat + HTTP fallback staleness check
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

    const now = Date.now();
    for (const room of rooms.values()) {
      let changed = false;
      for (const [cid, lastSeen] of room.httpClients.entries()) {
        if (now - lastSeen >= HTTP_PRESENCE_TTL_MS) {
          room.httpClients.delete(cid);
          if (!isClientConnected(room, cid, now)) {
            const seat = findSeatByClientId(room, cid);
            if (seat !== null && room.seats[seat].connected) {
              room.seats[seat].connected = false;
              changed = true;
            }
            if (room.hostClientId === cid) {
              reassignHostIfNeeded(room);
              changed = true;
            }
          }
        }
      }
      if (changed) {
        if (room.status === 'PLAYING') {
          scheduleServerAutomation(room);
        }
        broadcastRoom(room);
      }
    }
  }, 5000);

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let activeRoomCode: string | null = null;
    let activeClientId: string | null = null;

    ws.on('message', (raw) => {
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

      if (msg.type === 'room:create') {
        const created = createServerRoom({
          playerName: msg.playerName,
          diceMode: msg.diceMode,
          clientId: msg.clientId,
          seatCharacters: msg.seatCharacters,
          ws,
        });
        activeRoomCode = created.roomCode;
        activeClientId = created.clientId;

        sendToSocket(ws, {
          type: 'room:joined',
          roomCode: created.roomCode,
          clientId: created.clientId,
          mySeat: created.mySeat,
          room: created.snapshot,
        });
        return;
      }

      if (msg.type === 'room:join') {
        const joined = joinServerRoom({
          roomCode: msg.roomCode,
          playerName: msg.playerName,
          clientId: msg.clientId,
          ws,
        });
        if (!joined.ok) {
          sendToSocket(ws, {
            type: 'room:error',
            message: joined.message,
          });
          return;
        }
        activeRoomCode = joined.roomCode;
        activeClientId = joined.clientId;

        sendToSocket(ws, {
          type: 'room:joined',
          roomCode: joined.roomCode,
          clientId: joined.clientId,
          mySeat: joined.mySeat,
          room: joined.snapshot,
        });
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

      const result = handleRoomAction(room, activeClientId, msg);
      if (!result.ok) {
        sendToSocket(ws, { type: 'room:error', message: result.message });
        return;
      }
      if (result.left) {
        activeRoomCode = null;
      }
    });

    ws.on('close', () => {
      if (!activeRoomCode || !activeClientId) return;
      const room = rooms.get(activeRoomCode);
      if (!room) return;
      room.clients.delete(activeClientId);
      const seat = findSeatByClientId(room, activeClientId);
      if (seat !== null && !isClientConnected(room, activeClientId)) {
        room.seats[seat].connected = false;
      }
      if (room.hostClientId === activeClientId) {
        reassignHostIfNeeded(room);
      }
      if (room.status === 'PLAYING') {
        scheduleServerAutomation(room);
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
        ws: process.env.DISABLE_HMR === 'true' ? false : { server },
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
      for (const room of rooms.values()) {
        clearRoomTimer(room);
      }
      for (const client of wss.clients) {
        client.terminate();
      }
      wss.close(() => {
        server.close(() => resolve());
        server.closeAllConnections?.();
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
