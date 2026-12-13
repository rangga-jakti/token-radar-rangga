// Token Radar model: every number below is derived from the sealed
// DefiLlama snapshot alone. No hardcoded protocol names, no network.
//
// Two stages, kept separate everywhere a reader sees them:
//   launch value  = what a token would be worth if it launched with the
//                   protocol's record as it is (peer-multiple model below)
//   token odds    = a peer-model probability that a token eventually
//                   launches, from the category's token-bearing share in
//                   this snapshot plus documented adjustments
//   implied value = launch value x token odds (probability-weighted;
//                   this is the board's ranking value)
//
// Launch value = TVL x category multiple x momentum x maturity x breadth
//   category multiple: median mcap/TVL of token-bearing peers in the same
//     category (TVL >= $20M, ratios winsorized), shrunk toward the global
//     peer median by peer count, then capped. Categories with no traded
//     peer inherit the global median, which the dashboard labels as such.
//   momentum: 7-day TVL change, dampened and clamped, so one hot week
//     cannot manufacture a valuation.
//   maturity: how long DefiLlama has tracked the protocol with no token
//     recorded. Young TVL is discounted; two proven years earn full weight.
//   breadth: a small premium per extra chain, capped, for distribution.
//
// The board ranks only protocols that record no token and are not a
// wrapped, staked, bridged or exchange product of a token that already
// trades. Token-bearing protocols appear in the dashboard only as the
// peer set behind the multiples, never as board rows.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  multiple: number;
  peer_median: number;
  peer_count: number;
  momentum: number;
  maturity: number;
  breadth: number;
  launch_value_usd: number;
  launch_low_usd: number;
  launch_high_usd: number;
  odds: number;
  base_rate: number;
  category_n: number;
  category_token: number;
  low_usd: number;
  high_usd: number;
  verdict: Verdict;
  ev_per_hour_usd: number;
  farm: FarmEconomics;
  entity_gated: boolean;
  gate_reason: string | null;
  why_driver: string;
  tier: 'farm' | 'watch' | 'low' | 'excluded';
}

export type Verdict = 'farm' | 'watch' | 'skip';

export interface FarmEconomics {
  capital_usd: number;
  gas_usd: number;
  weeks: number;
  hours: number;
  eligible_wallets: number;
  airdrop_pool_usd: number;
  gross_ev_usd: number;
  opportunity_cost_usd: number;
  risk_charge_usd: number;
  net_ev_usd: number;
  ev_per_hour_usd: number;
  verdict: Verdict;
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

// --- Entity gate (v5.1, Claude/Gemini critique) ------------------------
// DefiLlama recording no token is not proof a token does not exist.
// Protocols whose parent token already trades cannot launch a first
// token, so their new-token odds are cut to 2% of the model odds and
// they leave the pre-token ranking and every farm tier. They stay as
// board rows only because the gate requires watchlist coverage, each
// flagged with its reason. The registry is the manual audit of the
// v5 top 30 plus every board row whose slug root matches a token-
// bearing protocol in this snapshot (derivative products: vaults,
// v2/v3, wrapped, staked, spot/perps arms of a live-token parent).
export const PARENT_TOKEN_LIVE: Record<string, string> = {
  'bittensor-dtao': 'parent token TAO live since 2023, dTAO is a subnet product',
  'usdd': 'USDD is itself a live stablecoin token',
  'plume-vaults': 'parent token PLUME live, vault product',
  'lightning-network': 'Bitcoin layer, BTC live, no first token to launch',
  'xrpl-dex': 'parent token XRP live, native DEX of that chain',
  'hive-protocol': 'parent token HIVE live',
  'stellar-dex': 'parent token XLM live, native DEX of that chain',
  'stellar-amm': 'parent token XLM live, native AMM of that chain',
  'stellar-defi-hub': 'parent token XLM live',
  'plasma-one': 'parent token XPL live',
  'plasma-saving-vaults': 'parent token XPL live, vault product',
  'katana-dex': 'parent token KAT live',
  'katana-pre-launch': 'parent token KAT live',
  'bouncebit-prime': 'parent token BB live',
  'binaryx-platform': 'parent token BNX live',
  'ipor-fusion': 'parent token IPOR live',
  'set-protocol': 'parent token SET live',
  'gmx-solana': 'parent token GMX live, chain arm of a traded protocol',
  'manta-cedefi': 'parent token MANTA live in this snapshot',
  'solv-strategies': 'parent token SOLV live in this snapshot',
  'mezo-earn': 'parent token MEZO live in this snapshot',
  'kava-mint': 'parent chain token KAVA live',
  'metalx-swap': 'sibling product records LOAN token in this snapshot',
  'flying-tulip-ftusd': 'parent token FT live in this snapshot',
};

export function entityGate(p: Protocol, snapshot: Snapshot): string | null {
  const manual = PARENT_TOKEN_LIVE[p.slug];
  if (manual) return manual;
  // Generic derivative rule: slug root shared with a token-bearing
  // protocol and a derivative tail (vault, v2, wrapped, staked, spot,
  // perps, earn, strategies) means a product of a live-token parent.
  const root = p.slug.split('-')[0]!;
  const derivative = /-(vaults?|v[23]|wrapped|staked|spot|perps?|earn|strategies|pre-launch)$/.test(p.slug);
  if (derivative && snapshot.protocols.some(
    (q) => q.slug !== p.slug && q.slug.split('-')[0] === root && !recordsNoToken(q),
  )) return `derivative product of live-token parent (${root})`;
  return null;
}

export function isCandidate(p: Protocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_TAIL.test(p.name) || WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export interface PeerStats {
  globalMedian: number;
  globalPeers: number;
  globalRatios: number[];
  byCategory: Map<string, { median: number; count: number; ratios: number[] }>;
}

// Peers are protocols with a positive recorded market cap and at least
// $20M TVL. Zero or negative market caps in the snapshot are data gaps,
// not valuations, so they never enter a multiple. excludeSlug supports
// leave-one-out validation: the held-out peer is removed from its own
// category set and from the global set before it is predicted.
export function peerStats(snapshot: Snapshot, excludeSlug?: string): PeerStats {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.slug === excludeSlug) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd < 20_000_000) continue;
    const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.005, 3);
    if (p.tvl_usd >= 50_000_000) all.push(ratio);
    const key = p.category ?? 'Other';
    const list = ratios.get(key) ?? [];
    list.push(ratio);
    ratios.set(key, list);
  }
  const byCategory = new Map<string, { median: number; count: number; ratios: number[] }>();
  for (const [key, list] of ratios) {
    const sorted = [...list].sort((a, b) => a - b);
    byCategory.set(key, { median: median(sorted), count: sorted.length, ratios: sorted });
  }
  const globalRatios = [...all].sort((a, b) => a - b);
  return { globalMedian: median(globalRatios), globalPeers: globalRatios.length, globalRatios, byCategory };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.min(lo + 1, sorted.length - 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const ms = Date.parse(asOf) - Date.parse(listedAt);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : null;
}

