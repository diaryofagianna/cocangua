import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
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
import {
  createFirestoreRoomStore,
  type PersistedRoomRecord,
  type RoomStore,
} from './src/server/roomStore.ts';
import {
  consumeRateLimit,
  generateSecureRoomCode,
  rollCryptographicDice,
  type RateLimitWindow,
} from './src/server/abuseProtection.ts';
import { getFirebaseAdminServices } from './src/server/firebaseAdmin.ts';
import { saveAuthoritativeMatchResult } from './src/server/matchResults.ts';
import { hasActiveRoomClients, isRoomAbandoned } from './src/server/roomLifecycle.ts';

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
  lastPlayerActivityAt: number;
  /** Private bearer tokens used to reclaim an occupied seat after reconnect/restart. */
  resumeTokens: Map<string, string>;
  /** Private account bindings used only by the server; never exposed in snapshots. */
  seatUids: Record<SeatIndex, string | null>;
  clientUids: Map<string, string | null>;
  creatorIp: string;
  matchId: string | null;
  resultRecorded: boolean;
  resultRecording: Promise<void> | null;
  /** Short post-restart hold to let players resume before automatic bot takeover. */
  recoveryHoldUntil: number;
}

type AliveWebSocket = WebSocket & { isAlive?: boolean };

const rooms = new Map<string, ServerRoom>();
const MAX_ACTIVE_ROOMS = 200;
const MAX_ACTIVE_ROOMS_PER_IP = 3;
const MAX_WS_CONNECTIONS = 500;
const MAX_WS_CONNECTIONS_PER_IP = 8;
const MAX_WS_MESSAGES_PER_SECOND = 40;
const MAX_WS_MESSAGES_PER_IP_PER_SECOND = 160;
const CHAT_IP_LIMIT_PER_MINUTE = 20;
const chatIpRateLimits = new Map<string, RateLimitWindow>();
let activeRoomStore: RoomStore | null = null;
let persistenceHealthy = true;
const roomPersistQueues = new Map<string, Promise<void>>();
const roomOperationQueues = new Map<string, Promise<unknown>>();
const roomTimerGenerations = new WeakMap<ServerRoom, number>();
const createRequestQueues = new Map<string, Promise<unknown>>();
interface RecentCreateEntry {
  roomCode: string;
  clientId: string;
  mySeat: SeatIndex;
  resumeToken: string;
  identityUid: string | null;
  expiresAt: number;
}
const recentCreateRequests = new Map<string, RecentCreateEntry>();
const CREATE_DEDUP_TTL_MS = 5 * 60 * 1000;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const RESTART_RECOVERY_GRACE_MS = 60 * 1000;

function withRoomLock<T>(roomCode: string, fn: () => Promise<T>): Promise<T> {
  const previous = roomOperationQueues.get(roomCode) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  const marker = run.then(() => undefined, () => undefined);
  roomOperationQueues.set(roomCode, marker);
  return run.finally(() => {
    if (roomOperationQueues.get(roomCode) === marker) {
      roomOperationQueues.delete(roomCode);
    }
  });
}

function withCreateLock<T>(dedupKey: string, fn: () => Promise<T>): Promise<T> {
  const previous = createRequestQueues.get(dedupKey) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  const marker = run.then(() => undefined, () => undefined);
  createRequestQueues.set(dedupKey, marker);
  return run.finally(() => {
    if (createRequestQueues.get(dedupKey) === marker) {
      createRequestQueues.delete(dedupKey);
    }
  });
}

function createResumeToken(): string {
  return randomBytes(32).toString('hex');
}

function hashResumeToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function hasValidResumeToken(expectedHash: string | undefined, supplied: unknown): boolean {
  if (!expectedHash || typeof supplied !== 'string') return false;
  const left = Buffer.from(expectedHash, 'hex');
  const right = Buffer.from(hashResumeToken(supplied), 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

function toPersistedRoomFromState(params: {
  roomCode: string;
  hostClientId: string;
  status: 'LOBBY' | 'PLAYING';
  diceMode: DiceMode;
  seats: Record<SeatIndex, RoomSeatInfo>;
  gameState: GameState | null;
  chat: ChatMessage[];
  resumeTokens: Map<string, string>;
  seatUids: Record<SeatIndex, string | null>;
  clientUids: Map<string, string | null>;
  creatorIp: string;
  matchId: string | null;
  resultRecorded: boolean;
  updatedAt: number;
}): PersistedRoomRecord {
  const now = Date.now();
  return {
    schemaVersion: 1,
    snapshot: {
      roomCode: params.roomCode,
      hostClientId: params.hostClientId,
      status: params.status,
      diceMode: params.diceMode,
      seats: params.seats,
      gameState: params.gameState,
      chat: params.chat.slice(-24),
    },
    resumeTokens: Object.fromEntries(params.resumeTokens.entries()),
    seatUids: params.seatUids,
    clientUids: Object.fromEntries(params.clientUids.entries()),
    creatorIp: params.creatorIp,
    ...(params.matchId ? { matchId: params.matchId } : {}),
    resultRecorded: params.resultRecorded,
    updatedAt: params.updatedAt,
    expiresAt: Math.max(params.updatedAt, now) + ROOM_TTL_MS,
  };
}

function toPersistedRoom(room: ServerRoom): PersistedRoomRecord {
  return toPersistedRoomFromState(room);
}

async function persistRoomRecord(roomCode: string, record: PersistedRoomRecord): Promise<void> {
  const store = activeRoomStore;
  if (!store) return;
  const previous = roomPersistQueues.get(roomCode) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => store.save(record));
  roomPersistQueues.set(roomCode, next);
  try {
    await next;
    persistenceHealthy = true;
  } catch (error) {
    persistenceHealthy = false;
    console.error('Room persistence failed:', roomCode, error);
    throw error;
  } finally {
    if (roomPersistQueues.get(roomCode) === next) {
      roomPersistQueues.delete(roomCode);
    }
  }
}

async function persistRoom(room: ServerRoom): Promise<void> {
  return persistRoomRecord(room.roomCode, toPersistedRoom(room));
}

async function deletePersistedRoom(roomCode: string): Promise<void> {
  const store = activeRoomStore;
  if (!store) return;
  const previous = roomPersistQueues.get(roomCode) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => store.delete(roomCode));
  roomPersistQueues.set(roomCode, next);
  try {
    await next;
  } finally {
    if (roomPersistQueues.get(roomCode) === next) roomPersistQueues.delete(roomCode);
  }
}

async function restorePersistedRooms(store: RoomStore): Promise<void> {
  const now = Date.now();
  let restoredCount = 0;
  await store.deleteExpired(now);
  const savedRooms = await store.loadActive(now);
  for (const saved of savedRooms) {
    const snapshot = saved.snapshot;
    if (!snapshot?.roomCode || rooms.has(snapshot.roomCode)) continue;
    const seats = { ...snapshot.seats };
    for (const seat of CLOCKWISE_SEATS) {
      seats[seat] = { ...seats[seat], connected: false };
    }
    const room: ServerRoom = {
      roomCode: snapshot.roomCode,
      hostClientId: snapshot.hostClientId,
      status: snapshot.status,
      diceMode: snapshot.diceMode,
      seats,
      gameState: snapshot.gameState,
      chat: Array.isArray(snapshot.chat) ? snapshot.chat.slice(-40) : [],
      clients: new Map(),
      httpClients: new Map(),
      lastChatAtByClient: new Map(),
      timer: null,
      updatedAt: now,
      lastPlayerActivityAt: saved.updatedAt ?? now,
      resumeTokens: new Map(Object.entries(saved.resumeTokens ?? {})),
      seatUids: {
        0: saved.seatUids?.[0] ?? null,
        1: saved.seatUids?.[1] ?? null,
        2: saved.seatUids?.[2] ?? null,
        3: saved.seatUids?.[3] ?? null,
      },
      clientUids: new Map(Object.entries(saved.clientUids ?? {})),
      creatorIp: saved.creatorIp ?? 'unknown',
      matchId: saved.matchId ?? (snapshot.gameState ? randomUUID() : null),
      resultRecorded: saved.resultRecorded === true,
      resultRecording: null,
      recoveryHoldUntil: snapshot.status === 'PLAYING' ? now + RESTART_RECOVERY_GRACE_MS : 0,
    };
    rooms.set(room.roomCode, room);
    restoredCount += 1;
    await persistRoom(room);
    if (room.status === 'PLAYING' && room.gameState?.phase === 'GAME_OVER' && !room.resultRecorded) {
      void broadcastRoom(room);
    } else if (room.status === 'PLAYING') {
      scheduleServerAutomation(room);
    }
  }
  console.info('Restored online rooms from Firestore:', restoredCount);
}

