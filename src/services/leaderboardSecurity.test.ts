import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const service = await readFile(new URL('./recordsService.ts', import.meta.url), 'utf8');
const appTsx = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');
const rules = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
const spec = await readFile(new URL('../../RANKED_MATCH_VERIFICATION.md', import.meta.url), 'utf8');

function findRuleBlock(start: string): string {
  const offset = rules.indexOf(start);
  assert.notEqual(offset, -1, `Missing Firestore rule: ${start}`);
  const end = rules.indexOf('\n    }', offset);
  assert.notEqual(end, -1, `Unclosed Firestore rule: ${start}`);
  return rules.slice(offset, end + 6);
}

test('legacy leaderboard is client-readable but no client document write remains', () => {
  assert.match(service, /collection\(db, 'leaderboard'\)/);
  assert.doesNotMatch(service, /doc\(db, 'leaderboard'/);
  const block = findRuleBlock('match /leaderboard/{userId}');
  assert.match(block, /allow get:/);
  assert.match(block, /allow list:/);
  assert.match(block, /allow write: if false;/);
});

test('cloud profile career counters remain immutable to client writes', () => {
  const users = findRuleBlock('match /users/{userId}');
  assert.doesNotMatch(users, /incoming\(\)\.gamesPlayed == 0/);
  assert.doesNotMatch(users, /incoming\(\)\.wins == 0/);
  assert.doesNotMatch(users, /incoming\(\)\.kicks == 0/);
  assert.match(users, /incoming\(\)\.gamesPlayed == existing\(\)\.gamesPlayed/);
  assert.match(users, /incoming\(\)\.wins == existing\(\)\.wins/);
  assert.match(users, /incoming\(\)\.kicks == existing\(\)\.kicks/);
  assert.doesNotMatch(service, /batch\.update\(doc\(db, 'users'/);
});

test('completed client history is written independently of cloud profile counters', () => {
  assert.match(service, /await setDoc\(matchRef, matchPayload\)/);
  assert.doesNotMatch(service, /writeBatch\(db\)/);
  assert.match(appTsx, /if \(firebaseUser && !isOnline\)/);
  assert.match(appTsx, /recordCloudMatchResult\(firebaseUser, entry\)/);
});

test('client-created match history is explicitly non-ranked', () => {
  assert.match(service, /integrity: 'client_reported'/);
  assert.match(service, /rankedEligible: false/);
  assert.match(rules, /data\.integrity == 'client_reported'/);
  assert.match(rules, /data\.rankedEligible == false/);
});

test('ranked seasons, matches, results, ledgers, and onlineRooms declare explicit read/deny-write rules', () => {
  const rankedSeasons = findRuleBlock('match /rankedSeasons/{seasonId}/entries/{userId}');
  assert.match(rankedSeasons, /allow get:/);
  assert.match(rankedSeasons, /allow list:/);
  assert.match(rankedSeasons, /allow write: if false;/);

  const legacySeasons = findRuleBlock('match /leaderboards/{seasonId}/entries/{userId}');
  assert.match(legacySeasons, /allow get:/);
  assert.match(legacySeasons, /allow list:/);
  assert.match(legacySeasons, /allow write: if false;/);

  const rankedMatches = findRuleBlock('match /rankedMatches/{matchId}');
  assert.match(rankedMatches, /allow get:[\s\S]*request\.auth\.uid in resource\.data\.participantUids/);
  assert.match(rankedMatches, /allow list, write: if false;/);

  const matchResults = findRuleBlock('match /matchResults/{matchId}');
  assert.match(matchResults, /allow get:[\s\S]*request\.auth\.uid in resource\.data\.participantUids/);
  assert.match(matchResults, /allow list, write: if false;/);

  const privateServerPaths = [
    'match /rankedMatches/{matchId}/events/{eventId}',
    'match /rankedMatches/{matchId}/commands/{commandHash}',
    'match /ratingLedger/{matchId}',
    'match /ratingEvents/{matchId}',
    'match /onlineRooms/{roomCode}',
  ];
  for (const path of privateServerPaths) {
    const block = findRuleBlock(path);
    assert.match(block, /allow read, write: if false;/, path);
  }

  assert.match(spec, /ratingLedger\/\{matchId\}/);
  assert.match(spec, /idempotency/i);
});
