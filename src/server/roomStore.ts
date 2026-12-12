import { Timestamp } from '@google-cloud/firestore';
import type { RoomSnapshot } from '../game/protocol.ts';
import { getFirebaseAdminServices } from './firebaseAdmin.ts';

export interface PersistedRoomRecord {
  schemaVersion: 1;
  snapshot: RoomSnapshot;
  /** SHA-256 hashes of private seat recovery credentials. Never included in RoomSnapshot or client broadcasts. */
  resumeTokens: Record<string, string>;
  /** Private account bindings and quota metadata; never included in client snapshots. */
  seatUids?: Partial<Record<0 | 1 | 2 | 3, string | null>>;
  clientUids?: Record<string, string | null>;
  creatorIp?: string | null;
  creatorUid?: string | null;
  lastPlayerActivityAt?: number;
  matchId?: string | null;
  resultRecorded?: boolean;
  updatedAt: number;
  expiresAt: number;
}

export interface RoomStore {
  loadActive(now: number): Promise<PersistedRoomRecord[]>;
  save(record: PersistedRoomRecord): Promise<void>;
  delete(roomCode: string): Promise<void>;
  deleteExpired(now: number): Promise<number>;
}

/**
 * Firestore-backed authoritative room snapshots.
 *
 * The browser Firestore client is intentionally not used here. The Admin
 * server identity bypasses client Rules; the collection remains denied to
 * browser reads/writes by the repository's default-deny Rules.
 */
export function createFirestoreRoomStore(): RoomStore {
  const collectionName = process.env.FIRESTORE_ROOMS_COLLECTION || 'onlineRooms';
  const firestore = getFirebaseAdminServices().firestore;
  const collection = firestore.collection(collectionName);

  return {
    async loadActive(now: number): Promise<PersistedRoomRecord[]> {
      const result = await collection
        .where('expiresAt', '>', Timestamp.fromMillis(now))
        .limit(500)
        .get();

      return result.docs.flatMap((doc) => {
        const value = doc.data();
        if (
          value.schemaVersion !== 1 ||
          !value.snapshot ||
          value.snapshot.roomCode !== doc.id ||
          typeof value.snapshot.hostClientId !== 'string' ||
          !value.snapshot.seats ||
          !value.resumeTokens ||
          typeof value.resumeTokens !== 'object'
        ) {
          console.warn(`Skipping invalid persisted room document: ${doc.id}`);
          return [];
        }

        const updatedAt =
          value.updatedAt instanceof Timestamp
            ? value.updatedAt.toMillis()
            : typeof value.updatedAt === 'number'
              ? value.updatedAt
              : now;
        const expiresAt =
          value.expiresAt instanceof Timestamp
            ? value.expiresAt.toMillis()
            : typeof value.expiresAt === 'number'
              ? value.expiresAt
              : 0;
        if (expiresAt <= now) return [];

        return [{
          schemaVersion: 1 as const,
          snapshot: value.snapshot as RoomSnapshot,
          resumeTokens: value.resumeTokens as Record<string, string>,
          seatUids: (value.seatUids ?? {}) as PersistedRoomRecord['seatUids'],
          clientUids: (value.clientUids ?? {}) as Record<string, string | null>,
          creatorIp: typeof value.creatorIp === 'string' ? value.creatorIp : null,
          creatorUid: typeof value.creatorUid === 'string' ? value.creatorUid : null,
          lastPlayerActivityAt:
            value.lastPlayerActivityAt instanceof Timestamp
              ? value.lastPlayerActivityAt.toMillis()
              : typeof value.lastPlayerActivityAt === 'number'
                ? value.lastPlayerActivityAt
                : updatedAt,
          matchId: typeof value.matchId === 'string' ? value.matchId : null,
          resultRecorded: value.resultRecorded === true,
          updatedAt,
          expiresAt,
        }];
      });
    },

    async save(record: PersistedRoomRecord): Promise<void> {
      await collection.doc(record.snapshot.roomCode).set({
        schemaVersion: 1,
        snapshot: record.snapshot,
        resumeTokens: record.resumeTokens,
        ...(record.seatUids ? { seatUids: record.seatUids } : {}),
        ...(record.clientUids ? { clientUids: record.clientUids } : {}),
        ...(record.creatorIp ? { creatorIp: record.creatorIp } : {}),
        ...(record.creatorUid !== undefined ? { creatorUid: record.creatorUid } : {}),
        ...(record.lastPlayerActivityAt !== undefined
          ? { lastPlayerActivityAt: Timestamp.fromMillis(record.lastPlayerActivityAt) }
          : {}),
        ...(record.matchId ? { matchId: record.matchId } : {}),
        resultRecorded: record.resultRecorded === true,
        updatedAt: Timestamp.fromMillis(record.updatedAt),
        expiresAt: Timestamp.fromMillis(record.expiresAt),
      });
    },

    async delete(roomCode: string): Promise<void> {
      await collection.doc(roomCode).delete();
    },

    async deleteExpired(now: number): Promise<number> {
      const expired = await collection
        .where('expiresAt', '<=', Timestamp.fromMillis(now))
        .limit(500)
        .get();
      if (expired.empty) return 0;
      const batch = firestore.batch();
      for (const doc of expired.docs) batch.delete(doc.ref);
      await batch.commit();
      return expired.size;
    },
  };
}