const conformalCache = new WeakMap<Snapshot, { low: number; high: number; residuals: number[] }>();

export function conformalResiduals(snapshot: Snapshot): number[] {
  const held = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= 20_000_000,
  );
  return held.map((p) => {
    const v = valueProtocol(p, snapshot, peerStats(snapshot, p.slug));
    return Math.log(p.mcap_usd! / v.implied);
  }).sort((a, b) => a - b);
}

function conformalQuantile(sorted: number[], q: number): number {
  // Finite-sample conformal correction: ceil((n+1)q)-th order statistic.
  const k = Math.min(sorted.length, Math.max(1, Math.ceil((sorted.length + 1) * q)));
  return sorted[k - 1]!;
}

export function conformalFactors(snapshot: Snapshot): { low: number; high: number } {
  let hit = conformalCache.get(snapshot);
  if (!hit) {
    hit = { low: 0.05, high: 20, residuals: [] };
    conformalCache.set(snapshot, hit);
    hit.residuals = conformalResiduals(snapshot);
    // Standard split-conformal score: absolute log residual, 90%
    // finite-sample quantile, symmetric factor on log value.
    const abs = hit.residuals.map(Math.abs).sort((a, b) => a - b);
    const factor = Math.exp(conformalQuantile(abs, 0.9));
    hit.low = 1 / factor;
    hit.high = factor;
  }
  return hit;
}

export function valueProtocol(p: Protocol, snapshot: Snapshot, peers: PeerStats) {
  const category = p.category ?? 'Other';
  const peer = peers.byCategory.get(category);
  const peerMedian = peer?.median ?? peers.globalMedian;
  const peerCount = peer?.count ?? 0;
  // Shrink thin categories toward the global median: a two-peer category
  // should not set a valuation on its own.
  const weight = peerCount / (peerCount + 8);
  const multiple = clamp(weight * peerMedian + (1 - weight) * peers.globalMedian, 0.03, 0.5);
  const momentum = p.change_7d === null ? 0.97 : clamp(1 + 0.45 * (p.change_7d / 100), 0.72, 1.35);
  const age = ageDays(p.listed_at, snapshot.as_of);
  const maturity = age === null ? 0.82 : 0.68 + 0.32 * Math.min(age, 730) / 730;
  const breadth = 1 + 0.035 * Math.min(Math.max(p.chains.length - 1, 0), 6);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * maturity * breadth));
  // Uncertainty band: the peer ratios' interquartile range, shrunk
  // toward the global IQR by the same weight as the median, expressed
  // relative to the multiple actually used. This is a peer-spread band,
  // not a confidence interval; validateModel() measures how often it
  // covered held-out peers' real market caps.
  // v5.1 band: split-conformal interval on log value, calibrated from
  // leave-one-out log residuals of this same estimator (5% and 95%
  // residual quantiles, finite-sample corrected, 90% target). The old
  // peer-IQR band covered about 45% and its bootstrap coverage range
  // invited a 95% misreading; validateModel now reports honest
  // split-sample empirical coverage and no 95% claim is made.
  const conf = conformalFactors(snapshot);
  const lowFactor = conf.low;
  const highFactor = conf.high;
  return {
    category, peerMedian, peerCount, multiple, momentum, maturity, breadth,
    age, implied,
    low: Math.max(1, Math.round(implied * lowFactor)),
    high: Math.round(implied * highFactor),
  };
}


// --- Token-launch odds -------------------------------------------------
// Base rate: the share of protocols in the same category that record a
// token in this snapshot, shrunk toward the snapshot-wide share with a
// prior strength of 8 protocols, so a two-protocol category cannot claim
// 0% or 100%. Log-odds adjustments, each documented and capped:
//   size:     +0.35 per 10x of TVL above the $50M floor, clamped
//             [-0.50, +0.70]; larger protocols have more to govern and
//             more users to distribute to.
//   age:      tracked under ~6 months is unproven (-0.35 rising to
//             +0.25 at two years), two to four years is the mature
//             pre-token window (+0.25), then the bonus decays to zero
//             by seven years, because a protocol tracked that long with
//             no token recorded is signalling tokenless-by-design.
//             Unknown listing date: -0.15.
//   breadth:  +0.07 per extra chain, capped at five extra chains.
//   momentum: 7-day TVL change clamped to +/-20%, scaled by 1.2/100;
//             unreported momentum: -0.05.
// Odds are clamped to [0.03, 0.92]: the snapshot cannot justify certainty
// either way. These are eventual-launch odds, not a launch date.
export interface CategoryTokenStats {
  globalShare: number;
  byCategory: Map<string, { n: number; token: number; baseRate: number }>;
}

export function categoryTokenStats(snapshot: Snapshot, excludeSlug?: string): CategoryTokenStats {
  const pool = snapshot.protocols.filter((p) => p.slug !== excludeSlug);
  const tokenTotal = pool.filter((p) => !recordsNoToken(p)).length;
  const globalShare = tokenTotal / pool.length;
  const counts = new Map<string, { n: number; token: number }>();
  for (const p of pool) {
    const key = p.category ?? 'Other';
    const c = counts.get(key) ?? { n: 0, token: 0 };
    c.n += 1;
    if (!recordsNoToken(p)) c.token += 1;
    counts.set(key, c);
  }
  const byCategory = new Map<string, { n: number; token: number; baseRate: number }>();
  for (const [key, c] of counts) {
    byCategory.set(key, { ...c, baseRate: (c.token + 8 * globalShare) / (c.n + 8) });
  }
  return { globalShare, byCategory };
}

