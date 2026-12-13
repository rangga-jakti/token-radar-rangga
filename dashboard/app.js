'use strict';
// Token Radar dashboard. Data: window.RADAR (data.js, from main.ts).
// Tuple layout is documented in main.ts; decodeRow names every field.

const D = window.RADAR;
const $ = (id) => document.getElementById(id);

function decodeRow(t, i) {
  // Derived fields mirror lib/model.ts.
  const tvl = t[4] * 10000, launch = t[9] * 10000, odds = t[10];
  const chains = t[3] ? t[3].split(',').map((c) => D.chainNames[Number(c)]) : [];
  const cat = D.catStats[t[2]];
  const peerCount = cat[3], weight = peerCount / (peerCount + 8);
  const weeks = tvl >= 5e8 ? 11 : tvl >= 1e8 ? 9 : 7;
  const hours = 2 + 0.75 * weeks;
  const wallets = Math.round(Math.min(60000, Math.max(800, 1500 * Math.sqrt(tvl / 1e7))));
  const gross = Math.round((odds / 100) * launch * 0.08 / wallets * 2 / 1.5);
  const oppCost = Math.round(t[14] * 0.05 * weeks / 52);
  const riskCharge = Math.round(t[14] * 0.015);
  const verdict = ['skip', 'watch', 'farm'][t[12]];
  const gated = t[18] === 1;
  return {
    rank: i + 1, slug: t[0], name: t[1], category: D.categories[t[2]],
    chains, tvl, change: t[5], age: t[6], watch: t[7] === 1,
    implied: t[8] * 10000, launch, odds, base: t[11],
    catN: cat[0], catToken: cat[1], peerMedian: cat[2], peerCount,
    multiple: Math.min(0.5, Math.max(0.03,
      weight * cat[2] + (1 - weight) * D.globalMedian)),
    momentum: t[5] === null ? 0.97
      : Math.min(1.35, Math.max(0.72, 1 + 0.45 * t[5] / 100)),
    maturity: t[6] === null ? 0.82 : 0.68 + 0.32 * Math.min(t[6], 730) / 730,
    breadth: 1 + 0.035 * Math.min(Math.max(chains.length - 1, 0), 6),
    low: t[8] * 10000 * D.validation.conformalLow,
    high: t[8] * 10000 * D.validation.conformalHigh,
    verdict, evh: t[13], capital: t[14], gas: t[15],
    gross, oppCost, riskCharge, weeks, hours, wallets,
    net: gross - t[15] - oppCost - riskCharge,
    rankP10: t[16], rankP90: t[17], gated,
    tier: gated ? 'excluded' : verdict === 'farm' ? 'farm'
      : verdict === 'watch' ? 'watch' : 'low',
    why: gated ? 'excluded: parent token live'
      : D.drivers[Math.abs(t[19]) - 1] + (t[19] > 0 ? ' raises' : ' lowers') + ' odds most',
  };
}
const ROWS = D.rows.map(decodeRow);
let selected = ROWS[0];

const money = (x) => x >= 1e9 ? '$' + (x / 1e9).toFixed(2) + 'B'
  : x >= 1e6 ? '$' + (x / 1e6).toFixed(x >= 1e8 ? 0 : 1) + 'M'
  : '$' + Math.round(x / 1e3) + 'K';
