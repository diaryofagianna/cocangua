import { Firestore, Timestamp } from '@google-cloud/firestore';
import type { RoomSnapshot } from '../game/protocol.ts';

export interface PersistedRoomRecord {
  schemaVersion: 1;
  snapshot: RoomSnapshot;
  /** SHA-256 hashes of private seat recovery credentials. Never included in RoomSnapshot or client broadcasts. */
  resumeTokens: Record<string, string>;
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
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    'ai-studio-applet-webapp-b8f8f';
  const databaseId =
    process.env.FIRESTORE_DATABASE_ID ||
    'ai-studio-cocangua-88f95c5a-4cc5-4ffc-bdaf-0d961bc3235a';
  const collectionName = process.env.FIRESTORE_ROOMS_COLLECTION || 'onlineRooms';
  const firestore = new Firestore({ projectId, databaseId });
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