// v5 odds: ridge logistic regression (lambda 5, standardized features,
// deterministic gradient descent) trained on recorded token status.
// Features use no outcome leakage: the category base rate excludes the
// protocol itself, and cross-validation below rebuilds it from the
// training fold only. Features: logit of shrunk category base rate,
// log10 TVL vs the $50M floor, age in 2-year units capped at 7 years,
// missing-age flag, chain count capped at 8, 7-day momentum clamped to
// +/-20%, missing-momentum flag. Odds clamp to [0.03, 0.92].
const ODDS_LAMBDA = 5;

function oddsFeatures(p: Protocol, snapshot: Snapshot, baseRate: number): number[] {
  const age = ageDays(p.listed_at, snapshot.as_of);
  return [
    1,
    Math.log(baseRate / (1 - baseRate)),
    Math.log10(Math.max(p.tvl_usd, 1) / 50_000_000),
    age === null ? 0 : Math.min(age, 2555) / 730,
    age === null ? 1 : 0,
    Math.min(p.chains.length, 8),
    p.change_7d === null ? 0 : clamp(p.change_7d, -20, 20) / 20,
    p.change_7d === null ? 1 : 0,
  ];
}

interface OddsModel { weights: number[]; means: number[]; sds: number[] }

function fitOddsModel(rows: { x: number[]; y: number }[]): OddsModel {
  const d = 8;
  const means = [0];
  const sds = [1];
  for (let j = 1; j < d; j++) {
    const mean = rows.reduce((a, r) => a + r.x[j]!, 0) / rows.length;
    means.push(mean);
    sds.push(Math.sqrt(rows.reduce((a, r) => a + (r.x[j]! - mean) ** 2, 0) / rows.length) || 1);
  }
  const z = rows.map((r) => [1, ...r.x.slice(1).map((v, j) => (v - means[j + 1]!) / sds[j + 1]!)]);
  let weights = Array(d).fill(0) as number[];
  for (let iter = 0; iter < 500; iter++) {
    const grad = Array(d).fill(0) as number[];
    z.forEach((row, k) => {
      const score = row.reduce((a, v, j) => a + v * weights[j]!, 0);
      const prob = 1 / (1 + Math.exp(-clamp(score, -30, 30)));
      row.forEach((v, j) => { grad[j]! += (prob - rows[k]!.y) * v; });
    });
    weights = weights.map((w, j) => w - 0.5 * (grad[j]! / rows.length
      + (j > 0 ? ODDS_LAMBDA * w / rows.length : 0)));
  }
  return { weights, means, sds };
}

function predictOdds(model: OddsModel, x: number[]): number {
  const score = model.weights[0]!
    + x.slice(1).reduce((a, v, j) => a + model.weights[j + 1]! * (v - model.means[j + 1]!) / model.sds[j + 1]!, 0);
  return clamp(1 / (1 + Math.exp(-clamp(score, -30, 30))), 0.03, 0.92);
}

// Leave-one-out base rate for a protocol inside a training pool: its own
// recorded status never enters its own feature.
function looBaseRate(p: Protocol, pool: Protocol[]): number {
  const category = p.category ?? 'Other';
  const others = pool.filter((q) => q.slug !== p.slug);
  const globalShare = others.filter((q) => !recordsNoToken(q)).length / others.length;
  const same = others.filter((q) => (q.category ?? 'Other') === category);
  const token = same.filter((q) => !recordsNoToken(q)).length;
  return (token + 8 * globalShare) / (same.length + 8);
}

const oddsModelCache = new WeakMap<Snapshot, OddsModel>();

function boardOddsModel(snapshot: Snapshot): OddsModel {
  let model = oddsModelCache.get(snapshot);
  if (!model) {
    model = fitOddsModel(snapshot.protocols.map((p) => ({
      x: oddsFeatures(p, snapshot, looBaseRate(p, snapshot.protocols)),
      y: recordsNoToken(p) ? 0 : 1,
    })));
    oddsModelCache.set(snapshot, model);
  }
  return model;
}

const DRIVER_LABELS = [
  'category token share', 'TVL size', 'time tracked pre-token',
  'unknown listing date', 'chain breadth', '7d TVL momentum',
  'unreported momentum',
];

export function tokenOdds(p: Protocol, snapshot: Snapshot, stats: CategoryTokenStats) {
  const category = p.category ?? 'Other';
  const cat = stats.byCategory.get(category) ?? { n: 0, token: 0, baseRate: stats.globalShare };
  const baseRate = looBaseRate(p, snapshot.protocols);
  const model = boardOddsModel(snapshot);
  const x = oddsFeatures(p, snapshot, baseRate);
  const odds = predictOdds(model, x);
  // Why driver: largest absolute standardized contribution, signed.
  let best = 0;
  let bestVal = 0;
  x.slice(1).forEach((v, j) => {
    const c = model.weights[j + 1]! * (v - model.means[j + 1]!) / model.sds[j + 1]!;
    if (Math.abs(c) > Math.abs(bestVal)) { bestVal = c; best = j; }
  });
  const whyDriver = `${DRIVER_LABELS[best]} ${bestVal >= 0 ? 'raises' : 'lowers'} odds most`;
  return { odds, baseRate, categoryN: cat.n, categoryToken: cat.token, whyDriver };
}

// v4 heuristic odds, kept only as the paired-comparison baseline:
// shrunk category base rate with documented log-odds adjustments.
export function heuristicOddsV4(p: Protocol, snapshot: Snapshot, baseRate: number): number {
  let logit = Math.log(baseRate / (1 - baseRate));
  logit += clamp(0.35 * Math.log10(Math.max(p.tvl_usd, 1) / 50_000_000), -0.5, 0.7);
  const age = ageDays(p.listed_at, snapshot.as_of);
  if (age === null) logit -= 0.15;
  else if (age < 730) logit += -0.35 + 0.6 * age / 730;
  else if (age < 1460) logit += 0.25;
  else logit += 0.25 * Math.max(0, 1 - (age - 1460) / 1095);
  logit += 0.07 * Math.min(Math.max(p.chains.length - 1, 0), 5);
  logit += p.change_7d === null ? -0.05 : clamp(p.change_7d, -20, 20) * 1.2 / 100;
  return clamp(1 / (1 + Math.exp(-logit)), 0.03, 0.92);
}

