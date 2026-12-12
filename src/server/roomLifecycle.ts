export const ROOM_ABANDONED_TTL_MS = 30 * 60_000;
export const HTTP_PRESENCE_TTL_MS = 120_000;
export const WEBSOCKET_OPEN_STATE = 1;

export interface RoomPresenceForLifecycle {
  clients: ReadonlyMap<string, { readyState: number }>;
  httpClients: ReadonlyMap<string, number>;
  clientUids: ReadonlyMap<string, string | null>;
}

function getActiveClientIds(
  room: RoomPresenceForLifecycle,
  now: number,
  httpPresenceTtlMs: number
): Set<string> {
  const activeClientIds = new Set<string>();
  for (const [clientId, socket] of room.clients.entries()) {
    if (socket.readyState === WEBSOCKET_OPEN_STATE) activeClientIds.add(clientId);
  }
  for (const [clientId, lastSeen] of room.httpClients.entries()) {
    if (room.clientUids.has(clientId) && now - lastSeen < httpPresenceTtlMs) {
      activeClientIds.add(clientId);
    }
  }
  return activeClientIds;
}

export function hasActiveRoomClients(
  room: RoomPresenceForLifecycle,
  now: number,
  httpPresenceTtlMs = HTTP_PRESENCE_TTL_MS
): boolean {
  return getActiveClientIds(room, now, httpPresenceTtlMs).size > 0;
}

export function canAuthenticatedUserCloseRoom(
  creatorUid: string | null | undefined,
  requesterUid: string | null | undefined
): boolean {
  return Boolean(creatorUid && requesterUid && creatorUid === requesterUid);
}

export function hasActiveNonOwnerClients(
  room: RoomPresenceForLifecycle,
  ownerUid: string,
  now: number,
  httpPresenceTtlMs = HTTP_PRESENCE_TTL_MS
): boolean {
  for (const clientId of getActiveClientIds(room, now, httpPresenceTtlMs)) {
    if (room.clientUids.get(clientId) !== ownerUid) return true;
  }
  return false;
}

export function isRoomAbandoned(
  lastPlayerActivityAt: number,
  hasActiveClients: boolean,
  now: number,
  abandonedTtlMs = ROOM_ABANDONED_TTL_MS
): boolean {
  return !hasActiveClients && now - lastPlayerActivityAt >= abandonedTtlMs;
}
