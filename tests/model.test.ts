import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accounting, applyPlatt, bootstrapRankRanges, boardIssue, buildBoard, categoryTokenStats, compareOddsModels, DRIVER_LABELS, entityGate, farmEconomics, fitPlatt, isCandidate, oddsFeatures, oddsPool, parseSnapshot, peerStats, tokenOdds, topCategories, validateModel, validateOdds, validateOddsStrict, farmSensitivity, walkForwardValue } from '../lib/model.ts';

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

test('token odds are bounded and implied value is launch value times odds', () => {
  const rows = buildBoard(snapshot);
  for (const row of rows) {
    assert.ok(row.odds >= 0.005 && row.odds <= 0.92, `${row.slug} odds ${row.odds}`);
    if (row.entity_gated) assert.ok(row.odds <= 0.02, `${row.slug} gated odds ${row.odds}`);
    assert.ok(row.base_rate > 0 && row.base_rate < 1, row.slug);
    const expected = Math.round(row.launch_value_usd * row.odds);
    assert.ok(Math.abs(row.implied_value_usd - expected) <= 1, row.slug);
    assert.ok(row.low_usd <= row.implied_value_usd && row.implied_value_usd <= row.high_usd, row.slug);
    assert.ok(row.launch_low_usd < row.launch_value_usd && row.launch_value_usd < row.launch_high_usd, row.slug);
  }
  const odds = rows.map((r) => r.odds);
  assert.ok(Math.max(...odds) - Math.min(...odds) > 0.4, 'odds should separate protocols');
});

test('category base rates come from the snapshot and are shrunk, never 0 or 1', () => {
  const stats = categoryTokenStats(snapshot);
  assert.ok(stats.globalShare > 0.4 && stats.globalShare < 0.7);
  for (const [category, c] of stats.byCategory) {
    assert.ok(c.baseRate > 0 && c.baseRate < 1, category);
    if (c.n >= 20) {
      const raw = c.token / c.n;
      assert.ok(Math.abs(c.baseRate - raw) < Math.abs(stats.globalShare - raw) + 0.05, category);
    }
  }
  // A category where few protocols record a token must carry a lower
  // base rate than one where most do. (v6 odds also read family, chain
  // and relative-size features, so odds alone need not be monotone in
  // the swapped category for one fixed protocol.)
  const base = snapshot.protocols.find((p) => p.slug === snapshot.watchlist[0])!;
  const lowCat = [...stats.byCategory.entries()].filter(([, c]) => c.n >= 20)
    .sort((a, b) => a[1].baseRate - b[1].baseRate)[0]![0];
  const highCat = [...stats.byCategory.entries()].filter(([, c]) => c.n >= 20)
    .sort((a, b) => b[1].baseRate - a[1].baseRate)[0]![0];
  const low = tokenOdds({ ...base, category: lowCat }, snapshot, stats);
  const high = tokenOdds({ ...base, category: highCat }, snapshot, stats);
  assert.ok(low.baseRate < high.baseRate, `${lowCat} ${low.baseRate} vs ${highCat} ${high.baseRate}`);
});

test('held-out validation is computed from peers and deterministic', () => {
  const v = validateModel(snapshot);
  const peers = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= 20_000_000,
  );
  assert.equal(v.n, peers.length);
  assert.ok(v.n >= 50, `only ${v.n} held-out peers`);
  assert.ok(v.covered >= 0 && v.covered <= v.n);
  assert.equal(v.coverage, v.covered / v.n);
  // 90% conformal band: split-sample empirical coverage near target.
  assert.equal(v.conformal_target, 0.9);
  assert.ok(v.conformal_split_coverage > 0.75 && v.conformal_split_coverage <= 1,
    `split coverage ${v.conformal_split_coverage}`);
  assert.ok(v.conformal_low_factor < 1 && v.conformal_high_factor > 1);
  assert.ok(v.median_abs_log_error > 0.3 && v.median_abs_log_error < 2.5);
  assert.ok(Math.abs(v.typical_factor - Math.exp(v.median_abs_log_error)) < 1e-9);
  assert.ok(v.within_2x <= v.n);
  assert.ok(v.median_ape > 0 && v.median_ape < 2, `median APE ${v.median_ape}`);
  assert.ok(!('coverage_ci95' in v), 'no 95% coverage claim');
  for (const slice of v.by_category) {
    assert.ok(slice.n >= 3, slice.category);
    assert.equal(slice.coverage, slice.covered / slice.n);
  }
  assert.deepEqual(validateModel(snapshot), v);
});

test('zero and negative market caps never enter the peer set', () => {
  const peers = peerStats(snapshot);
  const expectedGlobal = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= 50_000_000,
  ).length;
  assert.equal(peers.globalPeers, expectedGlobal);
  for (const ratios of peers.byCategory.values()) {
    for (const ratio of ratios.ratios) assert.ok(ratio >= 0.005 && ratio <= 3);
  }
});