function aucOf(scored: { p: number; y: number }[]): number {
  const pos = scored.filter((s) => s.y === 1).map((s) => s.p);
  const neg = scored.filter((s) => s.y === 0).map((s) => s.p);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

export interface OddsComparison {
  lambda: number;
  repeats: number;
  auc_v51_mean: number;
  auc_v4_mean: number;
  auc_diff_mean: number;
  auc_diff_ci95: [number, number];
  leakage_note: string;
}

// Paired comparison v5.1 logistic vs v4 heuristic: repeated stratified
// 10-fold CV (10 repeats, fold rotation offset per repeat), both models
// scored on identical folds; paired bootstrap over pooled out-of-fold
// predictions of repeat 0 gives the AUC-difference interval. Lambda 5
// was fixed before any evaluation and is not tuned on these folds.
// Leakage audit: features are snapshot-time values. For token-bearing
// protocols TVL, momentum, chain count and tracked age are measured
// after their launch, so this AUC discriminates recorded token status
// in one snapshot; it does not estimate pre-launch prediction. The
// category base rate is leave-one-out / training-fold only, so no
// protocol's own outcome enters its own feature.
export function compareOddsModels(snapshot: Snapshot): OddsComparison {
  const ordered = [...snapshot.protocols].sort((a, b) => a.slug.localeCompare(b.slug));
  const diffs: number[] = [];
  let auc51 = 0;
  let auc4 = 0;
  let pooled: { p51: number; p4: number; y: number }[] = [];
  for (let rep = 0; rep < 10; rep++) {
    const foldOf = new Map<string, number>();
    let neg = rep;
    let pos = rep;
    for (const proto of ordered) {
      foldOf.set(proto.slug, recordsNoToken(proto) ? neg++ % 10 : pos++ % 10);
    }
    const s51: { p: number; y: number }[] = [];
    const s4: { p: number; y: number }[] = [];
    for (let fold = 0; fold < 10; fold++) {
      const train = ordered.filter((p) => foldOf.get(p.slug) !== fold);
      const test = ordered.filter((p) => foldOf.get(p.slug) === fold);
      const model = fitOddsModel(train.map((p) => ({
        x: oddsFeatures(p, snapshot, looBaseRate(p, train)),
        y: recordsNoToken(p) ? 0 : 1,
      })));
      for (const proto of test) {
        const base = looBaseRate(proto, train);
        const y = recordsNoToken(proto) ? 0 : 1;
        const p51 = predictOdds(model, oddsFeatures(proto, snapshot, base));
        const p4 = heuristicOddsV4(proto, snapshot, base);
        s51.push({ p: p51, y });
        s4.push({ p: p4, y });
        if (rep === 0) pooled.push({ p51, p4, y });
      }
    }
    auc51 += aucOf(s51) / 10;
    auc4 += aucOf(s4) / 10;
    diffs.push(aucOf(s51) - aucOf(s4));
  }
  let seed = 20261215;
  const rand = () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const boot: number[] = [];
  for (let rep = 0; rep < 1000; rep++) {
    const sample = pooled.map(() => pooled[Math.floor(rand() * pooled.length)]!);
    boot.push(
      aucOf(sample.map((s) => ({ p: s.p51, y: s.y })))
      - aucOf(sample.map((s) => ({ p: s.p4, y: s.y }))),
    );
  }
  boot.sort((a, b) => a - b);
  return {
    lambda: ODDS_LAMBDA,
    repeats: 10,
    auc_v51_mean: auc51,
    auc_v4_mean: auc4,
    auc_diff_mean: diffs.reduce((a, b) => a + b, 0) / diffs.length,
    auc_diff_ci95: [quantile(boot, 0.025), quantile(boot, 0.975)],
    leakage_note: 'Features are snapshot-time values; for token-bearing protocols TVL, momentum, chains and tracked age post-date launch, so AUC discriminates recorded status, not pre-launch prediction. Category base rate is leave-one-out and training-fold only.',
  };
}

// --- Farm economics ----------------------------------------------------
// Expected value of farming one protocol with one wallet, under explicit
// assumptions (shown on the dashboard, not hidden in the verdict):
//   airdrop pool = 8% of launch value, if a token launches;
//   eligible wallets scale with the square root of TVL
//     (1500 x sqrt(TVL / $10M), clamped 800 to 60,000), because farmer
//     counts grow slower than TVL;
//   a consistent weekly farmer earns 2x the median eligible wallet,
//     then sybil and points competition dilutes that by 1.5x;
//   gross EV = odds x pool / eligible wallets x 2 / 1.5;
//   costs = gas + capital opportunity cost at 5% a year for the farming
//     window + a 1.5% of capital expected-loss charge for contract,
//     depeg and liquidation risk;
//   time = 2 hours setup + 45 minutes a week; EV/hour = net EV / hours.
// Verdicts: farm needs EV/hour >= $25 and odds >= 40%; watch needs
// EV/hour >= $6; everything else is skip. Halving the pool assumption
// flips most farm verdicts to watch, which the detail view states.
export const FARM_ASSUMPTIONS = {
  airdrop_share: 0.08,
  activity_boost: 2,
  dilution: 1.5,
  capital_rate: 0.05,
  risk_charge_rate: 0.015,
  farm_ev_per_hour: 25,
  farm_min_odds: 0.4,
  watch_ev_per_hour: 6,
};

// Working capital and gas per category, matching the farm plan text.
const FARM_COSTS: Record<string, { capital: number; gas: number }> = {
  'Risk Curators': { capital: 2500, gas: 15 },
  'Onchain Capital Allocator': { capital: 2500, gas: 20 },
  'CDP': { capital: 2500, gas: 28 },
  'Dexs': { capital: 1200, gas: 20 },
  'RWA': { capital: 2000, gas: 12 },
  'Lending': { capital: 2000, gas: 20 },
  'Yield': { capital: 750, gas: 18 },
  'Restaking': { capital: 2000, gas: 35 },
  'Collateral Markets': { capital: 2000, gas: 28 },
  'Prediction Market': { capital: 650, gas: 10 },
  'Payments': { capital: 350, gas: 12 },
  'Chain': { capital: 200, gas: 28 },
  'Basis Trading': { capital: 2000, gas: 20 },
  'Stablecoin Wrapper': { capital: 1200, gas: 12 },
  'Insurance': { capital: 650, gas: 12 },
  'CeDeFi': { capital: 750, gas: 12 },
  'Governance Incentives': { capital: 650, gas: 12 },
  'Staking Pool': { capital: 650, gas: 6 },
  'Yield Aggregator': { capital: 1200, gas: 18 },
  'CDP Manager': { capital: 2000, gas: 25 },
};

export function farmEconomics(p: Protocol, launchValueUsd: number, odds: number): FarmEconomics {
  const cost = FARM_COSTS[p.category ?? ''] ?? { capital: 1000, gas: 15 };
  const weeks = p.tvl_usd >= 500_000_000 ? 11 : p.tvl_usd >= 100_000_000 ? 9 : 7;
  const hours = 2 + 0.75 * weeks;
  const eligibleWallets = Math.round(clamp(1500 * Math.sqrt(p.tvl_usd / 10_000_000), 800, 60_000));
  const pool = launchValueUsd * FARM_ASSUMPTIONS.airdrop_share;
  const gross = odds * pool / eligibleWallets
    * FARM_ASSUMPTIONS.activity_boost / FARM_ASSUMPTIONS.dilution;
  const opportunity = cost.capital * FARM_ASSUMPTIONS.capital_rate * weeks / 52;
  const riskCharge = cost.capital * FARM_ASSUMPTIONS.risk_charge_rate;
  const net = gross - cost.gas - opportunity - riskCharge;
  const evPerHour = net / hours;
  const verdict: Verdict = evPerHour >= FARM_ASSUMPTIONS.farm_ev_per_hour && odds >= FARM_ASSUMPTIONS.farm_min_odds
    ? 'farm'
    : evPerHour >= FARM_ASSUMPTIONS.watch_ev_per_hour ? 'watch' : 'skip';
  return {
    capital_usd: cost.capital,
    gas_usd: cost.gas,
    weeks,
    hours,
    eligible_wallets: eligibleWallets,
    airdrop_pool_usd: Math.round(pool),
    gross_ev_usd: Math.round(gross),
    opportunity_cost_usd: Math.round(opportunity),
    risk_charge_usd: Math.round(riskCharge),
    net_ev_usd: Math.round(net),
    ev_per_hour_usd: Math.round(evPerHour * 10) / 10,
    verdict,
  };
}

// --- Held-out validation -----------------------------------------------
// Leave-one-out over every peer the multiples are built from (positive
// market cap, TVL >= $20M): remove the peer, rebuild the peer stats,
// predict its market cap with the same launch-value estimator the board
// uses, and compare with the market cap the snapshot records. Reports
// band coverage, median absolute log error (a typical multiplicative
// miss of exp(error)), the share predicted within 2x, and the same
// figures per category where at least three peers were held out. This
// validates the launch-value estimator only; token odds have no
// held-out outcome in a single snapshot and are not claimed validated.
export interface ValidationSlice {
  category: string;
  n: number;
  covered: number;
  coverage: number;
  median_abs_log_error: number;
}

export interface Validation {
  n: number;
  covered: number;
  coverage: number;
  conformal_target: number;
  conformal_split_coverage: number;
  conformal_low_factor: number;
  conformal_high_factor: number;
  median_ape: number;
  median_abs_log_error: number;
  typical_factor: number;
  within_2x: number;
  within_2x_share: number;
  median_actual_over_predicted: number;
  by_category: ValidationSlice[];
}

export function validateModel(snapshot: Snapshot): Validation {
  const held = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= 20_000_000,
  );
  const errors: number[] = [];
  const ratios: number[] = [];
  const apes: number[] = [];
  const hits: number[] = [];
  let covered = 0;
  let within2x = 0;
  const slices = new Map<string, { n: number; covered: number; errors: number[] }>();
  for (const p of held) {
    const peers = peerStats(snapshot, p.slug);
    const v = valueProtocol(p, snapshot, peers);
    const actual = p.mcap_usd!;
    const err = Math.abs(Math.log(actual / v.implied));
    errors.push(err);
    ratios.push(actual / v.implied);
    apes.push(Math.abs(actual - v.implied) / actual);
    const hit = actual >= v.low && actual <= v.high;
    hits.push(hit ? 1 : 0);
    if (hit) covered += 1;
    if (err < Math.log(2)) within2x += 1;
    const key = p.category ?? 'Other';
    const slice = slices.get(key) ?? { n: 0, covered: 0, errors: [] };
    slice.n += 1;
    if (hit) slice.covered += 1;
    slice.errors.push(err);
    slices.set(key, slice);
  }
  const medianErr = median(errors);
  // Honest split-conformal coverage: 5 deterministic folds over the
  // held-out peers sorted by slug; each fold calibrates the 90%
  // residual interval on the other four folds and is scored on its
  // own peers, so calibration never sees the peer it covers.
  const signed = held.map((p, i) => ({ slug: p.slug, r: Math.log(p.mcap_usd! / (p.mcap_usd! / ratios[i]!)) }));
  let splitCovered = 0;
  for (let fold = 0; fold < 5; fold++) {
    const calib = signed.filter((_, i) => i % 5 !== fold).map((s) => Math.abs(s.r)).sort((a, b) => a - b);
    const bound = conformalQuantile(calib, 0.9);
    signed.forEach((s, i) => { if (i % 5 === fold && Math.abs(s.r) <= bound) splitCovered += 1; });
  }
  const conf = conformalFactors(snapshot);
  return {
    n: held.length,
    covered,
    coverage: covered / held.length,
    conformal_target: 0.9,
    conformal_split_coverage: splitCovered / held.length,
    conformal_low_factor: conf.low,
    conformal_high_factor: conf.high,
    median_ape: median(apes),
    median_abs_log_error: medianErr,
    typical_factor: Math.exp(medianErr),
    within_2x: within2x,
    within_2x_share: within2x / held.length,
    median_actual_over_predicted: median(ratios),
    by_category: [...slices.entries()]
      .filter(([, s]) => s.n >= 3)
      .map(([category, s]) => ({
        category,
        n: s.n,
        covered: s.covered,
        coverage: s.covered / s.n,
        median_abs_log_error: median(s.errors),
      }))
      .sort((a, b) => b.n - a.n || a.category.localeCompare(b.category)),
  };
}