const pct = (x) => x === null ? 'n/a' : (x > 0 ? '+' : '') + x.toFixed(1) + '%';
const ageText = (d) => d === null ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + ' yrs' : d + ' days';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Farm plan templates mirror lib/model.ts, expanded per protocol.
const PLANS = {
  'Risk Curators': ['deposit into its curated vaults, hold through a rebalance cycle', '$1,000 to $5,000 principal, $5 to $25 gas', 'curator mispricing can leave bad debt; inspect vault collateral first'],
  'Onchain Capital Allocator': ['fund one strategy vault, let the allocator rebalance', '$1,000 to $5,000 principal, $10 to $30 gas', 'strategy drift and admin key risk; review allocation monthly'],
  'CDP': ['mint its stablecoin at 220% collateral ratio or higher, then use it in a partner pool', '$1,500+ collateral, $15 to $40 gas', 'liquidation in a fast crash; keep a top-up buffer'],
  'Dexs': ['tight-range LP on its two busiest pairs, ten swaps a month', '$500 to $2,000 LP or $5,000 volume, $10 to $30 fees', 'impermanent loss and MEV; avoid thin pools'],
  'RWA': ['hold its tokenized treasury/credit product through a payout', '$1,000+ principal, possible KYC, $0 to $25 gas', 'issuer default or redemption freeze; read redemption terms'],
  'Lending': ['supply a blue-chip asset and borrow at 40% loan-to-value or less', '$1,000+ supplied, $10 to $30 gas plus net borrow rate', 'utilization spikes raise rates; watch health factor'],
  'Yield': ['deposit into its yield wrapper or hold a principal/yield split to maturity', '$500 to $1,000, $10 to $25 gas and slippage', 'the yield leg can decay to zero; size it like a premium'],
  'Restaking': ['delegate ETH or LST to active operators through the unbonding window', '$1,000+ principal, $20 to $50 gas', 'slashing and withdrawal queues; split operators'],
  'Collateral Markets': ['restake collateral and delegate to operators with the longest record', '$1,000+ collateral, $15 to $40 gas', 'operator slashing and lockup; confirm withdrawal timing'],
  'Prediction Market': ['trade ten distinct markets and post limit liquidity weekly', '$300 to $1,000 bankroll, $5 to $15 spread and fees', 'resolution disputes; cap one market at 10% of bankroll'],
  'Payments': ['route real stablecoin payments weekly, including one invoice-style transfer', '$200 to $500 float, $5 to $20 fees', 'compliance freezes; keep payment records'],
  'Chain': ['bridge in and use five native applications with weekly transactions', '$100 to $300 float, $15 to $40 bridge and gas', 'sybil filters; one real wallet beats many thin ones'],
  'Basis Trading': ['deposit into its delta-neutral vault through a funding regime change', '$1,000+, $10 to $30 gas', 'negative funding bleed; check funding weekly'],
};
const DEFAULT_PLAN = ['use its core product weekly: deposit, withdraw, advanced feature', '$500 to $1,500 working capital, $5 to $25 gas', 'contract and liquidity risk; scale after a clean withdrawal'];

function farmSteps(r) {
  const plan = PLANS[r.category] || DEFAULT_PLAN;
  const chains = r.chains.slice(0, 3).join(', ') || 'its home chain';
  const weeks = r.tvl >= 5e8 ? '10 to 12 weeks' : r.tvl >= 1e8 ? '8 to 10 weeks' : '6 to 8 weeks';
  const momentum = r.change === null
    ? 'TVL momentum is unreported, so verify current TVL before committing capital'
    : r.change >= 3 ? 'TVL grew ' + r.change.toFixed(1) + '% in seven days, so enter in two tranches a week apart'
    : r.change <= -8 ? 'TVL fell ' + Math.abs(r.change).toFixed(1) + '% in seven days, so wait for one flat week before tranche two'
    : 'TVL is broadly flat, so a single entry tranche is reasonable';
  return [
    'Start on ' + chains + ': ' + plan[0] + ' on ' + r.name + ', one wallet you control, records kept.',
    'Budget ' + plan[1] + '. Never farm with borrowed money or funds needed within three months.',
    'Stay active ' + weeks + ' with at least one genuine transaction a week; duration usually beats one large deposit.',
    momentum + '; re-check TVL and terms before each tranche.',
    'Main risk: ' + plan[2] + '. Set a twice-weekly check and a hard exit rule before depositing.',
    r.verdict === 'skip'
      ? 'Priority estimate: low for now. At an estimated ' + r.odds + '% token odds the expected value is about $' + Math.round(r.evh) + ' an hour after gas, capital cost and risk charge over ' + r.weeks + ' weeks, so do not deposit for the airdrop alone; revisit if odds or TVL move.'
      : 'Priority estimate: ' + (r.verdict === 'farm' ? 'farm first' : 'watch') + '. At an estimated ' + r.odds + '% token odds, expected gross $' + r.gross.toLocaleString('en-US') + ' against $' + r.gas + ' gas, $' + r.oppCost + ' capital cost and $' + r.riskCharge + ' risk charge over ' + r.weeks + ' weeks is about $' + Math.round(r.evh) + ' an hour; halving the assumed 8% airdrop pool would cut that roughly in half.',
    r.watch
      ? 'Track official announcements weekly; if a token launches, claim only through official channels, never direct-message links.'
      : r.tvl < 50000000
        ? 'Below the $50M floor this is an early radar pick: smaller size, same cadence, official claim channels only.'
        : 'Off the house watchlist despite its size: check why before sizing up, same cadence, official claim channels only.',
  ];
}