function isSeatIndex(val: unknown): val is SeatIndex {
  return val === 0 || val === 1 || val === 2 || val === 3;
}

function isSeatControl(val: unknown): val is SeatControl {
  return val === 'human' || val === 'bot' || val === 'off';
}

function sanitizeClientId(raw: unknown): string {
  if (typeof raw !== 'string') return `c_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
  return cleaned.length >= 3
    ? cleaned
    : `c_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function parseExistingClientId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
  return cleaned.length >= 3 ? cleaned : null;
}

function hasConfirmedRoomSession(
  room: ServerRoom,
  clientId: string,
  resumeToken: unknown
): boolean {
  const isMember = room.clientUids.has(clientId) || findSeatByClientId(room, clientId) !== null;
  if (!isMember) return false;
  return hasValidResumeToken(room.resumeTokens.get(clientId), resumeToken);
}

function sanitizeRequestId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 8 ? cleaned : null;
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned || fallback;
}

function generateRoomCode(): string {
  let code = generateSecureRoomCode();
  while (rooms.has(code)) code = generateSecureRoomCode();
  return code;
}

function getRequestIp(req: Pick<http.IncomingMessage, 'headers' | 'socket'>): string {
  const expressIp = (req as http.IncomingMessage & { ip?: string }).ip;
  if (expressIp) return expressIp;
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const forwardedIp = typeof first === 'string' ? first.split(',').at(-1)?.trim() ?? '' : '';
  return forwardedIp || req.socket.remoteAddress || 'unknown';
}

function hashClientIp(ip: string): string {
  return createHash('sha256').update(ip).digest('hex');
}

function getRoomCapacityError(ip: string): string | null {
  if (rooms.size >= MAX_ACTIVE_ROOMS) return 'Máy chủ đã đạt giới hạn số phòng đang hoạt động. Vui lòng thử lại sau.';
  const ipHash = hashClientIp(ip);
  const ownedRooms = [...rooms.values()].filter((room) => room.creatorIp === ipHash).length;
  if (ownedRooms >= MAX_ACTIVE_ROOMS_PER_IP) return 'Địa chỉ mạng này đã tạo quá nhiều phòng đang hoạt động. Hãy đóng một phòng trước khi tạo phòng mới.';
  return null;
}

async function verifyOptionalRequestIdentity(req: http.IncomingMessage): Promise<string | null> {
  const authorization = req.headers.authorization;
  if (!authorization) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match) throw new Error('Authorization header không hợp lệ.');
  const authService = getFirebaseAdminServices().auth;
  let decoded;
  try {
    decoded = await authService.verifyIdToken(match[1], true);
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code) : '';
    const isTokenRejection =
      code === 'auth/id-token-revoked' ||
      code === 'auth/id-token-expired' ||
      code === 'auth/argument-error' ||
      code === 'auth/user-disabled' ||
      code === 'auth/user-not-found';
    if (isTokenRejection || (activeRoomStore && process.env.ROOM_PERSISTENCE_REQUIRED === 'true')) {
      throw error;
    }
    // Starter-tier / preview service accounts lack IAM for Auth revocation lookups;
    // still verify cryptographic signature, issuer, audience, and expiry locally.
    decoded = await authService.verifyIdToken(match[1], false);
  }
  if (decoded.email_verified !== true) throw new Error('Tài khoản cần xác minh email trước khi ghi thống kê online.');
  return decoded.uid;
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

async function ensureRoomResultRecorded(room: ServerRoom): Promise<void> {
  const gameState = room.gameState;
  if (!gameState || gameState.phase !== 'GAME_OVER' || gameState.winner === null || room.resultRecorded) return;

  // In the temporary memory-only recovery mode, skip Firestore writes entirely.
  // Waiting for an exhausted shared-quota database to time out would block the
  // final room broadcast and leave players stuck on the result screen.
  if (!activeRoomStore && process.env.ROOM_PERSISTENCE_REQUIRED !== 'true') {
    room.resultRecorded = true;
    console.warn('Skipping authoritative match result persistence in memory-only mode:', room.roomCode);
    return;
  }

  if (room.resultRecording) {
    await room.resultRecording;
    return;
  }
  const matchId = room.matchId ?? randomUUID();
  room.matchId = matchId;
  // Freeze the server-computed result before the asynchronous Firestore transaction.
  const stableInput = structuredClone({
    matchId,
    roomCode: room.roomCode,
    seats: room.seats,
    seatUids: room.seatUids,
    gameState,
  });
  const pending = saveAuthoritativeMatchResult(stableInput);
  room.resultRecording = pending;
  try {
    await pending;
    if (room.matchId === matchId && room.resultRecording === pending) room.resultRecorded = true;
  } catch (error) {
    if (!activeRoomStore && process.env.ROOM_PERSISTENCE_REQUIRED !== 'true') {
      console.warn('Skipping authoritative match result persistence in memory-only mode:', error instanceof Error ? error.message : error);
      if (room.matchId === matchId && room.resultRecording === pending) room.resultRecorded = true;
      return;
    }
    throw error;
  } finally {
    if (room.resultRecording === pending) room.resultRecording = null;
  }
}