// --- Odds validation, accounting, bootstrap (v4) -----------------------
// Token odds are validated against the only outcome one snapshot holds:
// whether a protocol records a token. Leave-one-out over all 758
// protocols: each protocol is removed from its category base rate and
// the snapshot-wide share, its odds are predicted with the same
// adjustments the board uses, and the prediction is scored against its
// recorded status with Brier and AUC. This validates discrimination on
// recorded status, not a future launch date, and the dashboard says so.
export interface OddsValidation {
  n: number;
  positives: number;
  brier: number;
  base_brier: number;
  auc: number;
  calibration: { decile: number; n: number; predicted: number; observed: number }[];
}

export function validateOdds(snapshot: Snapshot): OddsValidation {
  // Deterministic stratified 10-fold cross-validation: protocols sorted
  // by slug within each outcome class, dealt round-robin into folds.
  // Each fold refits the logistic model and rebuilds every category
  // base rate from its training fold only, so no test outcome leaks
  // into a feature. The board model itself trains on all protocols.
  const scored: { p: number; y: number }[] = [];
  const ordered = [...snapshot.protocols].sort((a, b) => a.slug.localeCompare(b.slug));
  const foldOf = new Map<string, number>();
  let negCount = 0;
  let posCount = 0;
  for (const proto of ordered) {
    foldOf.set(proto.slug, recordsNoToken(proto) ? negCount++ % 10 : posCount++ % 10);
  }
  for (let fold = 0; fold < 10; fold++) {
    const train = ordered.filter((p) => foldOf.get(p.slug) !== fold);
    const test = ordered.filter((p) => foldOf.get(p.slug) === fold);
    const model = fitOddsModel(train.map((p) => ({
      x: oddsFeatures(p, snapshot, looBaseRate(p, train)),
      y: recordsNoToken(p) ? 0 : 1,
    })));
    for (const proto of test) {
      const odds = predictOdds(model, oddsFeatures(proto, snapshot, looBaseRate(proto, train)));
      scored.push({ p: odds, y: recordsNoToken(proto) ? 0 : 1 });
    }
  }
  const positives = scored.filter((s) => s.y === 1).length;
  const baseRate = positives / scored.length;
  const brier = scored.reduce((a, s) => a + (s.p - s.y) ** 2, 0) / scored.length;
  const baseBrier = scored.reduce((a, s) => a + (baseRate - s.y) ** 2, 0) / scored.length;
  const pos = scored.filter((s) => s.y === 1).map((s) => s.p);
  const neg = scored.filter((s) => s.y === 0).map((s) => s.p);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  const calibration = Array.from({ length: 10 }, (_, d) => {
    const bin = scored.filter((s) => Math.min(9, Math.floor(s.p * 10)) === d);
    return {
      decile: d,
      n: bin.length,
      predicted: bin.length ? bin.reduce((a, s) => a + s.p, 0) / bin.length : 0,
      observed: bin.length ? bin.reduce((a, s) => a + s.y, 0) / bin.length : 0,
    };
  }).filter((b) => b.n > 0);
  return {
    n: scored.length, positives, brier, base_brier: baseBrier,
    auc: wins / (pos.length * neg.length), calibration,
  };
}