function fillSelect(id, values) {
  const el = $(id);
  for (const v of values) {
    const o = document.createElement('option');
    o.value = v; o.textContent = v;
    el.appendChild(o);
  }
}
fillSelect('category', [...new Set(ROWS.map((r) => r.category))].sort());
fillSelect('chain', [...new Set(ROWS.flatMap((r) => r.chains))].sort());

const totalTvl = ROWS.reduce((a, r) => a + r.tvl, 0);
const watchCount = ROWS.filter((r) => r.watch).length;
const farmCount = ROWS.filter((r) => r.verdict === 'farm').length;
const V = D.validation;
const A = D.accounting;
const OV = D.oddsValidation;
$('headstats').innerHTML = [
  [A.total + ' accounted', A.preToken + ' ranked + ' + A.gated + ' gated + '
    + A.withToken + ' token + ' + A.setAside + ' set aside'],
  ['WF median x' + V.wfMedian.toFixed(2), 'walk-forward value, n=' + V.wfN
    + ', typical miss ' + V.wfTypical.toFixed(1) + 'x'],
  ['Brier ' + OV.brier.toFixed(3) + ' · AUC ' + OV.auc.toFixed(3),
    'odds held-out, n=' + OV.n + ', base Brier ' + OV.baseBrier.toFixed(3)],
  [watchCount + ' / ' + D.watchlist, 'watchlist covered'],
  [farmCount + ' farm tier', ROWS.filter((r) => r.tier === 'watch').length + ' watch, '
    + ROWS.filter((r) => r.tier === 'low').length + ' low, ' + A.gated + ' excluded'],
  [Math.round(V.conformalSplit * 100) + '% conformal', '90% target, split-sample, n=' + V.n],
].map(([v, k]) => '<div class="stat"><b>' + esc(v) + '</b><span>' + esc(k) + '</span></div>').join('');

