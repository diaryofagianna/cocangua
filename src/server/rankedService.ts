import { createHash, randomBytes } from 'node:crypto';
import { FieldValue } from '@google-cloud/firestore';
import type { AppCheck } from 'firebase-admin/app-check';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from '@google-cloud/firestore';
import {
  applyMove,
  applyRoll,
  resolveNoMoves,
  type GameState,
  type MoveOption,
} from '../game/rules.ts';
import type { SeatIndex } from '../game/boardGeometry.ts';

const TICKET_TTL_MS = 60_000;
const INITIAL_RATING = 1000;
const ELO_K_FACTOR = 32;
const RATING_ALGORITHM = 'elo-multi-v1';
const RULES_VERSION = 'cocangua-rules-v1';

export interface VerifiedIdentity {
  uid: string;
  emailVerified: boolean;
}

export interface RankedParticipant {
  uid: string;
  seat: SeatIndex;
  displayName: string;
}

export type RankedEventInput =
  | { kind: 'roll'; dice: number[] }
  | { kind: 'move'; move: MoveOption }
  | { kind: 'resolve_no_moves' };

export type RankedCommandIntent =
  | { kind: 'roll' }
  | { kind: 'move'; move: MoveOption }
  | { kind: 'resolve_no_moves' };

export interface RankedAppendResult {
  seq: number;
  eventHash: string;
  duplicate: boolean;
  status: 'in_progress' | 'verification_pending';
}

export interface RankedFinalizationResult {
  status: 'rated' | 'already_rated';
  matchId: string;
  winnerUid: string;
  ratings: Array<{ uid: string; ratingBefore: number; ratingDelta: number; ratingAfter: number }>;
}

export interface RankedBackend {
  verifyIdentity(idToken: string, appCheckToken?: string): Promise<VerifiedIdentity>;
  issueWsTicket(identity: VerifiedIdentity): string;
  consumeWsTicket(ticket: string): VerifiedIdentity | null;
  createMatch(input: {
    matchId: string;
    seasonId: string;
    participants: RankedParticipant[];
    diceMode: GameState['diceMode'];
    initialState: GameState;
    serverVersion: string;
  }): Promise<{ initialEventHash: string }>;
  appendEvent(input: {
    matchId: string;
    commandId: string;
    actorUid: string;
    actorSeat: SeatIndex;
    expectedSeq: number;
    event: RankedEventInput;
    intent?: RankedCommandIntent;
    resultingState: GameState;
  }): Promise<RankedAppendResult>;
  verifyAndRateMatch(matchId: string): Promise<RankedFinalizationResult>;
  recoverPendingMatches(): Promise<{ processed: number; failed: number }>;
  abortOrphanedInProgressMatches(): Promise<number>;
  abortMatch(matchId: string, reason: string): Promise<void>;
}