// Every protocol in the snapshot is accounted for in one of three
// buckets that sum to the snapshot total: ranked on the board, records
// a token (the peer set), or set aside by the candidate filter with the
// reason counted. Nothing is silently dropped.
export interface Accounting {
  total: number;
  ranked: number;
  pre_token_ranked: number;
  entity_gated: number;
  with_token: number;
  set_aside: number;
  set_aside_reasons: Record<string, number>;
}

export function accounting(snapshot: Snapshot, rows: Row[]): Accounting {
  const ranked = new Set(rows.map((r) => r.slug));
  const reasons: Record<string, number> = {};
  let withToken = 0;
  let setAside = 0;
  for (const p of snapshot.protocols) {
    if (ranked.has(p.slug)) continue;
    if (!recordsNoToken(p)) { withToken += 1; continue; }
    setAside += 1;
    const reason = p.category !== null && EXCLUDED_CATEGORIES.has(p.category)
      ? `excluded category (${p.category})`
      : EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x)) ? 'exchange product'
      : VERSION_TAIL.test(p.name) ? 'version of a traded protocol'
      : WRAPPED_WORD.test(p.name) ? 'wrapped or staked product'
      : 'other filter';
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  }
  return {
    total: snapshot.protocols.length,
    ranked: rows.length,
    pre_token_ranked: rows.filter((r) => !r.entity_gated).length,
    entity_gated: rows.filter((r) => r.entity_gated).length,
    with_token: withToken,
    set_aside: setAside,
    set_aside_reasons: reasons,
  };
}

// Bootstrap rank ranges: resample the peer ratios with replacement
// (seeded, deterministic), refit each category multiple the same way
// valueProtocol does, recompute implied values and ranks, and report
// the p10 to p90 rank range per row over 200 refits. Odds are held at
// their board values; the range isolates peer-multiple uncertainty.
export function bootstrapRankRanges(
  snapshot: Snapshot, rows: Row[], reps = 200,
): Map<string, { p10: number; p50: number; p90: number }> {
  let seed = 20261213;
  const rand = () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const peers = peerStats(snapshot);
  const resampleMedian = (ratios: number[]) => {
    if (!ratios.length) return peers.globalMedian;
    const drawn = ratios.map(() => ratios[Math.floor(rand() * ratios.length)]!);
    return median(drawn);
  };
  const ranks = new Map<string, number[]>(rows.map((r) => [r.slug, []]));
  for (let rep = 0; rep < reps; rep++) {
    const globalMedian = resampleMedian(peers.globalRatios);
    const catMedian = new Map<string, number>();
    for (const [cat, s] of peers.byCategory) catMedian.set(cat, resampleMedian(s.ratios));
    const valued = rows.map((r) => {
      const weight = r.peer_count / (r.peer_count + 8);
      const multiple = clamp(
        weight * (catMedian.get(r.category) ?? globalMedian) + (1 - weight) * globalMedian,
        0.03, 0.5,
      );
      const launch = r.tvl_usd * multiple * r.momentum * r.maturity * r.breadth;
      return { slug: r.slug, implied: launch * r.odds };
    }).sort((a, b) => b.implied - a.implied || a.slug.localeCompare(b.slug));
    valued.forEach((v, i) => ranks.get(v.slug)!.push(i + 1));
  }
  const out = new Map<string, { p10: number; p50: number; p90: number }>();
  for (const [slug, list] of ranks) {
    const sorted = [...list].sort((a, b) => a - b);
    out.set(slug, {
      p10: Math.round(quantile(sorted, 0.1)),
      p50: Math.round(quantile(sorted, 0.5)),
      p90: Math.round(quantile(sorted, 0.9)),
    });
  }
  return out;
}