$('validation').innerHTML =
  '<strong>Held-out validation.</strong> '
  + '<b>Value walk-forward (expanding window by listed_at, n=' + V.wfN + '):</b> peer multiples from '
  + 'earlier-tracked protocols price later-tracked ones at median actual/predicted <b>x'
  + V.wfMedian.toFixed(2) + '</b>, typical miss ' + V.wfTypical.toFixed(1) + 'x, ' + V.wfWithin2x
  + ' of ' + V.wfN + ' within 2x (temporal proxy, not a launch-day backtest). '
  + 'No x' + V.wfMedian.toFixed(2) + ' uplift is applied, so launch values stay conservative. '
  + '<b>Value leave-one-out (n=' + V.n + ' traded peers):</b> 90% split-conformal band (divide or multiply by about '
  + V.conformalHigh.toFixed(0) + 'x) covered <b>' + Math.round(V.conformalSplit * 100)
  + '% split-sample</b> vs its 90% target, median log error ' + V.medianAbsLogError.toFixed(2)
  + ' (typical miss ' + V.typicalFactor.toFixed(1) + 'x), ' + V.within2x + ' of ' + V.n
  + ' within 2x, median actual/predicted ' + V.medianRatio.toFixed(2) + 'x, median APE '
  + Math.round(V.medianApe * 100) + '%. By category (n, covered, median log error): '
  + V.byCategory.map((x) => esc(x[0]) + ' (' + x[1] + ', ' + x[2] + ', ' + x[3].toFixed(2) + ')').join(' · ')
  + '. <b>Odds held-out (stratified 10-fold, n=' + OV.n + '):</b> ridge logistic refit per fold, every '
  + 'aggregate (category, chain, sibling-family token share) rebuilt from the training fold only, '
  + 'Platt-calibrated on inner grouped out-of-fold predictions inside each training fold: Brier <b>'
  + OV.brier.toFixed(3) + '</b> vs ' + OV.baseBrier.toFixed(3) + ' base rate, AUC <b>' + OV.auc.toFixed(3)
  + '</b>. Paired repeated CV (10 seeded repeats, identical folds) vs the v5.1 7-feature model: AUC '
  + D.comparison.auc6.toFixed(3) + ' vs ' + D.comparison.auc51.toFixed(3) + ', difference +'
  + D.comparison.diff.toFixed(3) + ' (paired bootstrap interval ' + D.comparison.diffLo.toFixed(3)
  + ' to ' + D.comparison.diffHi.toFixed(3) + '); v9 drops the cohort-era and name-noise features v8 carried, '
  + 'adds age-window flags, and was checked on repeated grouped folds. '
  + 'Leakage audit: mcap/gecko/symbol are the label, never a feature; snapshot-time features post-date launch '
  + 'for token-bearing protocols, so AUC discriminates recorded status, not a launch date. Rows with a '
  + 'token-bearing sibling are entity-gated, so family share cannot promote a parent-token-live protocol. '
  + '<b>Strict stress tests (v9):</b> family-grouped 10-fold (slug-root groups never split, '
  + 'no sibling trained on) AUC <b>' + D.strict.groupedAuc.toFixed(3) + '</b>, Brier '
  + D.strict.groupedBrier.toFixed(3) + ', ECE ' + D.strict.ece.toFixed(3)
  + ', calibration slope ' + D.strict.slope.toFixed(2)
  + '; temporal cohort split (train tracked to 2023, test from 2024, n=' + D.strict.temporalTestN
  + ') AUC ' + D.strict.temporalAuc.toFixed(3)
  + ', weak under cohort shift and stated as such. Grouped AUC is the honest new-family estimate. '
  + '<b>Farm pool sensitivity:</b> '
  + D.sensitivity.map((x) => Math.round(x[0] * 100) + '% pool = ' + x[1] + ' farm / ' + x[2] + ' watch').join(', ')
  + '. '
  + '<b>Tier rule:</b> farm = net EV/hour at least $25 and odds at least 40%; watch = at least $6; low = the rest; '
  + 'excluded = parent token live (' + A.gated + ' rows, odds cut to 2% of model odds, flagged at the board foot). '
  + 'Rank ranges are p10 to p90 over 200 seeded bootstrap refits of the peer multiples.';

// Data audit strip: counts checked in the browser.
(function audit() {
  const bad = ROWS.filter((r) => !r.name || !r.category
    || ![r.tvl, r.implied, r.launch, r.odds, r.evh].every(Number.isFinite)
    || r.implied <= 0 || r.odds < 0 || r.odds > 92).length;
  const dupes = ROWS.length - new Set(ROWS.map((r) => r.slug)).size;
  $('audit').innerHTML = '<strong>Integrity:</strong> ' + A.total + ' protocols accounted = '
    + A.ranked + ' ranked + ' + A.withToken + ' with a token + ' + A.setAside + ' set aside ('
    + Object.entries(A.reasons).map(([k, v]) => esc(k) + ' ' + v).join(', ') + '). '
    + ROWS.length + ' rows, '
    + bad + ' invalid values, ' + dupes + ' duplicate slugs, '
    + watchCount + ' of ' + D.watchlist + ' watchlist covered, '
    + farmCount + ' farm / ' + ROWS.filter((r) => r.verdict === 'watch').length
    + ' watch / ' + ROWS.filter((r) => r.verdict === 'skip').length + ' skip. '
    + 'All figures computed locally from the sealed snapshot, no network.';
})();