interface StoredRankedEvent {
  seq: number;
  commandId: string;
  actorUid: string;
  actorSeat: SeatIndex;
  kind: RankedEventInput['kind'];
  action: RankedEventInput;
  rulesVersion: string;
  createdAtMs: number;
  previousHash: string;
  resultingStateHash: string;
  eventHash: string;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const record = value as Record<string, unknown>;
  return '{' + Object.keys(record).sort().map((key) =>
    JSON.stringify(key) + ':' + stableStringify(record[key])
  ).join(',') + '}';
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function stateHash(state: GameState): string {
  return sha256(stableStringify(state));
}

function eventDigest(event: Omit<StoredRankedEvent, 'eventHash'>): string {
  return sha256(stableStringify(event));
}

function commandDocumentId(uid: string, commandId: string): string {
  return sha256(uid + ':' + commandId);
}

function validateCommandId(commandId: string): void {
  if (typeof commandId !== 'string' || commandId.length < 8 || commandId.length > 100) {
    throw new Error('Invalid ranked command ID.');
  }
}

function assertRankedParticipants(participants: RankedParticipant[], initialState: GameState): void {
  if (participants.length < 2 || participants.length > 4) {
    throw new Error('A ranked match requires 2 to 4 human participants.');
  }
  const uids = participants.map((participant) => participant.uid);
  const seats = participants.map((participant) => participant.seat);
  if (new Set(uids).size !== uids.length || new Set(seats).size !== seats.length) {
    throw new Error('Ranked participants must have unique Firebase UIDs and seats.');
  }
  for (const participant of participants) {
    if (!participant.uid || !participant.displayName.trim()) {
      throw new Error('Ranked participant identity is incomplete.');
    }
    if (initialState.players[participant.seat].control !== 'human') {
      throw new Error('Bots and disabled seats cannot participate in ranked matches.');
    }
  }
  const activeSeats = [0, 1, 2, 3].filter((seat) =>
    initialState.players[seat as SeatIndex].control !== 'off'
  );
  if (activeSeats.length !== participants.length ||
      activeSeats.some((seat) => !seats.includes(seat as SeatIndex))) {
    throw new Error('Every active ranked seat must be bound to a human UID.');
  }
}

export interface EloDelta {
  uid: string;
  ratingBefore: number;
  ratingDelta: number;
  ratingAfter: number;
  outcomeScore: number;
}

/**
 * Multiplayer Elo v1: winner scores 1 against every opponent; all non-winners
 * tie at 0.5 against one another because the game currently has no finish order.
 * The deterministic residual step ensures the whole match is zero-sum.
 */
export function calculateMultiplayerElo(
  participants: Array<{ uid: string; rating: number }>,
  winnerUid: string,
  kFactor = ELO_K_FACTOR
): EloDelta[] {
  if (participants.length < 2 || participants.length > 4) {
    throw new Error('Elo v1 supports 2 to 4 players.');
  }
  if (new Set(participants.map((player) => player.uid)).size !== participants.length ||
      !participants.some((player) => player.uid === winnerUid)) {
    throw new Error('Invalid Elo participants or winner.');
  }
  if (participants.some((player) => !Number.isFinite(player.rating) || player.rating < 0)) {
    throw new Error('Invalid rating value.');
  }

  const raw = participants.map((player, index) => {
    let total = 0;
    for (let otherIndex = 0; otherIndex < participants.length; otherIndex += 1) {
      if (otherIndex === index) continue;
      const other = participants[otherIndex];
      const expected = 1 / (1 + 10 ** ((other.rating - player.rating) / 400));
      const actual = player.uid === winnerUid ? 1 : other.uid === winnerUid ? 0 : 0.5;
      total += actual - expected;
    }
    const rawDelta = (kFactor / (participants.length - 1)) * total;
    return { ...player, rawDelta, ratingDelta: Math.round(rawDelta) };
  });

  let residual = -raw.reduce((sum, player) => sum + player.ratingDelta, 0);
  const adjustments = [...raw].sort((a, b) => {
    const remainderA = a.rawDelta - a.ratingDelta;
    const remainderB = b.rawDelta - b.ratingDelta;
    return residual > 0
      ? remainderB - remainderA || a.uid.localeCompare(b.uid)
      : remainderA - remainderB || a.uid.localeCompare(b.uid);
  });

  let cursor = 0;
  while (residual !== 0) {
    adjustments[cursor % adjustments.length].ratingDelta += Math.sign(residual);
    residual -= Math.sign(residual);
    cursor += 1;
  }

  const outcomeScore = (uid: string) => uid === winnerUid ? 1 : 0;
  return raw.map((player) => ({
    uid: player.uid,
    ratingBefore: player.rating,
    ratingDelta: player.ratingDelta,
    ratingAfter: player.rating + player.ratingDelta,
    outcomeScore: outcomeScore(player.uid),
  }));
}

export function createRankedBackend(dependencies: {
  auth: Auth;
  appCheck: AppCheck;
  firestore: Firestore;
  requireAppCheck?: boolean;
}): RankedBackend {
  const { auth, appCheck, firestore } = dependencies;
  const requireAppCheck = dependencies.requireAppCheck ?? false;
  const tickets = new Map<string, { identity: VerifiedIdentity; expiresAt: number }>();
  const ticketIssuance = new Map<string, { windowStartedAt: number; count: number }>();

  async function verifyIdentity(idToken: string, appCheckToken?: string): Promise<VerifiedIdentity> {
    if (!idToken || idToken.length > 8192) throw new Error('Missing Firebase ID token.');
    const decoded = await auth.verifyIdToken(idToken, true);
    if (!decoded.email_verified) throw new Error('A verified email account is required.');
    if (requireAppCheck) {
      if (!appCheckToken) throw new Error('Firebase App Check token is required.');
      await appCheck.verifyToken(appCheckToken);
    } else if (appCheckToken) {
      await appCheck.verifyToken(appCheckToken);
    }
    return { uid: decoded.uid, emailVerified: true };
  }

  function issueWsTicket(identity: VerifiedIdentity): string {
    if (!identity.emailVerified || !identity.uid) throw new Error('Verified identity required.');
    const now = Date.now();
    for (const [token, item] of tickets) {
      if (item.expiresAt <= now) tickets.delete(token);
    }
    for (const [uid, window] of ticketIssuance) {
      if (now - window.windowStartedAt >= 60_000) ticketIssuance.delete(uid);
    }
    if (tickets.size >= 10_000) throw new Error('WebSocket ticket capacity reached.');
    const currentWindow = ticketIssuance.get(identity.uid);
    if (currentWindow && now - currentWindow.windowStartedAt < 60_000 && currentWindow.count >= 10) {
      throw new Error('WebSocket ticket rate limit exceeded.');
    }
    ticketIssuance.set(
      identity.uid,
      currentWindow && now - currentWindow.windowStartedAt < 60_000
        ? { ...currentWindow, count: currentWindow.count + 1 }
        : { windowStartedAt: now, count: 1 },
    );
    const ticket = randomBytes(32).toString('hex');
    tickets.set(ticket, { identity, expiresAt: now + TICKET_TTL_MS });
    return ticket;
  }

  function consumeWsTicket(ticket: string): VerifiedIdentity | null {
    const record = tickets.get(ticket);
    tickets.delete(ticket);
    if (!record || record.expiresAt <= Date.now()) return null;
    return record.identity;
  }

  async function createMatch(input: {
    matchId: string;
    seasonId: string;
    participants: RankedParticipant[];
    diceMode: GameState['diceMode'];
    initialState: GameState;
    serverVersion: string;
  }): Promise<{ initialEventHash: string }> {
    assertRankedParticipants(input.participants, input.initialState);
    const matchRef = firestore.collection('rankedMatches').doc(input.matchId);
    const initialStateHash = stateHash(input.initialState);
    const initialEventHash = sha256(stableStringify({
      matchId: input.matchId,
      rulesVersion: RULES_VERSION,
      initialStateHash,
    }));
    await matchRef.create({
      matchId: input.matchId,
      seasonId: input.seasonId,
      status: 'in_progress',
      rulesVersion: RULES_VERSION,
      algorithmVersion: RATING_ALGORITHM,
      participants: input.participants,
      participantUids: input.participants.map((participant) => participant.uid),
      seatToUid: Object.fromEntries(input.participants.map((participant) => [
        String(participant.seat), participant.uid,
      ])),
      diceMode: input.diceMode,
      initialState: input.initialState,
      initialStateHash,
      lastSeq: 0,
      lastEventHash: initialEventHash,
      finalStateHash: initialStateHash,
      finalState: input.initialState,
      serverVersion: input.serverVersion,
      createdAt: FieldValue.serverTimestamp(),
      startedAt: FieldValue.serverTimestamp(),
    });
    return { initialEventHash };
  }

  async function appendEvent(input: {
    matchId: string;
    commandId: string;
    actorUid: string;
    actorSeat: SeatIndex;
    expectedSeq: number;
    event: RankedEventInput;
    intent?: RankedCommandIntent;
    resultingState: GameState;
  }): Promise<RankedAppendResult> {
    validateCommandId(input.commandId);
    const matchRef = firestore.collection('rankedMatches').doc(input.matchId);
    const commandRef = matchRef.collection('commands').doc(commandDocumentId(input.actorUid, input.commandId));
    return firestore.runTransaction(async (transaction) => {
      const [matchSnapshot, commandSnapshot] = await Promise.all([
        transaction.get(matchRef),
        transaction.get(commandRef),
      ]);
      // Hash the client command, not server-generated dice. A repeated roll command
      // must resolve to its original event even though a fresh RNG draw would differ.
      const intent: RankedCommandIntent = input.intent ?? (
        input.event.kind === 'roll' ? { kind: 'roll' } : input.event
      );
      const inputHash = sha256(stableStringify({
        actorUid: input.actorUid,
        actorSeat: input.actorSeat,
        intent,
      }));
      if (commandSnapshot.exists) {
        const receipt = commandSnapshot.data()!;
        if (receipt.inputHash !== inputHash) {
          throw new Error('Ranked command ID was reused with a different action.');
        }
        return {
          seq: Number(receipt.seq),
          eventHash: String(receipt.eventHash),
          duplicate: true,
          status: receipt.status as RankedAppendResult['status'],
        };
      }
      if (!matchSnapshot.exists) throw new Error('Ranked match not found.');
      const match = matchSnapshot.data()!;
      if (match.status !== 'in_progress') throw new Error('Ranked match is not accepting events.');
      if (Number(match.lastSeq) !== input.expectedSeq) throw new Error('Ranked event sequence conflict.');
      const participantUid = (match.seatToUid as Record<string, string>)[String(input.actorSeat)];
      if (participantUid !== input.actorUid) throw new Error('Actor is not bound to this ranked seat.');

      const seq = Number(match.lastSeq) + 1;
      const createdAtMs = Date.now();
      const previousHash = String(match.lastEventHash);
      const resultingStateHash = stateHash(input.resultingState);
      const unsignedEvent = {
        seq,
        commandId: input.commandId,
        actorUid: input.actorUid,
        actorSeat: input.actorSeat,
        kind: input.event.kind,
        action: input.event,
        rulesVersion: RULES_VERSION,
        createdAtMs,
        previousHash,
        resultingStateHash,
      };
      const eventHash = eventDigest(unsignedEvent);
      const nextStatus = input.resultingState.phase === 'GAME_OVER'
        ? 'verification_pending'
        : 'in_progress';
      const eventRef = matchRef.collection('events').doc(String(seq).padStart(8, '0'));

      transaction.create(eventRef, {
        ...unsignedEvent,
        eventHash,
      });
      transaction.create(commandRef, {
        seq,
        eventHash,
        inputHash,
        status: nextStatus,
        acceptedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(matchRef, {
        lastSeq: seq,
        lastEventHash: eventHash,
        finalState: input.resultingState,
        finalStateHash: resultingStateHash,
        status: nextStatus,
        ...(nextStatus === 'verification_pending'
          ? { verificationRequestedAt: FieldValue.serverTimestamp() }
          : {}),
      });

      return { seq, eventHash, duplicate: false, status: nextStatus };
    });
  }

  async function verifyAndRateMatch(matchId: string): Promise<RankedFinalizationResult> {
    const matchRef = firestore.collection('rankedMatches').doc(matchId);
    const matchSnapshot = await matchRef.get();
    if (!matchSnapshot.exists) throw new Error('Ranked match not found.');
    const match = matchSnapshot.data()!;
    const ledgerRef = firestore.collection('ratingLedger').doc(matchId);
    const priorLedger = await ledgerRef.get();
    if (priorLedger.exists) {
      const ledger = priorLedger.data()!;
      return {
        status: 'already_rated',
        matchId,
        winnerUid: String(ledger.winnerUid),
        ratings: (ledger.ratings ?? []) as RankedFinalizationResult['ratings'],
      };
    }
    if (match.status !== 'verification_pending') throw new Error('Match is not pending verification.');
    if (match.rulesVersion !== RULES_VERSION) throw new Error('Unsupported ranked rules version.');

    const eventsSnapshot = await matchRef.collection('events').orderBy('seq', 'asc').get();
    const events = eventsSnapshot.docs.map((doc) => doc.data() as StoredRankedEvent);
    if (events.length !== Number(match.lastSeq)) throw new Error('Ranked event stream is incomplete.');

    let state = match.initialState as GameState;
    const initialHash = stateHash(state);
    if (initialHash !== match.initialStateHash) throw new Error('Initial state hash mismatch.');
    let previousHash = sha256(stableStringify({
      matchId,
      rulesVersion: RULES_VERSION,
      initialStateHash: initialHash,
    }));

    for (let index = 0; index < events.length; index += 1) {
      const event = events[index];
      if (event.seq !== index + 1) throw new Error('Ranked event sequence contains a gap.');
      if (event.previousHash !== previousHash) throw new Error('Ranked event hash chain is broken.');
      if (event.rulesVersion !== RULES_VERSION) throw new Error('Ranked event uses an unsupported rules version.');
      const seatUid = (match.seatToUid as Record<string, string>)[String(event.actorSeat)];
      if (seatUid !== event.actorUid || state.currentSeat !== event.actorSeat) {
        throw new Error('Ranked event actor does not match the active turn.');
      }

      try {
        if (event.action.kind === 'roll') {
          if (state.phase !== 'ROLL') throw new Error('Unexpected roll event phase.');
          state = applyRoll(state, event.action.dice);
        } else if (event.action.kind === 'move') {
          if (state.phase !== 'MOVE') throw new Error('Unexpected move event phase.');
          state = applyMove(state, event.action.move);
        } else if (event.action.kind === 'resolve_no_moves') {
          if (state.phase !== 'NO_MOVES') throw new Error('Unexpected no-move resolution.');
          state = resolveNoMoves(state);
        } else {
          throw new Error('Unsupported ranked event kind.');
        }
      } catch {
        throw new Error('Ranked event replay rejected an invalid action.');
      }

      const { eventHash, ...unsignedEvent } = event;
      if (eventDigest(unsignedEvent) !== eventHash) throw new Error('Ranked event digest mismatch.');
      const replayedStateHash = stateHash(state);
      if (replayedStateHash !== event.resultingStateHash) {
        throw new Error('Ranked event state hash does not match deterministic replay.');
      }
      previousHash = eventHash;
    }

    if (state.phase !== 'GAME_OVER' || state.winner === null) {
      throw new Error('Replayed ranked match has no valid winner.');
    }
    if (stateHash(state) !== match.finalStateHash || previousHash !== match.lastEventHash) {
      throw new Error('Final ranked state does not match the persisted server snapshot.');
    }

    const participants = match.participants as RankedParticipant[];
    const winnerUid = (match.seatToUid as Record<string, string>)[String(state.winner)];
    if (!winnerUid || !participants.some((participant) => participant.uid === winnerUid)) {
      throw new Error('Winner is not a ranked participant.');
    }
    const resultRef = firestore.collection('matchResults').doc(matchId);

    return firestore.runTransaction(async (transaction) => {
      const [freshMatch, existingLedger, existingResult] = await Promise.all([
        transaction.get(matchRef),
        transaction.get(ledgerRef),
        transaction.get(resultRef),
      ]);
      if (existingLedger.exists) {
        const ledger = existingLedger.data()!;
        return {
          status: 'already_rated',
          matchId,
          winnerUid: String(ledger.winnerUid),
          ratings: (ledger.ratings ?? []) as RankedFinalizationResult['ratings'],
        };
      }
      if (existingResult.exists) throw new Error('Result exists without an idempotency ledger.');
      if (!freshMatch.exists || freshMatch.data()!.status !== 'verification_pending' ||
          freshMatch.data()!.lastEventHash !== previousHash ||
          freshMatch.data()!.finalStateHash !== match.finalStateHash) {
        throw new Error('Ranked match changed during verification.');
      }

      const seasonId = String(match.seasonId);
      const entryRefs = participants.map((participant) =>
        firestore.collection('rankedSeasons').doc(seasonId)
          .collection('entries').doc(participant.uid)
      );
      const entrySnapshots = await Promise.all(entryRefs.map((ref) => transaction.get(ref)));
      const before = participants.map((participant, index) => ({
        uid: participant.uid,
        rating: entrySnapshots[index].exists
          ? Number(entrySnapshots[index].data()!.rating)
          : INITIAL_RATING,
      }));
      const deltas = calculateMultiplayerElo(before, winnerUid);
      const ratings = deltas.map(({ uid, ratingBefore, ratingDelta, ratingAfter }) => ({
        uid, ratingBefore, ratingDelta, ratingAfter,
      }));
      const now = FieldValue.serverTimestamp();

      transaction.create(resultRef, {
        matchId,
        seasonId,
        participantUids: participants.map((participant) => participant.uid),
        winnerUid,
        winnerSeat: state.winner,
        rulesVersion: RULES_VERSION,
        eventCount: events.length,
        finalEventHash: previousHash,
        verificationStatus: 'verified',
        verifierVersion: 'ranked-replay-v1',
        verifiedAt: now,
      });
      transaction.create(ledgerRef, {
        matchId,
        seasonId,
        winnerUid,
        algorithmVersion: RATING_ALGORITHM,
        ratings,
        appliedAt: now,
      });

      for (let index = 0; index < participants.length; index += 1) {
        const participant = participants[index];
        const rating = deltas.find((delta) => delta.uid === participant.uid)!;
        transaction.set(entryRefs[index], {
          uid: participant.uid,
          displayName: participant.displayName,
          rating: rating.ratingAfter,
          matchesPlayed: FieldValue.increment(1),
          wins: FieldValue.increment(participant.uid === winnerUid ? 1 : 0),
          losses: FieldValue.increment(participant.uid === winnerUid ? 0 : 1),
          seasonId,
          algorithmVersion: RATING_ALGORITHM,
          updatedAt: now,
        }, { merge: true });
      }
      transaction.update(matchRef, {
        status: 'rated',
        winnerUid,
        verifiedAt: now,
        ratedAt: now,
      });
      return { status: 'rated', matchId, winnerUid, ratings };
    });
  }

  async function recoverPendingMatches(): Promise<{ processed: number; failed: number }> {
    const pending = await firestore.collection('rankedMatches')
      .where('status', '==', 'verification_pending')
      .limit(50)
      .get();
    let processed = 0;
    let failed = 0;
    for (const document of pending.docs) {
      try {
        await verifyAndRateMatch(document.id);
        processed += 1;
      } catch {
        // Do not discard pending evidence on transient Firestore errors.
        // A later sweep retries; deterministic replay failures remain visible for review.
        failed += 1;
      }
    }
    return { processed, failed };
  }

  async function abortOrphanedInProgressMatches(): Promise<number> {
    const inProgress = await firestore.collection('rankedMatches')
      .where('status', '==', 'in_progress')
      .limit(500)
      .get();
    let aborted = 0;
    for (const document of inProgress.docs) {
      const updated = await firestore.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(document.ref);
        if (!snapshot.exists || snapshot.data()!.status !== 'in_progress') return false;
        transaction.update(document.ref, {
          status: 'aborted',
          abortReason: 'server restarted before match completion',
          abortedAt: FieldValue.serverTimestamp(),
        });
        return true;
      });
      if (updated) aborted += 1;
    }
    return aborted;
  }

  async function abortMatch(matchId: string, reason: string): Promise<void> {
    const matchRef = firestore.collection('rankedMatches').doc(matchId);
    await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(matchRef);
      if (!snapshot.exists) return;
      const status = snapshot.data()!.status;
      if (status === 'rated' || status === 'rejected' || status === 'aborted') return;
      transaction.update(matchRef, {
        status: 'aborted',
        abortReason: reason.slice(0, 160),
        abortedAt: FieldValue.serverTimestamp(),
      });
    });
  }

  return {
    verifyIdentity,
    issueWsTicket,
    consumeWsTicket,
    createMatch,
    appendEvent,
    verifyAndRateMatch,
    recoverPendingMatches,
    abortOrphanedInProgressMatches,
    abortMatch,
  };
}
