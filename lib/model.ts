// Token Radar model: every number below is derived from the sealed
// DefiLlama snapshot alone. No hardcoded protocol names, no network.
//
// Implied value = TVL x category multiple x momentum x maturity x breadth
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
  confidence: number;
  low_usd: number;
  high_usd: number;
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
  byCategory: Map<string, { median: number; count: number }>;
}

export function peerStats(snapshot: Snapshot): PeerStats {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd < 20_000_000) continue;
    const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.005, 3);
    if (p.tvl_usd >= 50_000_000) all.push(ratio);
    const key = p.category ?? 'Other';
    const list = ratios.get(key) ?? [];
    list.push(ratio);
    ratios.set(key, list);
  }
  const byCategory = new Map<string, { median: number; count: number }>();
  for (const [key, list] of ratios) byCategory.set(key, { median: median(list), count: list.length });
  return { globalMedian: median(all), globalPeers: all.length, byCategory };
}

export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const ms = Date.parse(asOf) - Date.parse(listedAt);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : null;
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
  const confidence = Math.round(clamp(
    18
    + 26 * Math.min(1, Math.log10(Math.max(p.tvl_usd, 1) / 5_000_000) / 2)
    + 20 * (age === null ? 0.35 : Math.min(age, 730) / 730)
    + 14 * Math.min(peerCount, 10) / 10
    + 10 * Math.min(p.chains.length, 5) / 5
    + (p.change_7d === null ? 0 : 12 * clamp(0.5 + p.change_7d / 40, 0, 1)),
    5, 97,
  ));
  return {
    category, peerMedian, peerCount, multiple, momentum, maturity, breadth,
    age, implied, confidence,
    low: Math.round(implied * 0.7),
    high: Math.round(implied * 1.45),
  };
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

export function farmSteps(p: Protocol, watchlist: boolean): string[] {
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
    watchlist
      ? `Track ${p.name} announcements weekly and claim only through its official channels if a token launches; ignore direct-message claim links.`
      : `${p.name} sits below the $50M watchlist floor, so treat it as an early radar pick: smaller size, same weekly cadence, and claim only through official channels.`,
  ];
}

export function buildBoard(snapshot: Snapshot): Row[] {
  const peers = peerStats(snapshot);
  const watch = new Set(snapshot.watchlist);
  const valued = snapshot.protocols
    .filter(isCandidate)
    .map((p) => ({ p, v: valueProtocol(p, snapshot, peers) }))
    .sort((a, b) => b.v.implied - a.v.implied || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));
  return valued.map(({ p, v }, i) => ({
    slug: p.slug,
    name: p.name,
    rank: i + 1,
    implied_value_usd: v.implied,
    farm_steps: farmSteps(p, watch.has(p.slug)),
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
    confidence: v.confidence,
    low_usd: v.low,
    high_usd: v.high,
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