// Quadrant chart: odds vs farm EV/hour (log scale, outliers clamped).
function renderChart() {
  const W = 1180, H = 230, padL = 64, padR = 18, padT = 16, padB = 38;
  const evs = ROWS.map((r) => Math.max(r.evh, 0.1)).sort((a, b) => a - b);
  const yMax = Math.log10(Math.max(100, evs[Math.floor(evs.length * 0.98)]));
  const yMin = -1;
  const x = (odds) => padL + (odds / 100) * (W - padL - padR);
  const y = (evh) => padT + (1 - (Math.log10(Math.max(evh, 0.1)) - yMin) / (yMax - yMin)) * (H - padT - padB);
  const color = { farm: '#4ade80', watch: '#ffb454', skip: '#5b718f' };
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Quadrant chart">';
  s += '<rect x="' + x(40) + '" y="' + padT + '" width="' + (x(100) - x(40))
    + '" height="' + (y(25) - padT) + '" fill="rgba(74,222,128,.08)"/>';
  for (const gx of [0, 20, 40, 60, 80, 100]) {
    s += '<line x1="' + x(gx) + '" y1="' + padT + '" x2="' + x(gx) + '" y2="' + (H - padB)
      + '" stroke="#223350"/><text x="' + x(gx) + '" y="' + (H - padB + 18)
      + '" fill="#93a5bd" font-size="11" text-anchor="middle">' + gx + '%</text>';
  }
  for (const gy of [0.1, 1, 6, 25, 100]) {
    if (Math.log10(gy) > yMax) continue;
    s += '<line x1="' + padL + '" y1="' + y(gy) + '" x2="' + (W - padR) + '" y2="' + y(gy)
      + '" stroke="' + (gy === 25 ? '#4ade80' : '#223350') + '" stroke-dasharray="'
      + (gy === 25 ? '5 4' : '2 5') + '"/><text x="' + (padL - 8) + '" y="' + (y(gy) + 4)
      + '" fill="#93a5bd" font-size="11" text-anchor="end">$' + gy + '/hr</text>';
  }
  s += '<text x="' + (x(40) + 8) + '" y="' + (padT + 16)
    + '" fill="#4ade80" font-size="12" font-weight="700">FARM ZONE: odds 40%+, EV $25/hr+</text>';
  for (const r of ROWS) {
    const sel = selected && r.slug === selected.slug;
    s += '<circle data-slug="' + esc(r.slug) + '" cx="' + x(r.odds).toFixed(1)
      + '" cy="' + y(r.evh).toFixed(1) + '" r="' + (sel ? 7 : r.verdict === 'farm' ? 5 : 3.5)
      + '" fill="' + color[r.verdict] + '" fill-opacity="' + (r.verdict === 'skip' ? 0.55 : 0.95)
      + '" stroke="' + (sel ? '#ffffff' : 'none') + '" stroke-width="2"><title>'
      + esc(r.name) + ': ' + r.odds + '% odds, $' + Math.round(r.evh) + '/hr, '
      + r.verdict + '</title></circle>';
  }
  s += '</svg>';
  $('chart').innerHTML = s;
  for (const c of document.querySelectorAll('#chart circle[data-slug]')) {
    c.addEventListener('click', () => {
      selected = ROWS.find((r) => r.slug === c.dataset.slug);
      renderBoard(); renderDetail(); renderChart();
    });
  }
}

