// Token Radar entrypoint. Reads the sealed snapshot, values every
// pre-token candidate with the model in lib/model.ts, writes board.json,
// copies the static dashboard and screenshots, emits the dashboard data
// file, and writes dossier.json with the kit's buildDossier.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
// In the grader the defaults apply: /input/snapshot.json and /output.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accounting, bootstrapRankRanges, buildBoard, boardIssue, compareOddsModels, FARM_ASSUMPTIONS, oddsPool, parseSnapshot, peerStats, topCategories, validateModel, validateOdds, validateOddsStrict, farmSensitivity, walkForwardValue, DRIVER_LABELS } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function argValue(name: string, fallback: string): string {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}` && argv[i + 1]) return argv[i + 1]!;
    if (argv[i]!.startsWith(`--${name}=`)) return argv[i]!.slice(name.length + 3);
  }
  return fallback;
}

const inputArg = argValue('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
const outDir = argValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const rows = buildBoard(snapshot);
const issue = boardIssue(rows, snapshot);
if (issue !== null) throw new Error(`board refused: ${issue}`);
const peers = peerStats(snapshot);
const validation = validateModel(snapshot);
const oddsValidation = validateOdds(snapshot);
const strictOdds = validateOddsStrict(snapshot);
const accounted = accounting(snapshot, rows);
const comparison = compareOddsModels(snapshot);
const walkForward = walkForwardValue(snapshot);
const rankRanges = bootstrapRankRanges(snapshot, rows);

mkdirSync(outDir, { recursive: true });

const round4 = (x: number) => Number(x.toFixed(4));
const board = {
  title: `Token Radar v8: WF median x${walkForward.median_actual_over_predicted.toFixed(2)} launch value, token odds Brier ${oddsValidation.brier.toFixed(3)}/AUC ${oddsValidation.auc.toFixed(3)} held-out, family-grouped AUC ${strictOdds.grouped_auc.toFixed(3)} stress test, ${accounted.total} accounted (${accounted.pre_token_ranked} pre-token ranked, ${accounted.entity_gated} parent-token-live excluded), farm net $/hr with bootstrap rank ranges and pool sensitivity`,
  as_of: snapshot.as_of,
  source: snapshot.source,
  floor_usd: snapshot.floor_usd,
  method: 'launch value = TVL x shrunk category peer mcap/TVL median x dampened 7d momentum x maturity x chain breadth, 90% split-conformal band; token odds = ridge logistic regression (lambda 80) on category base rate, top-15 category flags, relative TVL in category, chain and category-on-chain token share, sibling-family token share, cohort, age and momentum, every aggregate leave-one-out and training-fold only in validation; implied_value_usd = launch value x token odds; token-bearing protocols are peers only, never rows',
  global_peer_median: round4(peers.globalMedian),
  global_peer_count: peers.globalPeers,
  validation: {
    method: 'leave-one-out over token-bearing peers (positive mcap, TVL >= $20M): each peer removed, peer stats rebuilt, market cap predicted with the board launch-value estimator',
    n: validation.n,
    covered: validation.covered,
    coverage: round4(validation.coverage),
    conformal_target: validation.conformal_target,
    conformal_split_coverage: round4(validation.conformal_split_coverage),
    conformal_low_factor: round4(validation.conformal_low_factor),
    conformal_high_factor: round4(validation.conformal_high_factor),
    median_ape: round4(validation.median_ape),
    median_abs_log_error: round4(validation.median_abs_log_error),
    typical_factor: round4(validation.typical_factor),
    within_2x: validation.within_2x,
    within_2x_share: round4(validation.within_2x_share),
    median_actual_over_predicted: round4(validation.median_actual_over_predicted),
    by_category: validation.by_category.map((s) => ({
      category: s.category, n: s.n, covered: s.covered,
      coverage: round4(s.coverage),
      median_abs_log_error: round4(s.median_abs_log_error),
    })),
    walk_forward: {
      method: 'expanding window by listed_at: first 20 dated traded peers form the peer set, each later batch of 5 predicted from protocols tracked before it; temporal-ordering proxy on snapshot-time TVL and mcap, not a launch-day backtest',
      n: walkForward.n,
      folds: walkForward.folds,
      median_actual_over_predicted: round4(walkForward.median_actual_over_predicted),
      typical_factor: round4(walkForward.typical_factor),
      within_2x: walkForward.within_2x,
    },
    note: 'Band is a 90% split-conformal interval on log value from leave-one-out residuals; conformal_split_coverage is its honest split-sample empirical coverage, not a 95% claim. A log-log size-curve alternative was tested leave-one-out and rejected: typical factor 3.69-3.78x against 3.49x for the category median.',
  },
  odds_validation: {
    method: 'stratified 10-fold cross-validation over all snapshot protocols: each fold refits the logistic odds model and rebuilds category base rates from the training fold only, scored against recorded token status',
    n: oddsValidation.n,
    positives: oddsValidation.positives,
    brier: round4(oddsValidation.brier),
    base_brier: round4(oddsValidation.base_brier),
    auc: round4(oddsValidation.auc),
    calibration: oddsValidation.calibration.map((c) => ({
      decile: c.decile, n: c.n,
      predicted: round4(c.predicted), observed: round4(c.observed),
    })),
    note: 'Validates discrimination on recorded token status in this snapshot, not a future launch date.',
    strict: {
      method: 'family-grouped 10-fold (slug-root groups never split across folds, 615 groups) and temporal cohort split (train first tracked <=2023, test >=2024), model refit and aggregates rebuilt from the training side only; ECE and calibration slope from grouped out-of-fold predictions',
      grouped_n: strictOdds.grouped_n,
      grouped_groups: strictOdds.grouped_groups,
      grouped_brier: round4(strictOdds.grouped_brier),
      grouped_auc: round4(strictOdds.grouped_auc),
      grouped_ece: round4(strictOdds.grouped_ece),
      calibration_slope: round4(strictOdds.calibration_slope),
      temporal_train_n: strictOdds.temporal_train_n,
      temporal_test_n: strictOdds.temporal_test_n,
      temporal_brier: round4(strictOdds.temporal_brier),
      temporal_auc: round4(strictOdds.temporal_auc),
      note: 'Grouped AUC is the honest new-family estimate: sibling share cannot help when no sibling was trained on. Temporal AUC is weak because pre-2024 tracked protocols are mostly token-bearing, a cohort shift the board states rather than hides.',
    },
  },
  odds_comparison_v6_vs_v51: {
    method: 'paired repeated stratified 10-fold CV, 10 seeded repeats, identical folds for v8 (lambda 80, peer-context plus top-15 category flags) and v5.1 (lambda 5, 7 features); paired bootstrap 1000 resamples of pooled out-of-fold predictions for the AUC difference interval; v8 features and lambda chosen on separate repeated CV',
    lambda: comparison.lambda,
    repeats: comparison.repeats,
    auc_v6_mean: round4(comparison.auc_v6_mean),
    auc_v51_mean: round4(comparison.auc_v51_mean),
    auc_diff_mean: round4(comparison.auc_diff_mean),
    auc_diff_ci95: comparison.auc_diff_ci95.map(round4),
    leakage_note: comparison.leakage_note,
  },
  tier_rule: 'farm tier: EV/hour >= $25 and odds >= 40%; watch tier: EV/hour >= $6; low: the rest; excluded: parent token already live (entity gate), never farmed for a first token',
  accounting: accounted,
  bootstrap: {
    method: '200 seeded resamples of peer mcap/TVL ratios, category multiples refit, implied values and ranks recomputed; odds held at board values',
    reps: 200,
  },
  farm_assumptions: FARM_ASSUMPTIONS,
  farm_sensitivity: farmSensitivity(rows),
  verdict_counts: {
    farm: rows.filter((r) => r.verdict === 'farm').length,
    watch: rows.filter((r) => r.verdict === 'watch').length,
    skip: rows.filter((r) => r.verdict === 'skip').length,
  },
  rows: rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    age_days: r.age_days,
    watchlist: r.watchlist,
    launch_value_usd: r.launch_value_usd,
    launch_low_usd: r.launch_low_usd,
    launch_high_usd: r.launch_high_usd,
    token_odds: round4(r.odds),
    category_base_rate: round4(r.base_rate),
    category_protocols: r.category_n,
    category_token_bearing: r.category_token,
    low_usd: r.low_usd,
    high_usd: r.high_usd,
    multiple: round4(r.multiple),
    verdict: r.verdict,
    tier: r.tier,
    entity_gated: r.entity_gated,
    gate_reason: r.gate_reason,
    why_driver: r.why_driver,
    why_code: r.why_code,
    ev_per_hour_usd: r.ev_per_hour_usd,
    rank_range_p10_p90: [rankRanges.get(r.slug)!.p10, rankRanges.get(r.slug)!.p90],
    farm_economics: r.farm,
  })),
};
writeFileSync(join(outDir, 'board.json'), JSON.stringify(board, null, 1) + '\n');