async function broadcastRoom(
  room: ServerRoom,
  event?: 'rolled' | 'moved' | 'kicked' | 'won' | 'chat'
): Promise<void> {
  if (rooms.get(room.roomCode) !== room) return;
  room.updatedAt = Date.now();
  try {
    await ensureRoomResultRecorded(room);
    await persistRoom(room);
    const payload: ServerToClientMessage = { type: 'room:state', room: toSnapshot(room), event };
    for (const ws of room.clients.values()) sendToSocket(ws, payload);
  } catch (error) {
    console.error('Room broadcast/persistence failed:', room.roomCode, error);
    const message: ServerToClientMessage = {
      type: 'room:error',
      message: 'Không thể lưu kết quả hoặc trạng thái phòng. Máy chủ đang thử lại; vui lòng chưa thực hiện thao tác tiếp theo.',
    };
    for (const ws of room.clients.values()) sendToSocket(ws, message);
    if (rooms.get(room.roomCode) === room && room.gameState?.phase === 'GAME_OVER' && !room.resultRecorded && !room.timer) {
      scheduleRoomCallback(room, 5000, async () => {
        await broadcastRoom(room, event);
      });
    }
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
  roomTimerGenerations.set(room, (roomTimerGenerations.get(room) ?? 0) + 1);
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
}

/**
 * Run delayed room automation through the same per-room queue as player actions.
 * The generation check makes an already-fired timer harmless after a reconnect,
 * restart, or newer action has invalidated it.
 */
function scheduleRoomCallback(
  room: ServerRoom,
  delayMs: number,
  callback: () => Promise<void> | void
): void {
  const generation = roomTimerGenerations.get(room) ?? 0;
  const timer = setTimeout(() => {
    if (room.timer === timer) room.timer = null;
    void withRoomLock(room.roomCode, async () => {
      if (
        rooms.get(room.roomCode) !== room ||
        roomTimerGenerations.get(room) !== generation
      ) {
        return;
      }
      await callback();
    }).catch((error) => {
      console.error('Room automation failed:', room.roomCode, error);
    });
  }, delayMs);
  room.timer = timer;
  timer.unref?.();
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
  if (rooms.get(room.roomCode) !== room) return;
  if (activeRoomStore && !persistenceHealthy) return;
  if (room.status !== 'PLAYING' || !room.gameState) return;
  const gs = room.gameState;
  if (gs.phase === 'GAME_OVER') return;

  const disconnectedHuman = CLOCKWISE_SEATS.some((seat) =>
    room.seats[seat].control === 'human' &&
    Boolean(room.seats[seat].occupantClientId) &&
    !room.seats[seat].connected
  );
  if (room.recoveryHoldUntil > Date.now() && disconnectedHuman) {
    scheduleRoomCallback(room, room.recoveryHoldUntil - Date.now(), () => {
      room.recoveryHoldUntil = 0;
      scheduleServerAutomation(room);
    });
    return;
  }
  if (!disconnectedHuman) room.recoveryHoldUntil = 0;

  if (gs.phase === 'NO_MOVES') {
    scheduleRoomCallback(room, 950, async () => {
      if (room.gameState !== gs || room.status !== 'PLAYING' || gs.phase !== 'NO_MOVES') return;
      room.gameState = resolveNoMoves(gs);
      await broadcastRoom(room);
      scheduleServerAutomation(room);
    });
    return;
  }

  const currentPlayer = gs.players[gs.currentSeat];
  const seatInfo = room.seats[gs.currentSeat];
  const isDisconnectedHuman =
    currentPlayer.control === 'human' &&
    Boolean(seatInfo.occupantClientId) &&
    !seatInfo.connected;

  // Bot plays immediately; disconnected human gets a 14s reconnect grace window before auto-move.
  if (currentPlayer.control === 'bot' || isDisconnectedHuman) {
    const delay = isDisconnectedHuman ? 14000 : gs.phase === 'ROLL' ? 650 : 700;
    if (gs.phase === 'ROLL') {
      scheduleRoomCallback(room, delay, async () => {
        if (room.gameState !== gs || room.status !== 'PLAYING' || gs.phase !== 'ROLL') return;
        const dice = rollCryptographicDice(gs.diceMode);
        room.gameState = applyRoll(gs, dice);
        await broadcastRoom(room, 'rolled');
        scheduleServerAutomation(room);
      });
    } else if (gs.phase === 'MOVE') {
      scheduleRoomCallback(room, delay, async () => {
        if (room.gameState !== gs || room.status !== 'PLAYING' || gs.phase !== 'MOVE') return;
        const move = chooseBotMove(gs);
        if (!move) {
          room.gameState = resolveNoMoves({ ...gs, phase: 'NO_MOVES' });
          await broadcastRoom(room);
        } else {
          const hadKick = Boolean(move.kicks);
          room.gameState = applyMove(gs, move);
          const event = room.gameState.winner !== null ? 'won' : hadKick ? 'kicked' : 'moved';
          await broadcastRoom(room, event);
        }
        scheduleServerAutomation(room);
      });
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
  identityUid?: string | null;
  creatorIp?: string;
  ws?: WebSocket;
}): {
  room: ServerRoom;
  roomCode: string;
  clientId: string;
  mySeat: SeatIndex;
  snapshot: RoomSnapshot;
  resumeToken: string;
} {
  const cleanName = sanitizeName(params.playerName, 'Người chơi');
  const clientId = sanitizeClientId(params.clientId);
  const roomCode = generateRoomCode();
  const now = Date.now();
  const resumeToken = createResumeToken();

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
    lastPlayerActivityAt: now,
    resumeTokens: new Map([[clientId, hashResumeToken(resumeToken)]]),
    seatUids: { 0: null, 1: null, 2: null, 3: params.identityUid ?? null },
    clientUids: new Map([[clientId, params.identityUid ?? null]]),
    creatorIp: params.creatorIp ? hashClientIp(params.creatorIp) : 'unknown',
    matchId: null,
    resultRecorded: false,
    resultRecording: null,
    recoveryHoldUntil: 0,
  };

  rooms.set(roomCode, room);
  return {
    room,
    roomCode,
    clientId,
    mySeat: 3,
    snapshot: toSnapshot(room),
    resumeToken,
  };
}

function resolveHostClientIdForJoin(
  room: ServerRoom,
  stagedSeats: Record<SeatIndex, RoomSeatInfo>,
  joiningClientId: string,
  now: number
): string {
  const isConnectedWithJoin = (cid: string): boolean =>
    cid === joiningClientId || isClientConnected(room, cid, now);

  if (isConnectedWithJoin(room.hostClientId)) {
    return room.hostClientId;
  }

  for (const seat of CLOCKWISE_SEATS) {
    const cid = stagedSeats[seat].occupantClientId;
    if (cid && cid !== room.hostClientId && isConnectedWithJoin(cid)) {
      return cid;
    }
  }
  for (const [cid, ws] of room.clients.entries()) {
    if (ws.readyState === WebSocket.OPEN) {
      return cid;
    }
  }
  for (const [cid, lastHttp] of room.httpClients.entries()) {
    if (now - lastHttp < HTTP_PRESENCE_TTL_MS) {
      return cid;
    }
  }
  return joiningClientId;
}

async function joinServerRoom(params: {
  roomCode: unknown;
  playerName: unknown;
  clientId: unknown;
  resumeToken?: unknown;
  identityUid?: string | null;
  ws?: WebSocket;
}): Promise<
  | {
      ok: true;
      room: ServerRoom;
      roomCode: string;
      clientId: string;
      mySeat: SeatIndex | null;
      snapshot: RoomSnapshot;
      resumeToken?: string;
    }
  | { ok: false; status: number; message: string }
> {
  const code = (typeof params.roomCode === 'string' ? params.roomCode : '').toUpperCase().trim();
  if (!code) {
    return {
      ok: false,
      status: 404,
      message: `Không tìm thấy phòng "${code}". Vui lòng kiểm tra lại mã phòng.`,
    };
  }

  return withRoomLock(code, async () => {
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
    const existingSeat = findSeatByClientId(room, clientId);
    const existingSession = existingSeat !== null || room.resumeTokens.has(clientId);
    const existingUid =
      existingSeat !== null
        ? room.seatUids[existingSeat]
        : (room.clientUids.get(clientId) ?? null);
    const identityUid = params.identityUid ?? null;
    if (existingSession && existingUid && identityUid && existingUid !== identityUid) {
      return { ok: false, status: 403, message: 'Tài khoản này không khớp với chủ sở hữu ghế.' };
    }
    const sameAccountSeat = identityUid
      ? CLOCKWISE_SEATS.find((seat) => room.seatUids[seat] === identityUid && room.seats[seat].occupantClientId !== clientId)
      : undefined;
    if (existingSession && !hasValidResumeToken(room.resumeTokens.get(clientId), params.resumeToken)) {
      return {
        ok: false,
        status: 403,
        message: 'Không thể khôi phục ghế trong phòng: mã khôi phục không hợp lệ hoặc đã hết hiệu lực.',
      };
    }

    if (params.ws && params.ws.readyState !== WebSocket.OPEN) {
      return {
        ok: false,
        status: 499,
        message: 'Kết nối đã đóng trước khi hoàn tất tham gia phòng.',
      };
    }

    // Stage all mutations in isolated copies so a persistence failure leaves live
    // tokens, sockets, and room state completely intact for safe retry.
    const stagedSeats = { ...room.seats };
    for (const s of CLOCKWISE_SEATS) {
      stagedSeats[s] = { ...room.seats[s] };
    }
    const stagedSeatUids: Record<SeatIndex, string | null> = { ...room.seatUids };
    const stagedClientUids = new Map(room.clientUids);
    const stagedResumeTokens = new Map(room.resumeTokens);
    stagedClientUids.set(clientId, identityUid ?? (existingSeat !== null ? room.seatUids[existingSeat] : null));

    let mySeat = existingSeat;
    let resumeToken: string | undefined;
    let stagedGameState = room.gameState;

    if (mySeat !== null) {
      if (identityUid && !stagedSeatUids[mySeat]) {
        stagedSeatUids[mySeat] = identityUid;
      }
      resumeToken = createResumeToken();
      stagedResumeTokens.set(clientId, hashResumeToken(resumeToken));
      stagedSeats[mySeat] = {
        ...stagedSeats[mySeat],
        connected: true,
        name: cleanName,
      };
      if (stagedGameState) {
        stagedGameState = {
          ...stagedGameState,
          players: {
            ...stagedGameState.players,
            [mySeat]: {
              ...stagedGameState.players[mySeat],
              control: 'human',
              name: cleanName,
            },
          },
        };
      }
    } else if (room.status === 'LOBBY') {
      const openHuman = CLOCKWISE_SEATS.find(
        (s) => stagedSeats[s].control === 'human' && !stagedSeats[s].occupantClientId
      );
      const fallbackBot = CLOCKWISE_SEATS.find(
        (s) => stagedSeats[s].control === 'bot' && !stagedSeats[s].occupantClientId
      );
      const chosen = sameAccountSeat !== undefined ? null : openHuman ?? fallbackBot ?? null;
      if (chosen !== null) {
        stagedSeats[chosen] = {
          seat: chosen,
          control: 'human',
          name: cleanName,
          character: stagedSeats[chosen].character ?? DEFAULT_SEAT_CHARACTERS[chosen],
          occupantClientId: clientId,
          connected: true,
        };
        mySeat = chosen;
        stagedSeatUids[chosen] = identityUid;
        resumeToken = createResumeToken();
        stagedResumeTokens.set(clientId, hashResumeToken(resumeToken));
      }
    }

    if (!resumeToken) {
      resumeToken = createResumeToken();
      stagedResumeTokens.set(clientId, hashResumeToken(resumeToken));
    }

    const stagedHostClientId = resolveHostClientIdForJoin(room, stagedSeats, clientId, now);
    const stagedChat = [
      ...room.chat,
      {
        id: `join_${now}_${randomUUID().slice(0, 8)}`,
        seat: mySeat,
        sender: cleanName,
        text:
          mySeat !== null
            ? `${cleanName} đã vào bàn (${SEAT_THEMES[mySeat].name}).`
            : `${cleanName} đang xem trận đấu.`,
        timestamp: now,
      },
    ].slice(-40);

    const stagedRecord = toPersistedRoomFromState({
      roomCode: room.roomCode,
      hostClientId: stagedHostClientId,
      status: room.status,
      diceMode: room.diceMode,
      seats: stagedSeats,
      gameState: stagedGameState,
      chat: stagedChat,
      resumeTokens: stagedResumeTokens,
      seatUids: stagedSeatUids,
      clientUids: stagedClientUids,
      creatorIp: room.creatorIp,
      matchId: room.matchId,
      resultRecorded: room.resultRecorded,
      updatedAt: now,
    });

    try {
      await persistRoomRecord(room.roomCode, stagedRecord);
    } catch {
      return {
        ok: false,
        status: 503,
        message: 'Không thể lưu trạng thái phòng. Vui lòng thử lại.',
      };
    }

    if (rooms.get(code) !== room) {
      return {
        ok: false,
        status: 404,
        message: `Không tìm thấy phòng "${code}". Vui lòng kiểm tra lại mã phòng.`,
      };
    }

    // Commit phase: persistence succeeded, so atomically swap sockets, tokens, and room state.
    if (params.ws) {
      const previousSocket = room.clients.get(clientId);
      if (previousSocket && previousSocket !== params.ws) {
        previousSocket.close(4001, 'Session resumed on another connection');
      }
      if (params.ws.readyState === WebSocket.OPEN) {
        room.clients.set(clientId, params.ws);
      } else if (mySeat !== null) {
        stagedSeats[mySeat] = { ...stagedSeats[mySeat], connected: false };
      }
    } else {
      room.httpClients.set(clientId, now);
    }

    room.hostClientId = stagedHostClientId;
    room.seats = stagedSeats;
    room.gameState = stagedGameState;
    room.chat = stagedChat;
    room.resumeTokens = stagedResumeTokens;
    room.seatUids = stagedSeatUids;
    room.clientUids = stagedClientUids;
    room.updatedAt = now;
    room.lastPlayerActivityAt = now;

    if (mySeat !== null && room.gameState && room.gameState.currentSeat === mySeat && room.gameState.phase !== 'NO_MOVES') {
      clearRoomTimer(room);
    }

    const allOccupiedHumansConnected = CLOCKWISE_SEATS.every((seat) =>
      room.seats[seat].control !== 'human' ||
      !room.seats[seat].occupantClientId ||
      room.seats[seat].connected
    );
    if (allOccupiedHumansConnected) {
      room.recoveryHoldUntil = 0;
      if (room.status === 'PLAYING') scheduleServerAutomation(room);
    }

    const snapshot = toSnapshot(room);
    const payload: ServerToClientMessage = { type: 'room:state', room: snapshot, event: 'chat' };
    for (const ws of room.clients.values()) sendToSocket(ws, payload);
    if (room.gameState?.phase === 'GAME_OVER' && !room.resultRecorded) {
      void broadcastRoom(room, 'chat');
    }

    return {
      ok: true,
      room,
      roomCode: code,
      clientId,
      mySeat,
      snapshot,
      ...(resumeToken ? { resumeToken } : {}),
    };
  });
}

function handleRoomAction(
  room: ServerRoom,
  activeClientId: string,
  msg: ClientToServerMessage,
  clientIp = 'unknown'
):
  | { ok: true; event?: RoomEventKind; left?: boolean; resumeToken?: string }
  | { ok: false; status: 400 | 403 | 409 | 429 | 503; message: string } {
  if (activeRoomStore && !persistenceHealthy) {
    return {
      ok: false,
      status: 503,
      message: 'Bộ nhớ phòng đang gặp sự cố. Các thao tác đã tạm khóa để tránh mất tiến trình; vui lòng thử lại sau.',
    };
  }
  const isMember = room.clientUids.has(activeClientId) || findSeatByClientId(room, activeClientId) !== null;
  if (!isMember) {
    return { ok: false, status: 403, message: 'Bạn chưa tham gia phòng này.' };
  }

  if (msg.type === 'room:leave') {
    const seat = findSeatByClientId(room, activeClientId);
    if (seat !== null) {
      room.seats[seat].occupantClientId = null;
      room.seats[seat].connected = false;
      room.seatUids[seat] = null;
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
    room.resumeTokens.delete(activeClientId);
    room.clientUids.delete(activeClientId);
    if (room.hostClientId === activeClientId) {
      reassignHostIfNeeded(room);
    }
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room);
    return { ok: true, left: true };
  }

  if (msg.type === 'room:claim_seat') {
    if (room.status !== 'LOBBY') {
      return { ok: false, status: 409, message: 'Chỉ có thể chọn ghế khi đang ở phòng chờ.' };
    }
    if (!isSeatIndex(msg.targetSeat)) {
      return { ok: false, status: 400, message: 'Ghế không hợp lệ.' };
    }
    const target = room.seats[msg.targetSeat];
    if (!target || target.occupantClientId !== null || target.control === 'off') {
      return { ok: false, status: 409, message: 'Ghế này không còn trống.' };
    }
    const oldSeat = findSeatByClientId(room, activeClientId);
    const myName = oldSeat !== null ? room.seats[oldSeat].name : 'Người chơi';
    const accountUid = room.clientUids.get(activeClientId) ?? (oldSeat !== null ? room.seatUids[oldSeat] : null);
    const anotherOwnedSeat = accountUid
      ? CLOCKWISE_SEATS.find((seat) => seat !== oldSeat && room.seatUids[seat] === accountUid && room.seats[seat].occupantClientId !== null)
      : undefined;
    if (anotherOwnedSeat !== undefined) {
      return { ok: false, status: 403, message: 'Tài khoản này đã sở hữu ghế khác trong phòng.' };
    }
    if (oldSeat !== null) {
      room.seats[oldSeat] = {
        seat: oldSeat,
        control: 'human',
        name: `Chờ bạn (${SEAT_THEMES[oldSeat].name})`,
        character: room.seats[oldSeat].character ?? DEFAULT_SEAT_CHARACTERS[oldSeat],
        occupantClientId: null,
        connected: false,
      };
      room.seatUids[oldSeat] = null;
    }
    room.seats[msg.targetSeat] = {
      seat: msg.targetSeat,
      control: 'human',
      name: myName,
      character: room.seats[msg.targetSeat].character ?? DEFAULT_SEAT_CHARACTERS[msg.targetSeat],
      occupantClientId: activeClientId,
      connected: true,
    };
    room.seatUids[msg.targetSeat] = accountUid;
    const resumeToken = createResumeToken();
    room.resumeTokens.set(activeClientId, hashResumeToken(resumeToken));
    room.clientUids.set(activeClientId, accountUid);
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room);
    return { ok: true, resumeToken };
  }

  if (msg.type === 'room:configure_seat') {
    if (room.hostClientId !== activeClientId) {
      return { ok: false, status: 403, message: 'Chỉ chủ phòng mới có quyền cấu hình ghế.' };
    }
    if (room.status !== 'LOBBY') {
      return { ok: false, status: 409, message: 'Chỉ có thể cấu hình ghế khi đang ở phòng chờ.' };
    }
    if (!isSeatIndex(msg.seat) || !isSeatControl(msg.control)) {
      return { ok: false, status: 400, message: 'Thông tin cấu hình ghế không hợp lệ.' };
    }
    const info = room.seats[msg.seat];
    if (!info || info.occupantClientId !== null) {
      return { ok: false, status: 409, message: 'Không thể thay đổi ghế đang có người ngồi.' };
    }
    info.control = msg.control;
    info.name =
      msg.control === 'bot'
        ? `Máy ${SEAT_THEMES[msg.seat].name}`
        : msg.control === 'off'
          ? 'Trống'
          : `Chờ bạn (${SEAT_THEMES[msg.seat].name})`;
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room);
    return { ok: true };
  }

  if (msg.type === 'room:set_seat_character') {
    if (room.status !== 'LOBBY') {
      return { ok: false, status: 409, message: 'Chỉ có thể đổi nhân vật khi đang ở phòng chờ.' };
    }
    if (!isSeatIndex(msg.seat) || !isCharacterId(msg.character)) {
      return { ok: false, status: 400, message: 'Thông tin nhân vật hoặc ghế không hợp lệ.' };
    }
    const info = room.seats[msg.seat];
    if (!info) {
      return { ok: false, status: 400, message: 'Ghế không tồn tại.' };
    }
    const canEdit =
      room.hostClientId === activeClientId || info.occupantClientId === activeClientId;
    if (!canEdit) {
      return { ok: false, status: 403, message: 'Bạn không có quyền đổi nhân vật của ghế này.' };
    }
    info.character = msg.character;
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room);
    return { ok: true };
  }

  if (msg.type === 'room:set_dice_mode') {
    if (room.hostClientId !== activeClientId) {
      return { ok: false, status: 403, message: 'Chỉ chủ phòng mới có quyền đổi chế độ xúc xắc.' };
    }
    if (room.status !== 'LOBBY') {
      return { ok: false, status: 409, message: 'Chỉ có thể đổi chế độ xúc xắc khi đang ở phòng chờ.' };
    }
    if (msg.diceMode !== 'one' && msg.diceMode !== 'two') {
      return { ok: false, status: 400, message: 'Chế độ xúc xắc không hợp lệ.' };
    }
    room.diceMode = msg.diceMode;
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room);
    return { ok: true };
  }

  if (msg.type === 'room:start') {
    if (room.hostClientId !== activeClientId) {
      return { ok: false, status: 403, message: 'Chỉ chủ phòng mới có quyền bắt đầu trận đấu.' };
    }
    if (room.status !== 'LOBBY') {
      return { ok: false, status: 409, message: 'Trận đấu đã bắt đầu.' };
    }
    const players = buildPlayersForRoom(room.seats);
    const activeCount = CLOCKWISE_SEATS.filter((s) => players[s].control !== 'off').length;
    if (activeCount < 2) {
      return { ok: false, status: 400, message: 'Cần ít nhất 2 người chơi hoặc máy để bắt đầu.' };
    }
    room.status = 'PLAYING';
    room.matchId = randomUUID();
    room.resultRecorded = false;
    room.resultRecording = null;
    room.gameState = createInitialGameState({
      diceMode: room.diceMode,
      players,
      startingSeat: 3,
    });
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room);
    scheduleServerAutomation(room);
    return { ok: true };
  }

  if (msg.type === 'game:restart') {
    if (room.hostClientId !== activeClientId) {
      return { ok: false, status: 403, message: 'Chỉ chủ phòng mới có quyền khởi động lại trận đấu.' };
    }
    if (room.gameState?.phase === 'GAME_OVER' && !room.resultRecorded) {
      return { ok: false, status: 409, message: 'Kết quả trận đấu đang được xác minh và lưu. Vui lòng thử lại sau ít giây.' };
    }
    clearRoomTimer(room);
    if (msg.backToLobby) {
      room.status = 'LOBBY';
      room.gameState = null;
      room.matchId = null;
      room.resultRecorded = false;
      room.resultRecording = null;
      room.lastPlayerActivityAt = Date.now();
      broadcastRoom(room);
      return { ok: true };
    }
    const players = buildPlayersForRoom(room.seats);
    room.status = 'PLAYING';
    room.matchId = randomUUID();
    room.resultRecorded = false;
    room.resultRecording = null;
    room.gameState = createInitialGameState({
      diceMode: room.diceMode,
      players,
      startingSeat: 3,
    });
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room);
    scheduleServerAutomation(room);
    return { ok: true };
  }

  if (msg.type === 'game:roll') {
    if (room.status !== 'PLAYING' || !room.gameState) {
      return { ok: false, status: 409, message: 'Trận đấu chưa sẵn sàng để tung xúc xắc.' };
    }
    const gs = room.gameState;
    const mySeat = findSeatByClientId(room, activeClientId);
    if (mySeat === null) {
      return { ok: false, status: 403, message: 'Chỉ người chơi trong bàn mới có thể tung xúc xắc.' };
    }
    if (gs.currentSeat !== mySeat || gs.phase !== 'ROLL') {
      return { ok: false, status: 409, message: 'Hiện chưa phải lượt tung xúc xắc của bạn.' };
    }

    const dice = rollCryptographicDice(gs.diceMode);
    room.gameState = applyRoll(gs, dice);
    room.lastPlayerActivityAt = Date.now();
    broadcastRoom(room, 'rolled');
    scheduleServerAutomation(room);
    return { ok: true, event: 'rolled' };
  }

  if (msg.type === 'game:move') {
    if (room.status !== 'PLAYING' || !room.gameState) {
      return { ok: false, status: 409, message: 'Trận đấu chưa sẵn sàng để đi quân.' };
    }
    if (!msg.move || typeof msg.move !== 'object') {
      return { ok: false, status: 400, message: 'Dữ liệu nước đi không hợp lệ.' };
    }
    const gs = room.gameState;
    const mySeat = findSeatByClientId(room, activeClientId);
    if (mySeat === null) {
      return { ok: false, status: 403, message: 'Chỉ người chơi trong bàn mới có thể đi quân.' };
    }
    if (gs.currentSeat !== mySeat || gs.phase !== 'MOVE') {
      return { ok: false, status: 409, message: 'Hiện chưa phải lượt đi quân của bạn.' };
    }

    try {
      const hadKick = Boolean(msg.move.kicks);
      room.gameState = applyMove(gs, msg.move);
      const ev: RoomEventKind = room.gameState.winner !== null ? 'won' : hadKick ? 'kicked' : 'moved';
      room.lastPlayerActivityAt = Date.now();
      broadcastRoom(room, ev);
      scheduleServerAutomation(room);
      return { ok: true, event: ev };
    } catch {
      return { ok: false, status: 400, message: 'Nước đi không hợp lệ.' };
    }
  }

  if (msg.type === 'chat:send') {
    const now = Date.now();
    const lastChatAt = room.lastChatAtByClient.get(activeClientId) ?? 0;
    if (now - lastChatAt < 350) {
      return { ok: false, status: 429, message: 'Bạn gửi tin nhắn quá nhanh.' };
    }
    if (!consumeRateLimit(chatIpRateLimits, clientIp, CHAT_IP_LIMIT_PER_MINUTE, 60_000, now)) {
      return { ok: false, status: 429, message: 'Bạn gửi tin nhắn quá nhanh. Vui lòng thử lại sau.' };
    }

    const text = typeof msg.text === 'string' ? msg.text.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
    if (!text) {
      return { ok: false, status: 400, message: 'Nội dung tin nhắn không được để trống.' };
    }
    room.lastChatAtByClient.set(activeClientId, now);
    const seat = findSeatByClientId(room, activeClientId);
    const sender = seat !== null ? room.seats[seat].name : 'Khán giả';
    room.chat.push({
      id: `c_${now}_${randomUUID().slice(0, 8)}`,
      seat,
      sender,
      text,
      timestamp: now,
    });
    room.chat = room.chat.slice(-40);
    room.lastPlayerActivityAt = now;
    broadcastRoom(room, 'chat');
    return { ok: true, event: 'chat' };
  }

  return { ok: false, status: 400, message: 'Thao tác không được hỗ trợ.' };
}