function currentRows() {
  const q = $('q').value.trim().toLowerCase();
  const cat = $('category').value;
  const chain = $('chain').value;
  const seg = $('segment').value;
  const verdict = $('verdict').value;
  const minTvl = Number($('mintvl').value);
  const growing = $('growing').checked;
  let rows = ROWS.filter((r) =>
    (!q || (r.name + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().includes(q))
    && (!cat || r.category === cat)
    && (!chain || r.chains.includes(chain))
    && (!seg || (seg === 'watch') === r.watch)
    && (!verdict || r.verdict === verdict)
    && r.tvl >= minTvl
    && (!growing || (r.change !== null && r.change > 0)));
  const sort = $('sort').value;
  const by = {
    rank: (a, b) => a.rank - b.rank,
    tvl: (a, b) => b.tvl - a.tvl,
    growth: (a, b) => (b.change ?? -999) - (a.change ?? -999),
    age: (a, b) => (b.age ?? -1) - (a.age ?? -1),
    launch: (a, b) => b.launch - a.launch,
    odds: (a, b) => b.odds - a.odds,
    evh: (a, b) => b.evh - a.evh,
    multiple: (a, b) => b.multiple - a.multiple,
  }[sort];
  return rows.sort(by);
}

function renderBoard() {
  const rows = currentRows();
  $('boardtitle').textContent = $('verdict').value === 'farm' && !$('q').value
    ? 'Top farm picks: ' + rows.length + ' clear both gates'
    : 'Ranked board: ' + rows.length + ' protocols';
  $('boardmeta').textContent = rows.length + ' of ' + ROWS.length + ' protocols shown, '
    + rows.filter((r) => r.watch).length + ' watchlist, '
    + rows.filter((r) => r.verdict === 'farm').length + ' farm-worthy, '
    + money(rows.reduce((a, r) => a + r.implied, 0)) + ' combined implied value';
  $('rows').innerHTML = rows.length ? rows.map((r) => {
    const cls = r.change === null ? 'flat' : r.change > 0 ? 'up' : r.change < 0 ? 'down' : 'flat';
    return '<tr data-slug="' + esc(r.slug) + '"' + (selected && r.slug === selected.slug ? ' class="selected"' : '') + '>'
      + '<td class="rank">' + r.rank + '<small>p10-p90 ' + r.rankP10 + '-' + r.rankP90 + '</small></td>'
      + '<td class="pname">' + esc(r.name) + '<small>' + esc(r.slug) + ' · ' + esc(r.category)
      + ' · ' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '')
      + '</small></td>'
      + '<td class="num">' + money(r.tvl) + '<small class="' + cls + '">' + pct(r.change) + ' 7d</small></td>'
      + '<td class="num">' + ageText(r.age) + '</td>'
      + '<td class="num odds"><b>' + r.odds + '%</b><div class="bar"><i style="width:' + r.odds + '%"></i></div>'
      + '<small>base ' + r.base + '%</small></td>'
      + '<td class="num">' + money(r.launch) + '</td>'
      + '<td class="num value">' + money(r.implied) + '<small>' + money(r.low) + ' to ' + money(r.high) + '</small></td>'
      + '<td><span class="verdict ' + r.verdict + '">' + r.tier + '</span>'
      + '<small class="evh">$' + Math.round(r.evh) + '/hr EV · ' + esc(r.why) + '</small> '
      + (r.watch ? '<span class="tag watch">watchlist</span>' : '<span class="tag early">off-watchlist</span>')
      + '</td></tr>';
  }).join('') : '<tr><td colspan="8" class="empty">No protocol matches these filters. Reset to see the full board.</td></tr>';
  for (const tr of document.querySelectorAll('#rows tr[data-slug]')) {
    tr.addEventListener('click', () => {
      selected = ROWS.find((r) => r.slug === tr.dataset.slug);
      renderBoard();
      renderDetail();
      renderChart();
    });
  }
}