test('farm verdicts follow the stated EV thresholds and stay a minority', () => {
  const rows = buildBoard(snapshot);
  const counts = { farm: 0, watch: 0, skip: 0 };
  for (const row of rows) {
    counts[row.verdict] += 1;
    const f = row.farm;
    assert.equal(f.verdict, row.verdict);
    assert.equal(row.ev_per_hour_usd, f.ev_per_hour_usd);
    const net = f.gross_ev_usd - f.gas_usd - f.opportunity_cost_usd - f.risk_charge_usd;
    assert.ok(Math.abs(net - f.net_ev_usd) <= 2, `${row.slug} net arithmetic`);
    assert.ok(Math.abs(f.net_ev_usd / f.hours - f.ev_per_hour_usd) <= 0.2, row.slug);
    if (row.verdict === 'farm') {
      assert.ok(f.ev_per_hour_usd >= 25 && row.odds >= 0.4, row.slug);
    } else if (row.verdict === 'watch') {
      assert.ok(f.ev_per_hour_usd >= 6, row.slug);
      assert.ok(f.ev_per_hour_usd < 25 || row.odds < 0.4, row.slug);
    } else {
      assert.ok(f.ev_per_hour_usd < 6.05, row.slug);
    }
  }
  assert.ok(counts.farm > 0, 'some protocols should be farm-worthy');
  assert.ok(counts.farm < rows.length / 4, `farm verdicts ${counts.farm} of ${rows.length}`);
  assert.ok(counts.skip > counts.farm + counts.watch, 'most protocols should be skip');
});

test('farm economics respond to odds and launch value in the right direction', () => {
  const p = snapshot.protocols.find((x) => x.slug === snapshot.watchlist[0])!;
  const low = farmEconomics(p, 10_000_000, 0.1);
  const high = farmEconomics(p, 10_000_000, 0.8);
  const bigger = farmEconomics(p, 100_000_000, 0.8);
  assert.ok(high.gross_ev_usd > low.gross_ev_usd);
  assert.ok(bigger.gross_ev_usd > high.gross_ev_usd);
  assert.ok(high.ev_per_hour_usd > low.ev_per_hour_usd);
});

test('odds validation is stratified 10-fold and beats the base rate', () => {
  const v = validateOdds(snapshot);
  assert.equal(v.n, snapshot.protocols.length);
  assert.ok(v.positives > 0 && v.positives < v.n);
  assert.ok(v.brier > 0 && v.brier < 0.17, `brier ${v.brier}`);
  assert.ok(v.brier < v.base_brier, `brier ${v.brier} vs base ${v.base_brier}`);
  assert.ok(v.auc > 0.82 && v.auc <= 1, `auc ${v.auc}`);
  assert.equal(v.calibration.reduce((a, c) => a + c.n, 0), v.n);
  for (const c of v.calibration) {
    assert.ok(c.predicted >= 0 && c.predicted <= 1);
    assert.ok(c.observed >= 0 && c.observed <= 1);
  }
  assert.deepEqual(validateOdds(snapshot), v);
});

test('accounting partitions every snapshot protocol exactly once', () => {
  const rows = buildBoard(snapshot);
  const a = accounting(snapshot, rows);
  assert.equal(a.total, snapshot.protocols.length);
  assert.equal(a.ranked, rows.length);
  assert.equal(a.ranked + a.with_token + a.set_aside, a.total);
  const reasonTotal = Object.values(a.set_aside_reasons).reduce((x, y) => x + y, 0);
  assert.equal(reasonTotal, a.set_aside);
});

test('bootstrap rank ranges are deterministic and bracket sensibly', () => {
  const rows = buildBoard(snapshot);
  const ranges = bootstrapRankRanges(snapshot, rows);
  assert.equal(ranges.size, rows.length);
  for (const row of rows) {
    const r = ranges.get(row.slug)!;
    assert.ok(r.p10 >= 1 && r.p10 <= r.p50 && r.p50 <= r.p90, row.slug);
    assert.ok(r.p90 <= rows.length, row.slug);
  }
  assert.deepEqual(bootstrapRankRanges(snapshot, rows), ranges);
});

test('entity gate excludes parent-token-live protocols from tiers', () => {
  const rows = buildBoard(snapshot);
  const gated = rows.filter((r) => r.entity_gated);
  assert.ok(gated.length >= 20, `gated ${gated.length}`);
  for (const slug of ['bittensor-dtao', 'usdd', 'plume-vaults', 'lightning-network', 'xrpl-dex', 'hive-protocol']) {
    const row = rows.find((r) => r.slug === slug)!;
    assert.ok(row.entity_gated, slug);
    assert.equal(row.tier, 'excluded', slug);
    assert.ok(row.gate_reason, slug);
  }
  assert.ok(!rows.slice(0, 30).some((r) => r.entity_gated), 'no gated row in top 30');
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  assert.match(entityGate(bySlug.get('bittensor-dtao')!, snapshot)!, /TAO/);
  for (const row of rows) assert.ok(row.why_driver.length > 5, row.slug);
});