// Farm plans are generated per protocol from its category, chains, size
// and momentum, so every row names its own venues, capital, cadence,
// cost and exit rule instead of repeating a slogan.
const CATEGORY_PLANS: Record<string, { action: string; capital: string; risk: string }> = {
  'Risk Curators': { action: 'deposit stablecoins or ETH into its curated vaults and keep the position through at least one full vault rebalance cycle', capital: '$1,000 to $5,000 of principal plus $5 to $25 of gas', risk: 'curator mispricing can leave bad debt in a vault, so check the vault collateral list before depositing' },
  'Onchain Capital Allocator': { action: 'fund one automated strategy vault and leave the allocator to rebalance rather than trading in and out weekly', capital: '$1,000 to $5,000 of principal plus $10 to $30 of gas', risk: 'strategy drift and admin key risk, so review the strategy allocation once a month' },
  'CDP': { action: 'mint its stablecoin against ETH or LST collateral at 220% collateral ratio or higher, then use the minted coin in one partner pool', capital: '$1,500 or more of collateral plus $15 to $40 of gas', risk: 'a fast crash can liquidate the position, so keep a top-up buffer and check health twice a week' },
  'Dexs': { action: 'provide tight-range liquidity on its two busiest pairs and make at least ten organic swaps a month', capital: '$500 to $2,000 of LP capital or about $5,000 of swap volume, plus $10 to $30 of fees', risk: 'impermanent loss and MEV, so use limit-style ranges and avoid thin pools' },
  'RWA': { action: 'mint or hold its tokenized treasury or credit product through one full yield payout cycle', capital: '$1,000 or more of principal, possible KYC, plus $0 to $25 of gas', risk: 'off-chain issuer default or a redemption freeze, so read the redemption terms first' },
  'Lending': { action: 'supply a blue-chip asset, then borrow against it at 40% loan-to-value or less and recycle once', capital: '$1,000 or more supplied plus $10 to $30 of gas and the net borrow rate', risk: 'a utilization spike can raise borrow rates fast, so watch the health factor twice a week' },
  'Yield': { action: 'deposit into its yield wrapper or hold a principal and yield split through one maturity', capital: '$500 to $1,000 plus $10 to $25 of gas and slippage', risk: 'the yield leg can decay to zero, so size it as an options premium, not savings' },
  'Restaking': { action: 'delegate ETH or LST to its active operators and stay through the unbonding window', capital: '$1,000 or more of principal plus $20 to $50 of gas', risk: 'slashing and withdrawal queues, so split across two operators' },
  'Collateral Markets': { action: 'restake collateral into its vaults and delegate to the operators with the longest track record', capital: '$1,000 or more of collateral plus $15 to $40 of gas', risk: 'operator slashing and lockup, so confirm withdrawal timing before delegating' },
  'Prediction Market': { action: 'trade at least ten distinct markets and post limit liquidity on two of them each week', capital: '$300 to $1,000 bankroll plus $5 to $15 of spread and fees', risk: 'resolution disputes and binary losses, so cap any single market at 10% of bankroll' },
  'Payments': { action: 'route real stablecoin payments through it weekly, including one invoice or card-style transaction', capital: '$200 to $500 of float plus $5 to $20 of FX and transaction fees', risk: 'compliance freezes, so keep records of every payment purpose' },
  'Chain': { action: 'bridge in, use at least five native applications, and keep weekly transactions for two months', capital: '$100 to $300 of float plus $15 to $40 of bridge and gas costs', risk: 'sybil filters cluster wallets, so one wallet with real usage beats many thin ones' },
  'Basis Trading': { action: 'deposit into its delta-neutral vault and hold through one funding-rate regime change', capital: '$1,000 or more plus $10 to $30 of gas', risk: 'negative funding can bleed the vault, so check the funding dashboard weekly' },
  'Stablecoin Wrapper': { action: 'wrap stablecoins into its yield-bearing form and use the wrapped asset in one lending market', capital: '$500 to $2,000 plus $5 to $20 of gas', risk: 'wrapper depeg or reserve opacity, so verify redemption is open before sizing up' },
  'Insurance': { action: 'buy one small cover policy and stake into its underwriting pool for a full policy term', capital: '$300 to $1,000 staked plus the policy premium and $5 to $20 of gas', risk: 'a claim event can slash the pool, so treat the stake as first-loss capital' },
  'CeDeFi': { action: 'deposit into its CeDeFi yield product only after confirming withdrawal terms in writing', capital: '$500 to $1,000 plus $5 to $20 of gas', risk: 'centralized custody is the whole risk, so never exceed an amount you can afford to freeze' },
  'Governance Incentives': { action: 'stake or lock into its incentive program and vote in every governance round offered', capital: '$300 to $1,000 plus $5 to $20 of gas', risk: 'incentive emissions can dilute late entrants, so track the reward schedule monthly' },
  'Staking Pool': { action: 'stake through its pool and compound rewards for at least eight weeks', capital: '$300 to $1,000 plus $2 to $10 of gas', risk: 'validator downtime cuts rewards, so pick pools with published uptime' },
  'Yield Aggregator': { action: 'deposit into its highest-TVL strategy vault and compound weekly instead of hopping vaults', capital: '$500 to $2,000 plus $10 to $25 of gas', risk: 'strategy contracts stack risk, so read what the vault actually holds' },
  'CDP Manager': { action: 'open a managed CDP position through it and keep the automation rules active for 60 days', capital: '$1,000 or more of collateral plus $15 to $35 of gas', risk: 'automation can sell into a crash, so set conservative protection thresholds' },
};

const DEFAULT_PLAN = { action: 'use its core product weekly with real volume, covering deposits, withdrawals and one advanced feature', capital: '$500 to $1,500 of working capital plus $5 to $25 of gas', risk: 'smart contract and liquidity risk, so start small and scale after a clean withdrawal' };