function oddsParts(r) {
  return [
    ['Category base rate (' + r.catToken + ' of ' + r.catN + ' record a token, leave-one-out shrunk)', r.base + '%'],
    ['Logistic features', 'category/chain/family share, relative TVL, age-window, momentum'],
    ['Model', 'ridge logistic lambda 50, Platt-calibrated, held-out AUC ' + D.oddsValidation.auc.toFixed(3) + ', Brier ' + D.oddsValidation.brier.toFixed(3)],
    ['Estimated token odds (eventual launch, clamped 3% to 92%)', r.odds + '%'],
  ];
}

function renderDetail() {
  const r = selected;
  if (!r) return;
  const peerNote = r.peerCount
    ? r.peerCount + ' traded peers in ' + r.category + ', median ' + r.peerMedian.toFixed(2) + 'x TVL'
    : 'no traded peer in ' + r.category + '; global median ' + D.globalMedian.toFixed(2) + 'x from ' + D.globalPeers + ' peers';
  const catVal = V.byCategory.find((s) => s[0] === r.category);
  const valNote = catVal
    ? 'Held out in ' + r.category + ': band covered ' + catVal[2] + ' of ' + catVal[1]
      + ' traded peers, median log error ' + catVal[3].toFixed(2) + '.'
    : 'Too few traded peers in ' + r.category + ' for a category validation slice; overall band coverage was '
      + V.covered + ' of ' + V.n + '.';
  const pool = Math.round(r.launch * 0.08);
  const halfNet = Math.round(r.gross / 2 - r.gas - r.oppCost - r.riskCharge);
  $('detail').innerHTML =
    '<div class="kicker">Rank #' + r.rank + ' (bootstrap p10-p90 ' + r.rankP10 + '-' + r.rankP90 + ') · ' + (r.watch ? 'watchlist, $50M+ floor' : r.tvl < 50000000 ? 'early radar, below floor' : 'off-watchlist')
    + ' · <span class="verdict ' + r.verdict + '">' + r.tier + '</span></div>'
    + '<h2>' + esc(r.name) + '</h2>'
    + '<p class="sub">' + esc(r.category) + ' · records no token in the snapshot · ' + esc(r.slug) + '</p>'
    + '<div class="bigvalue"><span>Implied value = launch value x token odds</span><b>' + money(r.implied) + '</b>'
    + '<span>' + money(r.launch) + ' launch x ' + r.odds + '% odds · band ' + money(r.low)
    + ' to ' + money(r.high) + ' (90% conformal x odds)</span></div>'
    + '<dl class="kv">'
    + '<dt>TVL</dt><dd>' + money(r.tvl) + '</dd>'
    + '<dt>7-day TVL change</dt><dd>' + pct(r.change) + '</dd>'
    + '<dt>Tracked with no token</dt><dd>' + ageText(r.age) + '</dd>'
    + '<dt>Chains</dt><dd>' + r.chains.length + '</dd>'
    + '<dt>Launch value / TVL</dt><dd>' + (r.launch / r.tvl).toFixed(3) + 'x</dd>'
    + '</dl>'
    + '<h3>Launch value breakdown</h3><ul class="factors">'
    + '<li><span>Category multiple</span><b>' + r.multiple.toFixed(3) + 'x</b></li>'
    + '<li><span>Peer basis</span><b>' + esc(peerNote) + '</b></li>'
    + '<li><span>Momentum factor</span><b>' + r.momentum.toFixed(2) + 'x</b></li>'
    + '<li><span>Maturity factor</span><b>' + r.maturity.toFixed(2) + 'x</b></li>'
    + '<li><span>Chain breadth factor</span><b>' + r.breadth.toFixed(2) + 'x</b></li>'
    + '<li><span>Validation</span><b>' + esc(valNote) + '</b></li>'
    + '</ul>'
    + '<h3>Token odds</h3><ul class="factors">'
    + oddsParts(r).map(([k, v]) => '<li><span>' + esc(k) + '</span><b>' + esc(v) + '</b></li>').join('')
    + '</ul>'
    + '<h3>Farm economics: ' + r.verdict + ' at $' + Math.round(r.evh) + '/hr</h3><ul class="factors">'
    + '<li><span>Airdrop pool if it launches (8% of launch value)</span><b>' + money(pool) + '</b></li>'
    + '<li><span>Eligible wallets (1500 x sqrt(TVL/$10M), clamped)</span><b>' + r.wallets.toLocaleString('en-US') + '</b></li>'
    + '<li><span>Gross EV = ' + r.odds + '% odds x pool / wallets x 2 activity / 1.5 dilution</span><b>$'
    + r.gross.toLocaleString('en-US') + '</b></li>'
    + '<li><span>Costs: $' + r.gas + ' gas + $' + r.oppCost + ' capital at 5%/yr + $' + r.riskCharge
    + ' risk charge, on $' + r.capital.toLocaleString('en-US') + ' for ' + r.weeks + ' weeks</span><b>$'
    + (r.gas + r.oppCost + r.riskCharge) + '</b></li>'
    + '<li><span>Net EV over ' + r.hours + ' hours (2 setup + 45 min/week)</span><b>$'
    + r.net.toLocaleString('en-US') + ' = $' + Math.round(r.evh) + '/hr</b></li>'
    + '<li><span>If the pool were 4% not 8%</span><b>net $' + halfNet.toLocaleString('en-US')
    + ', $' + Math.round(halfNet / r.hours) + '/hr</b></li>'
    + '<li><span>Priority rule</span><b>farm first: $25/hr+ and odds 40%+ · watch: $6/hr+ · else low priority</b></li>'
    + '</ul>'
    + '<h3>Chains</h3><div class="chains">'
    + r.chains.map((c) => '<span class="tag">' + esc(c) + '</span>').join('')
    + '</div>'
    + '<h3>Farm plan</h3><ol class="steps">'
    + farmSteps(r).map((s) => '<li>' + esc(s) + '</li>').join('')
    + '</ol>'
    + '<p class="warn">No token recorded is not proof none exists. Launch value assumes the record '
    + 'stays as it is, odds are a peer model not a promise, and farming can lose principal. '
    + 'Verify current terms before depositing.</p>';
}