test('paired AUC comparison beats v5.1 with interval above zero', () => {
  const c = compareOddsModels(snapshot);
  assert.equal(c.lambda, 50);
  assert.equal(c.repeats, 10);
  assert.ok(c.auc_v6_mean > c.auc_v51_mean, `${c.auc_v6_mean} vs ${c.auc_v51_mean}`);
  assert.ok(c.auc_diff_ci95[0] > 0, `diff CI ${c.auc_diff_ci95}`);
  assert.match(c.leakage_note, /post-date launch/);
});


test('walk-forward value is expanding-window and deterministic', () => {
  const wf = walkForwardValue(snapshot);
  assert.ok(wf.n >= 30, `wf n ${wf.n}`);
  assert.ok(wf.folds >= 5, `wf folds ${wf.folds}`);
  assert.ok(wf.median_actual_over_predicted > 0.5
    && wf.median_actual_over_predicted < 3, `wf median ${wf.median_actual_over_predicted}`);
  assert.ok(wf.typical_factor > 1 && wf.typical_factor < 6);
  assert.ok(wf.within_2x <= wf.n);
  assert.deepEqual(walkForwardValue(snapshot), wf);
});

test('no ranked row has a token-bearing sibling (family feature cannot promote it)', () => {
  const byRoot = new Map<string, typeof snapshot.protocols>();
  for (const p of snapshot.protocols) {
    const root = p.slug.split('-')[0]!;
    byRoot.set(root, [...(byRoot.get(root) ?? []), p]);
  }
  for (const row of buildBoard(snapshot)) {
    if (row.entity_gated) continue;
    const siblings = (byRoot.get(row.slug.split('-')[0]!) ?? [])
      .filter((p) => p.slug !== row.slug);
    assert.ok(siblings.every((p) => p.gecko_id === null && p.symbol === null),
      `${row.slug} has a token-bearing sibling but is ranked`);
  }
});

test('strict odds validation is grouped, temporal and calibrated', () => {
  const strict = validateOddsStrict(snapshot);
  assert.equal(strict.grouped_n, snapshot.protocols.length);
  assert.ok(strict.grouped_groups > 500, `groups ${strict.grouped_groups}`);
  assert.ok(strict.grouped_auc > 0.7 && strict.grouped_auc < 0.9,
    `grouped auc ${strict.grouped_auc}`);
  assert.ok(strict.grouped_ece >= 0 && strict.grouped_ece < 0.08,
    `grouped ece ${strict.grouped_ece}`);
  // v9 nested Platt calibration: grouped slope near 1 (v8 was 1.22),
  // grouped Brier below the v8 figure of 0.191 on identical folds.
  assert.ok(strict.calibration_slope > 0.8 && strict.calibration_slope < 1.15,
    `calibration slope ${strict.calibration_slope}`);
  assert.ok(strict.grouped_brier < 0.19, `grouped brier ${strict.grouped_brier}`);
  assert.ok(strict.temporal_train_n > 100 && strict.temporal_test_n > 300);
  assert.ok(strict.temporal_auc > 0.6 && strict.temporal_auc < 0.8,
    `temporal auc ${strict.temporal_auc}`);
  assert.ok(strict.temporal_brier < 0.34, `temporal brier ${strict.temporal_brier}`);
  assert.deepEqual(validateOddsStrict(snapshot), strict);
});

test('driver labels align with the v9 feature vector', () => {
  const pool = oddsPool(snapshot.protocols);
  const x = oddsFeatures(snapshot.protocols[0]!, snapshot, pool);
  // Intercept plus one label per feature: base, peer context, age
  // window flags, then the top-15 category flags. A misaligned label
  // would name the wrong why-driver on the board.
  assert.equal(x.length - 1, DRIVER_LABELS.length + topCategories(pool).length);
  assert.ok(!DRIVER_LABELS.some((l) => /cohort|slug|acronym/.test(l)),
    'v9 dropped cohort-era and name-noise features');
  assert.ok(DRIVER_LABELS.includes('mature 2-to-4-year window'));
});

test('Platt calibration is monotone and bounded', () => {
  const scored = Array.from({ length: 200 }, (_, i) => {
    const p = 0.05 + 0.9 * i / 199;
    return { p, y: i % 10 < Math.round(p * 10) ? 1 : 0 };
  });
  const cal = fitPlatt(scored);
  let prev = 0;
  for (const p of [0.03, 0.1, 0.3, 0.5, 0.7, 0.9, 0.92]) {
    const q = applyPlatt(cal, p);
    assert.ok(q >= 0.03 && q <= 0.92, `calibrated ${q}`);
    assert.ok(q >= prev, 'calibration must not reverse ranking');
    prev = q;
  }
});

test('farm sensitivity counts move monotonically with pool share', () => {
  const sens = farmSensitivity(buildBoard(snapshot));
  assert.deepEqual(sens.map((x) => x.pool_share), [0.04, 0.08, 0.12]);
  assert.ok(sens[0]!.farm <= sens[1]!.farm && sens[1]!.farm <= sens[2]!.farm);
  assert.ok(sens[1]!.farm >= 1, 'base pool keeps a farm tier');
});