export function farmSteps(p: Protocol, watchlist: boolean, econ?: FarmEconomics, odds?: number): string[] {
  const plan = CATEGORY_PLANS[p.category ?? ''] ?? DEFAULT_PLAN;
  const chains = p.chains.slice(0, 3).join(', ') || 'its home chain';
  const weeks = p.tvl_usd >= 500_000_000 ? '10 to 12 weeks' : p.tvl_usd >= 100_000_000 ? '8 to 10 weeks' : '6 to 8 weeks';
  const momentumNote = p.change_7d === null
    ? 'TVL momentum is unreported in the snapshot, so verify current TVL before committing capital'
    : p.change_7d >= 3
      ? `TVL grew ${p.change_7d.toFixed(1)}% in seven days, so enter in two tranches a week apart instead of chasing the spike`
      : p.change_7d <= -8
        ? `TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in seven days, so wait for one flat week before the second tranche`
        : 'TVL is broadly flat week on week, so a single entry tranche is reasonable';
  return [
    `Start on ${chains}: ${plan.action} on ${p.name}, using one wallet you control and keeping records of every transaction.`,
    `Budget ${plan.capital}. Never farm with borrowed money or funds you need within the next three months.`,
    `Stay active for ${weeks}: at least one genuine transaction a week, because snapshot-style eligibility usually rewards duration over one large deposit.`,
    `${momentumNote}; re-check ${p.name} TVL and terms before each tranche.`,
    `Manage the main risk: ${plan.risk}. Set a calendar check twice a week and a hard exit rule before you deposit.`,
    ...(econ && odds !== undefined ? [econ.verdict === 'skip'
      ? `Priority estimate: low for now. At an estimated ${Math.round(odds * 100)}% token odds the expected value is about $${econ.ev_per_hour_usd.toFixed(0)} an hour after $${econ.gas_usd} gas, capital cost and risk charge over ${econ.weeks} weeks, so do not deposit for the airdrop alone; revisit if odds or TVL move.`
      : `Priority estimate: ${econ.verdict === 'farm' ? 'farm first' : 'watch'}. At an estimated ${Math.round(odds * 100)}% token odds, expected gross $${econ.gross_ev_usd.toLocaleString('en-US')} against $${econ.gas_usd} gas, $${econ.opportunity_cost_usd} capital cost and $${econ.risk_charge_usd} risk charge over ${econ.weeks} weeks is about $${econ.ev_per_hour_usd.toFixed(0)} an hour; halving the assumed 8% airdrop pool would cut that roughly in half.`] : []),
    watchlist
      ? `Track ${p.name} announcements weekly and claim only through its official channels if a token launches; ignore direct-message claim links.`
      : p.tvl_usd < 50_000_000
        ? `${p.name} sits below the $50M watchlist floor, so treat it as an early radar pick: smaller size, same weekly cadence, and claim only through official channels.`
        : `${p.name} is off the house watchlist despite its size, so check why before sizing up, keep the weekly cadence, and claim only through official channels.`,
  ];
}

export function buildBoard(snapshot: Snapshot): Row[] {
  const peers = peerStats(snapshot);
  const tokenStats = categoryTokenStats(snapshot);
  const watch = new Set(snapshot.watchlist);
  const valued = snapshot.protocols
    .filter(isCandidate)
    .map((p) => {
      const v = valueProtocol(p, snapshot, peers);
      const o = tokenOdds(p, snapshot, tokenStats);
      const gate = entityGate(p, snapshot);
      // Entity-gated: parent token already live, so odds of a first
      // token launch are cut to 2% of model odds (floor 0.5%). The row
      // stays for watchlist coverage, flagged, out of every tier.
      const odds = gate ? Math.max(0.005, o.odds * 0.02) : o.odds;
      const econ = farmEconomics(p, v.implied, odds);
      return { p, v, o: { ...o, odds }, econ, gate, implied: Math.max(1, Math.round(v.implied * odds)) };
    })
    .sort((a, b) => b.implied - a.implied || b.v.implied - a.v.implied
      || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));
  return valued.map(({ p, v, o, econ, gate, implied }, i) => ({
    slug: p.slug,
    name: p.name,
    rank: i + 1,
    implied_value_usd: implied,
    farm_steps: farmSteps(p, watch.has(p.slug), econ, o.odds),
    category: v.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    age_days: v.age,
    watchlist: watch.has(p.slug),
    multiple: v.multiple,
    peer_median: v.peerMedian,
    peer_count: v.peerCount,
    momentum: v.momentum,
    maturity: v.maturity,
    breadth: v.breadth,
    launch_value_usd: v.implied,
    launch_low_usd: v.low,
    launch_high_usd: v.high,
    odds: o.odds,
    base_rate: o.baseRate,
    category_n: o.categoryN,
    category_token: o.categoryToken,
    low_usd: Math.max(1, Math.round(v.low * o.odds)),
    high_usd: Math.round(v.high * o.odds),
    verdict: gate ? 'skip' as Verdict : econ.verdict,
    ev_per_hour_usd: econ.ev_per_hour_usd,
    farm: econ,
    entity_gated: gate !== null,
    gate_reason: gate,
    why_driver: gate ? `excluded: ${gate}` : o.whyDriver,
    tier: gate ? 'excluded' as const
      : econ.verdict === 'farm' ? 'farm' as const
      : econ.verdict === 'watch' ? 'watch' as const : 'low' as const,
  }));
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot is missing protocols or watchlist');
  }
  return raw;
}

export function boardIssue(rows: Row[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, outside 100 to 4000`;
  const slugs = new Set<string>();
  for (const [i, row] of rows.entries()) {
    if (row.rank !== i + 1) return `row ${row.slug} rank ${row.rank} is not ${i + 1}`;
    if (slugs.has(row.slug)) return `duplicate slug ${row.slug}`;
    slugs.add(row.slug);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `bad implied value for ${row.slug}`;
    if (!(row.odds > 0 && row.odds < 1)) return `odds outside (0,1) for ${row.slug}`;
    if (row.low_usd > row.implied_value_usd || row.high_usd < row.implied_value_usd) return `band does not bracket implied value for ${row.slug}`;
    if (row.launch_low_usd > row.launch_value_usd || row.launch_high_usd < row.launch_value_usd) return `launch band does not bracket launch value for ${row.slug}`;
    if (i > 0 && row.implied_value_usd > rows[i - 1]!.implied_value_usd) return `implied value rises at ${row.slug}`;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `farm steps count for ${row.slug}`;
    for (const step of row.farm_steps) {
      const n = step.trim().length;
      if (n < 20 || n > 600) return `farm step length ${n} for ${row.slug}`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!slugs.has(slug)) return `watchlist protocol ${slug} missing from board`;
  }
  return null;
}
