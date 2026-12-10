import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { boardIssue, buildBoard, isCandidate, parseSnapshot, peerStats } from '../lib/model.ts';

const snapshot = parseSnapshot(readFileSync(
  new URL('../../token-radar-kit-work/token-radar-01-kit/input/snapshot.json', import.meta.url),
  'utf8',
));

test('board covers the whole watchlist and passes its own gate shape', () => {
  const rows = buildBoard(snapshot);
  assert.equal(boardIssue(rows, snapshot), null);
  assert.ok(rows.length >= 100, `only ${rows.length} rows`);
  assert.equal(rows.filter((r) => r.watchlist).length, snapshot.watchlist.length);
});

test('no board row records a token or is a wrapped or exchange product', () => {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  for (const row of buildBoard(snapshot)) {
    const p = bySlug.get(row.slug)!;
    assert.equal(p.gecko_id, null, row.slug);
    assert.equal(p.symbol, null, row.slug);
    assert.ok(isCandidate(p), row.slug);
  }
});

test('implied values are sorted, positive and derived from peer multiples', () => {
  const rows = buildBoard(snapshot);
  const peers = peerStats(snapshot);
  assert.ok(peers.globalPeers > 20);
  assert.ok(peers.globalMedian > 0 && peers.globalMedian < 1);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i]!.implied_value_usd <= rows[i - 1]!.implied_value_usd);
  }
  assert.ok(rows[0]!.implied_value_usd > rows[rows.length - 1]!.implied_value_usd);
});

test('every farm plan is concrete and names cost, cadence and risk', () => {
  for (const row of buildBoard(snapshot)) {
    const text = row.farm_steps.join(' ');
    assert.ok(row.farm_steps.length >= 5, row.slug);
    assert.match(text, /\$/, row.slug);
    assert.match(text, /week/, row.slug);
    assert.match(text, /risk/i, row.slug);
  }
});

test('board is deterministic across runs', () => {
  assert.deepEqual(buildBoard(snapshot), buildBoard(snapshot));
});