for (const id of ['q', 'category', 'chain', 'segment', 'verdict', 'mintvl', 'sort', 'growing']) {
  $(id).addEventListener('input', renderBoard);
  $(id).addEventListener('change', renderBoard);
}
function clearFilters() {
  $('q').value = ''; $('category').value = ''; $('chain').value = '';
  $('segment').value = ''; $('verdict').value = ''; $('mintvl').value = '0'; $('sort').value = 'rank';
  $('growing').checked = false;
}
$('reset').addEventListener('click', () => { clearFilters(); renderBoard(); });
// Default view is the full ranked board; Top farm picks filters to the
// rows clearing both farm gates, sorted by net EV per hour.
$('topfarm').addEventListener('click', () => {
  clearFilters(); $('verdict').value = 'farm'; $('sort').value = 'evh'; renderBoard();
});
$('fullboard').addEventListener('click', () => { clearFilters(); renderBoard(); });

// Screenshot deep links: #detail=<slug>, #filter=<category>, #verdict=farm.
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('detail')) {
  selected = ROWS.find((r) => r.slug === hash.get('detail')) || selected;
  document.body.classList.add('compact');
}
if (hash.get('filter')) {
  document.body.classList.add('compact');
  $('category').value = hash.get('filter');
  selected = ROWS.find((r) => r.category === hash.get('filter') && r.watch) || selected;
}
if (hash.get('segment')) $('segment').value = hash.get('segment');
if (hash.get('verdict')) $('verdict').value = hash.get('verdict');
if (hash.get('sort')) $('sort').value = hash.get('sort');


renderBoard();
renderDetail();
renderChart();
