import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const service = await readFile(new URL('./recordsService.ts', import.meta.url), 'utf8');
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
  assert.match(findRuleBlock('match /leaderboard/{userId}'), /allow write: if false;/);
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
});

test('client-created match history is explicitly non-ranked', () => {
  assert.match(service, /integrity: 'client_reported'/);
  assert.match(service, /rankedEligible: false/);
  assert.match(rules, /data\.integrity == 'client_reported'/);
  assert.match(rules, /data\.rankedEligible == false/);
});

test('ranked result and rating paths deny client writes', () => {
  const paths = [
    'match /rankedSeasons/{seasonId}/entries/{userId}',
    'match /rankedMatches/{matchId}',
    'match /rankedMatches/{matchId}/events/{eventId}',
    'match /matchResults/{matchId}',
    'match /ratingLedger/{matchId}',
    'match /ratingEvents/{matchId}',
  ];
  for (const path of paths) {
    const start = rules.indexOf(path);
    assert.notEqual(start, -1, `Missing rule: ${path}`);
    const end = rules.indexOf('\n    }', start);
    const block = rules.slice(start, end + 6);
    assert.match(block, /allow (?:write|read, write|list, write): if false;/, path);
  }
  assert.match(spec, /ratingLedger\/\{matchId\}/);
  assert.match(spec, /idempotency/i);
});