// Periodically clean up empty stale rooms (> 2 hours idle)
const roomCleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const activeClients = hasActiveRoomClients(room, now, HTTP_PRESENCE_TTL_MS);
    if (isRoomAbandoned(room.lastPlayerActivityAt, activeClients, now, ROOM_TTL_MS)) {
      clearRoomTimer(room);
      rooms.delete(code);
      void deletePersistedRoom(code).catch((error) => console.error('Could not delete expired room:', code, error));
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
  return first.split(',')[0].trim().toLowerCase().replace(/:(80|443)$/, '');
}

function isSameOriginRequest(req: http.IncomingMessage, reqOrigin: string): boolean {
  if (!reqOrigin) return false;
  let originHost = '';
  try {
    originHost = new URL(reqOrigin).host.toLowerCase().replace(/:(80|443)$/, '');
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
  roomStore?: RoomStore | null;
}

export async function startServer(options: StartServerOptions = {}) {
  const isDevRuntime = process.env.NODE_ENV !== 'production' && options.roomStore === undefined;
  const persistenceRequired =
    process.env.ROOM_PERSISTENCE_REQUIRED === 'true' && !isDevRuntime && options.roomStore === undefined;
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  const missingCredFile = Boolean(credPath && !fs.existsSync(credPath));

  if (options.roomStore !== undefined) {
    activeRoomStore = options.roomStore;
  } else if (process.env.ROOM_PERSISTENCE_ENABLED === 'true') {
    if (!persistenceRequired && missingCredFile) {
      console.warn(
        `ROOM_PERSISTENCE_ENABLED=true but GOOGLE_APPLICATION_CREDENTIALS file does not exist (${credPath}); falling back to memory-only room store.`
      );
      activeRoomStore = null;
    } else {
      activeRoomStore = createFirestoreRoomStore();
    }
  } else {
    activeRoomStore = null;
  }

  persistenceHealthy = true;
  if (activeRoomStore) {
    try {
      await restorePersistedRooms(activeRoomStore);
    } catch (error) {
      if (!persistenceRequired) {
        console.warn(
          'Could not restore persisted rooms from Firestore; falling back to memory-only room store:',
          error instanceof Error ? error.message : error
        );
        activeRoomStore = null;
        rooms.clear();
      } else {
        throw error;
      }
    }
  } else if (persistenceRequired) {
    throw new Error('ROOM_PERSISTENCE_REQUIRED is true but no room store is configured.');
  }

  let isServerClosing = false;
  const app = express();
  const server = http.createServer(app);
  const createRoomRateLimits = new Map<string, RateLimitWindow>();
  const joinRoomRateLimits = new Map<string, RateLimitWindow>();
  const lookupRoomRateLimits = new Map<string, RateLimitWindow>();
  const snapshotRateLimits = new Map<string, RateLimitWindow>();
  const actionRateLimits = new Map<string, RateLimitWindow>();
  const wsTicketIpRateLimits = new Map<string, RateLimitWindow>();
  const wsTicketUidRateLimits = new Map<string, RateLimitWindow>();
  const wsConnectionCountsByIp = new Map<string, number>();
  const wsMessageRateLimits = new Map<string, RateLimitWindow>();
  const wsIpMessageRateLimits = new Map<string, RateLimitWindow>();
  const wsAuthTickets = new Map<string, { uid: string; ip: string; expiresAt: number }>();
  const wsConnectionIps = new WeakMap<WebSocket, string>();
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
      const ip = getRequestIp(req);
      const ipConnections = wsConnectionCountsByIp.get(ip) ?? 0;
      if (wss.clients.size >= MAX_WS_CONNECTIONS || ipConnections >= MAX_WS_CONNECTIONS_PER_IP) {
        socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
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
        wsConnectionIps.set(ws, ip);
        wsConnectionCountsByIp.set(ip, (wsConnectionCountsByIp.get(ip) ?? 0) + 1);
        wss.emit('connection', ws, req);
      });
      return;
    }
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
  });

  app.set('trust proxy', 1);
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
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Room-Resume-Token, Authorization');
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

  app.post('/api/ws-ticket', async (req, res) => {
    const ip = getRequestIp(req);
    if (!consumeRateLimit(wsTicketIpRateLimits, ip, 20, 10 * 60_000)) {
      res.status(429).json({ message: 'Bạn đã yêu cầu quá nhiều phiên kết nối. Vui lòng thử lại sau.' });
      return;
    }
    try {
      const uid = await verifyOptionalRequestIdentity(req);
      if (!uid) { res.status(401).json({ message: 'Cần đăng nhập để xác thực kết nối.' }); return; }
      if (!consumeRateLimit(wsTicketUidRateLimits, uid, 30, 10 * 60_000)) {
        res.status(429).json({ message: 'Tài khoản đã yêu cầu quá nhiều phiên kết nối. Vui lòng thử lại sau.' });
        return;
      }
      if (wsAuthTickets.size >= 10_000) {
        const now = Date.now();
        for (const [value, entry] of wsAuthTickets.entries()) if (entry.expiresAt <= now) wsAuthTickets.delete(value);
        if (wsAuthTickets.size >= 10_000) {
          res.status(503).json({ message: 'Máy chủ xác thực đang bận. Vui lòng thử lại sau.' }); return;
        }
      }
      const ticket = randomBytes(32).toString('hex');
      wsAuthTickets.set(ticket, { uid, ip, expiresAt: Date.now() + 60_000 });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ticket, expiresIn: 60 });
    } catch (error) {
      console.warn('WebSocket ticket verification failed:', error);
      res.status(401).json({ message: 'Phiên đăng nhập không hợp lệ hoặc chưa xác minh email.' });
    }
  });

  app.get('/api/health', (_req, res) => {
    const ok = !activeRoomStore || persistenceHealthy;
    res.status(ok ? 200 : 503).json({
      ok,
      activeRooms: rooms.size,
      roomPersistence: activeRoomStore ? (persistenceHealthy ? 'firestore' : 'degraded') : 'memory-only',
    });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const ip = getRequestIp(req);
    if (!consumeRateLimit(lookupRoomRateLimits, ip, 60, 60_000)) {
      res.status(429).json({ exists: false, message: 'Quá nhiều lượt tra cứu mã phòng.' });
      return;
    }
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

  const handleIdempotentRoomCreate = async (params: {
    playerName: unknown;
    diceMode: unknown;
    clientId: unknown;
    seatCharacters?: Record<SeatIndex, CharacterId>;
    requestId?: unknown;
    identityUid: string | null;
    ip: string;
    ws?: WebSocket;
  }): Promise<
    | {
        ok: true;
        deduplicated: boolean;
        roomCode: string;
        clientId: string;
        mySeat: SeatIndex;
        resumeToken: string;
        snapshot: RoomSnapshot;
      }
    | { ok: false; status: number; message: string }
  > => {
    const cleanClientId = sanitizeClientId(params.clientId);
    const cleanRequestId = sanitizeRequestId(params.requestId);
    const dedupKey = cleanRequestId ? `${cleanClientId}::${cleanRequestId}` : null;

    const executeCreate = async () => {
      const now = Date.now();
      for (const [key, entry] of recentCreateRequests.entries()) {
        if (entry.expiresAt <= now || !rooms.has(entry.roomCode)) {
          recentCreateRequests.delete(key);
        }
      }

      if (dedupKey) {
        const cached = recentCreateRequests.get(dedupKey);
        const existingRoom = cached ? rooms.get(cached.roomCode) : undefined;
        if (
          cached &&
          existingRoom &&
          existingRoom.hostClientId === cached.clientId &&
          cached.identityUid === params.identityUid
        ) {
          if (params.ws) {
            if (params.ws.readyState !== WebSocket.OPEN) {
              return { ok: false as const, status: 499, message: 'Kết nối đã đóng trước khi hoàn tất tạo phòng.' };
            }
            const previousSocket = existingRoom.clients.get(cached.clientId);
            if (previousSocket && previousSocket !== params.ws) {
              previousSocket.close(4001, 'Session resumed on another connection');
            }
            existingRoom.clients.set(cached.clientId, params.ws);
          } else {
            existingRoom.httpClients.set(cached.clientId, now);
          }
          existingRoom.seats[cached.mySeat].connected = true;
          existingRoom.lastPlayerActivityAt = now;
          return {
            ok: true as const,
            deduplicated: true,
            roomCode: existingRoom.roomCode,
            clientId: cached.clientId,
            mySeat: cached.mySeat,
            resumeToken: cached.resumeToken,
            snapshot: toSnapshot(existingRoom),
          };
        }
      }

      if (!consumeRateLimit(createRoomRateLimits, params.ip, 6, 10 * 60_000)) {
        return {
          ok: false as const,
          status: 429,
          message: 'Bạn đã tạo phòng quá thường xuyên. Vui lòng thử lại sau.',
        };
      }
      const capacityError = getRoomCapacityError(params.ip);
      if (capacityError) {
        return { ok: false as const, status: 429, message: capacityError };
      }
      if (activeRoomStore && !persistenceHealthy) {
        return {
          ok: false as const,
          status: 503,
          message: 'Bộ nhớ phòng đang gặp sự cố. Vui lòng thử lại sau.',
        };
      }

      const created = createServerRoom({
        playerName: params.playerName,
        diceMode: params.diceMode,
        clientId: cleanClientId,
        seatCharacters: params.seatCharacters,
        identityUid: params.identityUid,
        creatorIp: params.ip,
        ws: params.ws,
      });
      try {
        await persistRoom(created.room);
      } catch {
        rooms.delete(created.roomCode);
        return {
          ok: false as const,
          status: 503,
          message: 'Không thể lưu phòng vào bộ nhớ bền vững. Vui lòng thử lại.',
        };
      }

      if (dedupKey) {
        if (recentCreateRequests.size >= 2000) {
          const oldestKey = recentCreateRequests.keys().next().value;
          if (oldestKey) recentCreateRequests.delete(oldestKey);
        }
        recentCreateRequests.set(dedupKey, {
          roomCode: created.roomCode,
          clientId: created.clientId,
          mySeat: created.mySeat,
          resumeToken: created.resumeToken,
          identityUid: params.identityUid,
          expiresAt: Date.now() + CREATE_DEDUP_TTL_MS,
        });
      }

      return {
        ok: true as const,
        deduplicated: false,
        roomCode: created.roomCode,
        clientId: created.clientId,
        mySeat: created.mySeat,
        resumeToken: created.resumeToken,
        snapshot: created.snapshot,
      };
    };

    return dedupKey ? withCreateLock(dedupKey, executeCreate) : executeCreate();
  };

  app.post('/api/rooms', async (req, res) => {
    const ip = getRequestIp(req);
    let identityUid: string | null;
    try { identityUid = await verifyOptionalRequestIdentity(req); }
    catch { res.status(401).json({ type: 'room:error', message: 'Phiên đăng nhập không hợp lệ hoặc email chưa được xác minh.' }); return; }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      playerName?: unknown;
      diceMode?: unknown;
      clientId?: unknown;
      seatCharacters?: Record<SeatIndex, CharacterId>;
      requestId?: unknown;
    };
    const outcome = await handleIdempotentRoomCreate({
      playerName: body.playerName,
      diceMode: body.diceMode,
      clientId: body.clientId,
      seatCharacters: body.seatCharacters,
      requestId: body.requestId,
      identityUid,
      ip,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ type: 'room:error', message: outcome.message });
      return;
    }
    res.status(outcome.deduplicated ? 200 : 201).json({
      type: 'room:joined',
      roomCode: outcome.roomCode,
      clientId: outcome.clientId,
      mySeat: outcome.mySeat,
      resumeToken: outcome.resumeToken,
      room: outcome.snapshot,
    });
  });

  app.post('/api/rooms/:code/join', async (req, res) => {
    const ip = getRequestIp(req);
    if (!consumeRateLimit(joinRoomRateLimits, ip, 40, 60_000)) {
      res.status(429).json({ type: 'room:error', message: 'Quá nhiều lượt tham gia hoặc thử mã phòng. Vui lòng chờ rồi thử lại.' }); return;
    }
    let identityUid: string | null;
    try { identityUid = await verifyOptionalRequestIdentity(req); }
    catch { res.status(401).json({ type: 'room:error', message: 'Phiên đăng nhập không hợp lệ hoặc email chưa được xác minh.' }); return; }
    const code = String(req.params.code || '').toUpperCase().trim();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      playerName?: unknown;
      clientId?: unknown;
      resumeToken?: unknown;
    };
    const joined = await joinServerRoom({
      roomCode: code,
      playerName: body.playerName,
      clientId: body.clientId,
      resumeToken: body.resumeToken,
      identityUid,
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
      ...(joined.resumeToken ? { resumeToken: joined.resumeToken } : {}),
      room: joined.snapshot,
    });
  });

  app.get('/api/rooms/:code/snapshot', async (req, res) => {
    const ip = getRequestIp(req);
    if (!consumeRateLimit(snapshotRateLimits, ip, 120, 60_000)) {
      res.status(429).json({ type: 'room:error', message: 'Quá nhiều lượt đồng bộ phòng. Vui lòng giảm tốc độ.' }); return;
    }
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ type: 'room:error', message: 'Phòng không còn tồn tại.' });
      return;
    }
    const clientId = parseExistingClientId(req.query.clientId);
    const rawResumeToken = typeof req.headers['x-room-resume-token'] === 'string' ? req.headers['x-room-resume-token'] : '';
    if (!clientId) {
      res.status(403).json({ type: 'room:error', message: 'Phiên khôi phục không hợp lệ.' });
      return;
    }

    const snapOutcome = await withRoomLock(room.roomCode, async () => {
      if (rooms.get(code) !== room) {
        return { kind: 'error' as const, status: 404, message: 'Phòng không còn tồn tại.' };
      }
      if (!hasConfirmedRoomSession(room, clientId, rawResumeToken)) {
        return { kind: 'error' as const, status: 403, message: 'Phiên khôi phục không hợp lệ.' };
      }
      const mySeat = findSeatByClientId(room, clientId);
      if (mySeat !== null && !room.seats[mySeat].connected) {
        room.seats[mySeat].connected = true;
        if (room.gameState) {
          room.gameState.players[mySeat].control = 'human';
          if (room.gameState.currentSeat === mySeat && room.gameState.phase !== 'NO_MOVES') {
            clearRoomTimer(room);
          }
        }
        broadcastRoom(room);
        try {
          await persistRoom(room);
        } catch {
          return { kind: 'error' as const, status: 503, message: 'Không thể lưu trạng thái kết nối.' };
        }
      }
      room.httpClients.set(clientId, Date.now());
      return { kind: 'ok' as const, mySeat, snapshot: toSnapshot(room) };
    });

    if (snapOutcome.kind === 'error') {
      res.status(snapOutcome.status).json({ type: 'room:error', message: snapOutcome.message });
      return;
    }
    res.json({
      type: 'room:state',
      room: snapOutcome.snapshot,
      mySeat: snapOutcome.mySeat,
    });
  });

  app.post('/api/rooms/:code/action', async (req, res) => {
    const ip = getRequestIp(req);
    if (!consumeRateLimit(actionRateLimits, ip, 120, 60_000)) {
      res.status(429).json({ type: 'room:error', message: 'Quá nhiều thao tác từ địa chỉ mạng này. Vui lòng giảm tốc độ.' }); return;
    }
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ type: 'room:error', message: 'Phòng không còn tồn tại.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      clientId?: unknown;
      resumeToken?: unknown;
      action?: ClientToServerMessage;
    };
    const clientId = parseExistingClientId(body.clientId);
    if (!clientId) {
      res.status(403).json({ type: 'room:error', message: 'Phiên người chơi không hợp lệ hoặc chưa tham gia phòng.' });
      return;
    }
    const clientIp = getRequestIp(req);
    const msg = body.action;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      res.status(400).json({ type: 'room:error', message: 'Dữ liệu không hợp lệ.' });
      return;
    }
    const actionOutcome = await withRoomLock(room.roomCode, async () => {
      if (rooms.get(code) !== room) {
        return { kind: 'error' as const, status: 404, message: 'Phòng không còn tồn tại.' };
      }
      if (!hasConfirmedRoomSession(room, clientId, body.resumeToken)) {
        return { kind: 'error' as const, status: 403, message: 'Phiên người chơi không hợp lệ hoặc bạn chưa tham gia phòng.' };
      }
      if (activeRoomStore && !persistenceHealthy) {
        try {
          await persistRoom(room);
        } catch {
          return { kind: 'error' as const, status: 503, message: 'Bộ nhớ phòng đang gặp sự cố. Vui lòng thử lại sau.' };
        }
      }
      const result = handleRoomAction(room, clientId, msg, clientIp);
      if (!result.ok) {
        return { kind: 'error' as const, status: result.status, message: result.message };
      }
      try {
        await persistRoom(room);
      } catch {
        return { kind: 'error' as const, status: 503, message: 'Không thể lưu thao tác. Vui lòng thử lại.' };
      }
      if (msg.type !== 'room:leave') {
        room.httpClients.set(clientId, Date.now());
      }
      return { kind: 'ok' as const, result };
    });
    if (actionOutcome.kind === 'error') {
      res.status(actionOutcome.status).json({ type: 'room:error', message: actionOutcome.message });
      return;
    }
    const { result } = actionOutcome;
    res.json({
      type: 'room:state',
      room: toSnapshot(room),
      mySeat: findSeatByClientId(room, clientId),
      event: result.event,
      left: Boolean(result.left),
      ...(result.resumeToken ? { resumeToken: result.resumeToken } : {}),
    });
  });

  // WebSocket heartbeat + HTTP fallback staleness check
  const heartbeatInterval = setInterval(() => {
    if (isServerClosing) return;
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
  heartbeatInterval.unref?.();

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    const connectionIp = wsConnectionIps.get(ws) ?? 'unknown';
    const connectionId = randomUUID();
    let authenticatedUid: string | null = null;
    let firstMessageSeen = false;
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let activeRoomCode: string | null = null;
    let activeClientId: string | null = null;

    let inboundQueue = Promise.resolve();
    const processMessage = async (raw: unknown) => {
      if (!consumeRateLimit(wsMessageRateLimits, connectionId, MAX_WS_MESSAGES_PER_SECOND, 1000) ||
          !consumeRateLimit(wsIpMessageRateLimits, connectionIp, MAX_WS_MESSAGES_PER_IP_PER_SECOND, 1000)) {
        sendToSocket(ws, { type: 'room:error', message: 'Kết nối gửi thao tác quá nhanh. Vui lòng giảm tốc độ.' });
        ws.close(4008, 'Rate limit exceeded');
        return;
      }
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
        if (firstMessageSeen || activeRoomCode || typeof msg.ticket !== 'string') {
          sendToSocket(ws, { type: 'room:error', message: 'Vé xác thực chỉ được gửi một lần ở đầu phiên.' });
          ws.close(4003, 'Invalid auth ticket sequence'); return;
        }
        firstMessageSeen = true;
        const ticketRecord = wsAuthTickets.get(msg.ticket);
        wsAuthTickets.delete(msg.ticket);
        if (!ticketRecord || ticketRecord.expiresAt <= Date.now() || ticketRecord.ip !== connectionIp) {
          // Authentication is optional for casual multiplayer. A ticket can
          // disappear after an instance restart or fail its IP binding when a
          // mobile client changes network/proxy path. Never grant an identity
          // from an invalid ticket, but keep the socket as an unauthenticated
          // guest instead of breaking room creation/join.
          authenticatedUid = null;
          return;
        }
        authenticatedUid = ticketRecord.uid;
        return;
      }
      firstMessageSeen = true;

      if (msg.type === 'room:create') {
        const outcome = await handleIdempotentRoomCreate({
          playerName: msg.playerName,
          diceMode: msg.diceMode,
          clientId: msg.clientId,
          seatCharacters: msg.seatCharacters,
          requestId: msg.requestId,
          identityUid: authenticatedUid,
          ip: connectionIp,
          ws,
        });
        if (!outcome.ok) {
          sendToSocket(ws, { type: 'room:error', message: outcome.message });
          return;
        }
        activeRoomCode = outcome.roomCode;
        activeClientId = outcome.clientId;

        sendToSocket(ws, {
          type: 'room:joined',
          roomCode: outcome.roomCode,
          clientId: outcome.clientId,
          mySeat: outcome.mySeat,
          resumeToken: outcome.resumeToken,
          room: outcome.snapshot,
        });
        return;
      }

      if (msg.type === 'room:join') {
        if (!consumeRateLimit(joinRoomRateLimits, connectionIp, 40, 60_000)) {
          sendToSocket(ws, { type: 'room:error', message: 'Quá nhiều lượt tham gia hoặc thử mã phòng. Vui lòng chờ rồi thử lại.' }); return;
        }
        const joined = await joinServerRoom({
          roomCode: msg.roomCode,
          playerName: msg.playerName,
          clientId: msg.clientId,
          resumeToken: msg.resumeToken,
          identityUid: authenticatedUid,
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
          ...(joined.resumeToken ? { resumeToken: joined.resumeToken } : {}),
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

      const actionResult = await withRoomLock(room.roomCode, async () => {
        if (activeRoomStore && !persistenceHealthy) {
          try {
            await persistRoom(room);
          } catch {
            return { kind: 'error' as const, message: 'Bộ nhớ phòng đang gặp sự cố. Vui lòng thử lại sau.' };
          }
        }
        const result = handleRoomAction(room, activeClientId!, msg, connectionIp);
        if (!result.ok) {
          return { kind: 'error' as const, message: result.message };
        }
        try {
          await persistRoom(room);
        } catch {
          return { kind: 'error' as const, message: 'Không thể lưu trạng thái phòng. Vui lòng thử lại.' };
        }
        return { kind: 'ok' as const, result };
      });
      if (actionResult.kind === 'error') {
        sendToSocket(ws, { type: 'room:error', message: actionResult.message });
        return;
      }
      const { result } = actionResult;
      if (result.resumeToken) sendToSocket(ws, {
        type: 'room:resume_token',
        roomCode: room.roomCode,
        clientId: activeClientId,
        resumeToken: result.resumeToken,
      });
      if (result.left) {
        activeRoomCode = null;
      }
    };

    ws.on('message', (raw) => {
      inboundQueue = inboundQueue.then(() => processMessage(raw)).catch((error) => {
        console.error('WebSocket message handling failed:', error);
        sendToSocket(ws, { type: 'room:error', message: 'Có lỗi khi xử lý thao tác. Vui lòng thử lại.' });
      });
    });

    ws.on('close', () => {
      const currentConnections = wsConnectionCountsByIp.get(connectionIp) ?? 0;
      if (currentConnections <= 1) wsConnectionCountsByIp.delete(connectionIp);
      else wsConnectionCountsByIp.set(connectionIp, currentConnections - 1);
      wsMessageRateLimits.delete(connectionId);
      if (isServerClosing || !activeRoomCode || !activeClientId) return;
      const closingRoomCode = activeRoomCode;
      const closingClientId = activeClientId;
      void withRoomLock(closingRoomCode, async () => {
        if (isServerClosing) return;
        const room = rooms.get(closingRoomCode);
        if (!room) return;
        if (room.clients.get(closingClientId) !== ws) return;
        room.clients.delete(closingClientId);
        const seat = findSeatByClientId(room, closingClientId);
        if (seat !== null && !isClientConnected(room, closingClientId)) {
          room.seats[seat].connected = false;
        }
        if (room.hostClientId === closingClientId) {
          reassignHostIfNeeded(room);
        }
        if (room.status === 'PLAYING') {
          scheduleServerAutomation(room);
        }
        await broadcastRoom(room);
      });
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

  const envPort = Number(process.env.PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT || 3000);
  const resolvedEnvPort =
    process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
      ? defaultAppPort
      : Number.isFinite(envPort) && envPort > 0
        ? envPort
        : defaultAppPort;
  const requestedPort = options.port ?? resolvedEnvPort;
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

  const closeServer = async () => {
    isServerClosing = true;
    clearInterval(heartbeatInterval);
    clearInterval(roomCleanupInterval);
    for (const room of rooms.values()) clearRoomTimer(room);
    await Promise.all([...rooms.values()].map((room) => persistRoom(room).catch(() => undefined)));
    for (const room of rooms.values()) clearRoomTimer(room);
    rooms.clear();
    for (const client of wss.clients) client.terminate();
    await new Promise<void>((resolve) => {
      wss.close(() => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    });
    await Promise.allSettled([...roomPersistQueues.values(), ...roomOperationQueues.values(), ...createRequestQueues.values()]);
    roomPersistQueues.clear();
    roomOperationQueues.clear();
    createRequestQueues.clear();
    recentCreateRequests.clear();
    activeRoomStore = null;
  };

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