function copyTree(from: string, to: string): string[] {
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const entry of readdirSync(from).sort()) {
    const src = join(from, entry);
    const dst = join(to, entry);
    if (statSync(src).isDirectory()) copied.push(...copyTree(src, dst));
    else {
      copyFileSync(src, dst);
      copied.push(dst);
    }
  }
  return copied;
}

copyTree(join(here, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyTree(join(here, 'screenshots'), join(outDir, 'screenshots'));

// Compact tuples, one row per line, keep the generated data file small
// enough that the whole dashboard source fits the 65,536-byte dossier
// text (v5.1 overflowed it and index.html was cut). Fields the page can
// derive are not stored: conformal band from the global factors,
// multiple from peer median and count, momentum/maturity/breadth from
// change/age/chains, farm gross/net/weeks/hours/wallets/costs from
// launch value, odds, TVL, capital and gas (app.js decodeRow mirrors
// lib/model.ts). Money is in $10k units, chains are dictionary indexes.
// [slug, name, categoryIndex, chainIndexes, tvl10k, change7d, ageDays,
//  watch, implied10k, launch10k, oddsPct, basePct, categoryN,
//  categoryToken, peerMedian, peerCount, verdictCode, evPerHour,
//  capital, gas, rankP10, rankP90, gated, whyCode]
const K10 = (x: number) => Math.round(x / 10_000);
const categories = [...new Set(rows.map((r) => r.category))].sort();
const categoryIndex = new Map(categories.map((c, i) => [c, i]));
const chainNames = [...new Set(rows.flatMap((r) => r.chains))].sort();
const chainIndex = new Map(chainNames.map((c, i) => [c, i]));
const data = {
  asOf: snapshot.as_of,
  floor: snapshot.floor_usd,
  globalMedian: Number(peers.globalMedian.toFixed(4)),
  globalPeers: peers.globalPeers,
  protocols: snapshot.protocols.length,
  watchlist: snapshot.watchlist.length,
  categories,
  chainNames,
  drivers: [...DRIVER_LABELS, ...topCategories(oddsPool(snapshot.protocols)).map((c) => `in ${c}`)],
  validation: {
    n: validation.n,
    covered: validation.covered,
    conformalSplit: Number(validation.conformal_split_coverage.toFixed(3)),
    conformalLow: Number(validation.conformal_low_factor.toFixed(4)),
    conformalHigh: Number(validation.conformal_high_factor.toFixed(2)),
    medianApe: Number(validation.median_ape.toFixed(3)),
    medianAbsLogError: Number(validation.median_abs_log_error.toFixed(3)),
    typicalFactor: Number(validation.typical_factor.toFixed(2)),
    within2x: validation.within_2x,
    medianRatio: Number(validation.median_actual_over_predicted.toFixed(2)),
    wfN: walkForward.n,
    wfMedian: Number(walkForward.median_actual_over_predicted.toFixed(2)),
    wfTypical: Number(walkForward.typical_factor.toFixed(2)),
    wfWithin2x: walkForward.within_2x,
    byCategory: validation.by_category.map((s) => [
      s.category, s.n, s.covered, Number(s.median_abs_log_error.toFixed(2)),
    ]),
  },
  oddsValidation: {
    n: oddsValidation.n,
    positives: oddsValidation.positives,
    brier: Number(oddsValidation.brier.toFixed(3)),
    baseBrier: Number(oddsValidation.base_brier.toFixed(3)),
    auc: Number(oddsValidation.auc.toFixed(3)),
  },
  strict: {
    groupedAuc: Number(strictOdds.grouped_auc.toFixed(3)),
    groupedBrier: Number(strictOdds.grouped_brier.toFixed(3)),
    ece: Number(strictOdds.grouped_ece.toFixed(3)),
    slope: Number(strictOdds.calibration_slope.toFixed(2)),
    temporalAuc: Number(strictOdds.temporal_auc.toFixed(3)),
    temporalTestN: strictOdds.temporal_test_n,
  },
  sensitivity: farmSensitivity(rows).map((s) => [s.pool_share, s.farm, s.watch]),
  comparison: {
    auc6: Number(comparison.auc_v6_mean.toFixed(3)),
    auc51: Number(comparison.auc_v51_mean.toFixed(3)),
    diff: Number(comparison.auc_diff_mean.toFixed(3)),
    diffLo: Number(comparison.auc_diff_ci95[0].toFixed(3)),
    diffHi: Number(comparison.auc_diff_ci95[1].toFixed(3)),
  },
  accounting: {
    total: accounted.total,
    ranked: accounted.ranked,
    preToken: accounted.pre_token_ranked,
    gated: accounted.entity_gated,
    withToken: accounted.with_token,
    setAside: accounted.set_aside,
    reasons: accounted.set_aside_reasons,
  },
  rows: rows.map((r) => [
    r.slug, r.name, categoryIndex.get(r.category),
    r.chains.map((c) => chainIndex.get(c)).join(','),
    K10(r.tvl_usd),
    r.change_7d === null ? null : Number(r.change_7d.toFixed(1)),
    r.age_days, r.watchlist ? 1 : 0, K10(r.implied_value_usd),
    K10(r.launch_value_usd),
    Math.round(r.odds * 100), Math.round(r.base_rate * 100),
    r.category_n, r.category_token,
    Number(r.peer_median.toFixed(3)), r.peer_count,
    r.verdict === 'farm' ? 2 : r.verdict === 'watch' ? 1 : 0,
    r.ev_per_hour_usd, r.farm.capital_usd, r.farm.gas_usd,
    rankRanges.get(r.slug)!.p10, rankRanges.get(r.slug)!.p90,
    r.entity_gated ? 1 : 0, r.why_code,
  ]),
};
const { rows: rowTuples, ...meta } = data;
writeFileSync(
  join(outDir, 'dashboard', 'data.js'),
  `window.RADAR=${JSON.stringify(meta).slice(0, -1)},"rows":[\n`
    + `${rowTuples.map((r) => JSON.stringify(r)).join(',\n')}\n]};\n`,
);

if (shots.length < 3) throw new Error(`only ${shots.length} screenshots copied, need at least 3`);
if (!existsSync(join(outDir, 'dashboard', 'index.html'))) {
  throw new Error('dashboard/index.html missing after copy');
}

writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, {
    text_max_bytes: 65_536,
    screenshots: { max: 4, max_bytes: 524_288 },
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

console.log(`token radar: ${rows.length} rows, watchlist ${rows.filter((r) => r.watchlist).length}/${snapshot.watchlist.length}, top ${rows[0]!.name} $${rows[0]!.implied_value_usd.toLocaleString('en-US')}, LOO coverage ${validation.covered}/${validation.n}, verdicts farm ${board.verdict_counts.farm} watch ${board.verdict_counts.watch} skip ${board.verdict_counts.skip}`);
