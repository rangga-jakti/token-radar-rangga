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
import { accounting, bootstrapRankRanges, buildBoard, boardIssue, compareOddsModels, FARM_ASSUMPTIONS, parseSnapshot, peerStats, validateModel, validateOdds } from './lib/model.ts';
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
const accounted = accounting(snapshot, rows);
const comparison = compareOddsModels(snapshot);
const rankRanges = bootstrapRankRanges(snapshot, rows);

mkdirSync(outDir, { recursive: true });

const round4 = (x: number) => Number(x.toFixed(4));
const board = {
  title: `Token Radar v5.1: ${accounted.pre_token_ranked} pre-token protocols ranked by calibrated token odds x launch value (CV AUC ${oddsValidation.auc.toFixed(2)}, Brier ${oddsValidation.brier.toFixed(3)} vs ${oddsValidation.base_brier.toFixed(3)} baseline, 90% conformal intervals, ${accounted.entity_gated} parent-token-live excluded)`,
  as_of: snapshot.as_of,
  source: snapshot.source,
  floor_usd: snapshot.floor_usd,
  method: 'launch value = TVL x shrunk category peer mcap/TVL median x dampened 7d momentum x maturity x chain breadth, band from peer interquartile range; token odds = ridge logistic regression (lambda 5) on leave-one-out category base rate, log TVL, age, chain count and momentum, trained on recorded token status; implied_value_usd = launch value x token odds; token-bearing protocols are peers only, never rows',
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
  },
  odds_comparison_v51_vs_v4: {
    method: 'paired repeated stratified 10-fold CV, 10 repeats, identical folds; paired bootstrap 1000 resamples of pooled out-of-fold predictions for the AUC difference interval; lambda 5 fixed before evaluation',
    lambda: comparison.lambda,
    repeats: comparison.repeats,
    auc_v51_mean: round4(comparison.auc_v51_mean),
    auc_v4_mean: round4(comparison.auc_v4_mean),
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

// Compact tuples keep the generated data file small enough that the
// dossier text still shows the whole dashboard source. Money fields are
// in thousands of dollars (suffix K in app.js decodeRow).
// [slug, name, categoryIndex, chains, tvlK, change7d, ageDays, watch,
//  impliedK, lowK, highK, launchK, oddsPct, basePct, categoryN,
//  categoryToken, multiple, peerMedian, peerCount, momentum, maturity,
//  breadth, verdictCode, evPerHour, grossEv, netEv, capital, gas,
//  weeks, hours, eligibleWallets, opportunityCost, riskCharge,
//  rankP10, rankP90]
const K = (x: number) => Math.round(x / 1000);
const categoryIndex = new Map([...new Set(rows.map((r) => r.category))].sort().map((c, i) => [c, i]));
const data = {
  asOf: snapshot.as_of,
  floor: snapshot.floor_usd,
  globalMedian: Number(peers.globalMedian.toFixed(4)),
  globalPeers: peers.globalPeers,
  protocols: snapshot.protocols.length,
  categories: [...new Set(rows.map((r) => r.category))].sort(),
  validation: {
    n: validation.n,
    covered: validation.covered,
    coverage: Number(validation.coverage.toFixed(3)),
    conformalSplit: Number(validation.conformal_split_coverage.toFixed(3)),
    conformalLow: Number(validation.conformal_low_factor.toFixed(2)),
    conformalHigh: Number(validation.conformal_high_factor.toFixed(2)),
    medianApe: Number(validation.median_ape.toFixed(3)),
    medianAbsLogError: Number(validation.median_abs_log_error.toFixed(3)),
    typicalFactor: Number(validation.typical_factor.toFixed(2)),
    within2x: validation.within_2x,
    medianRatio: Number(validation.median_actual_over_predicted.toFixed(2)),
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
  comparison: {
    auc51: Number(comparison.auc_v51_mean.toFixed(3)),
    auc4: Number(comparison.auc_v4_mean.toFixed(3)),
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
    r.slug, r.name, categoryIndex.get(r.category), r.chains.join('|'), K(r.tvl_usd),
    r.change_7d === null ? null : Number(r.change_7d.toFixed(1)), r.age_days, r.watchlist ? 1 : 0, K(r.implied_value_usd),
    K(r.low_usd), K(r.high_usd), K(r.launch_value_usd),
    Math.round(r.odds * 100), Math.round(r.base_rate * 100),
    r.category_n, r.category_token,
    Number(r.multiple.toFixed(3)), Number(r.peer_median.toFixed(3)), r.peer_count,
    Number(r.momentum.toFixed(2)), Number(r.maturity.toFixed(2)),
    Number(r.breadth.toFixed(2)),
    r.verdict === 'farm' ? 2 : r.verdict === 'watch' ? 1 : 0,
    Math.round(r.ev_per_hour_usd), r.farm.gross_ev_usd, r.farm.net_ev_usd,
    r.farm.capital_usd, r.farm.gas_usd, r.farm.weeks, r.farm.hours,
    r.farm.eligible_wallets, r.farm.opportunity_cost_usd, r.farm.risk_charge_usd,
    rankRanges.get(r.slug)!.p10, rankRanges.get(r.slug)!.p90,
    r.entity_gated ? 1 : 0, r.why_driver, r.tier,
  ]),
};
writeFileSync(
  join(outDir, 'dashboard', 'data.js'),
  `window.RADAR=${JSON.stringify(data)};\n`,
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
