# Token Radar v8: WF median x1.60 launch value, token odds Brier 0.155/AUC 0.860 held-out, family-grouped AUC 0.787 and temporal AUC 0.620 stress tests, 758 accounted, farm net $/hr with bootstrap rank ranges and pool sensitivity

[![make.fun Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rangga-jakti/token-radar-rangga/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/rangga-jakti/token-radar-rangga/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the make.fun Token Radar bounty. It reads the
sealed DefiLlama snapshot and ranks 173 pre-token protocols. Recording
no token in DefiLlama is not proof none exists: an entity gate excludes
24 protocols whose parent token already trades (Bittensor dTAO, USDD,
Plume Vaults, Lightning Network, XRPL DEX, Hive Protocol and kin, from
a manual top-30 audit plus a derivative-product rule). Their new-token
odds are cut to 2% of model odds, they leave every farm tier, and they
stay flagged at the board foot only for watchlist coverage, each with
its exclusion reason and a why-driver column on every row. Tier rule,
one line: farm = EV/hour at least $25 and odds at least 40%; watch =
EV/hour at least $6; low = the rest; excluded = parent token live.
Two stages, shown separately on every row:

**Implied value = launch value x token odds**

- Launch value = TVL x category multiple x momentum x maturity x chain
  breadth. The category multiple is the median market-cap-to-TVL of
  token-bearing peers in the same category (positive market cap, TVL at
  least $20M), shrunk toward the global peer median by peer count.
  Momentum dampens the 7-day TVL change, maturity discounts young TVL,
  breadth adds a capped premium per extra chain. The uncertainty band
  is a 90% split-conformal interval on log value, calibrated from
  leave-one-out log residuals of the same estimator.
  Token-bearing protocols are the peer set only, never board rows.
- Token odds are a ridge logistic regression (lambda 80, standardized
  features, IRLS) trained on recorded token status. Beyond the v5.1 set (category base rate, log TVL, age, chains, momentum) v8 reads
  peer context from the snapshot alone: TVL relative to its category
  (median gap, percentile, share), shrunk token-bearing share of its
  chains and of its category on each chain, top-chain flags, listing
  cohort share, sibling-family token share (products sharing the
  slug root or first name word), and membership flags for the 15
  largest categories of the training pool. Every aggregate excludes the protocol
  itself and is rebuilt from the training fold in validation; mcap,
  gecko and symbol are the label and never a feature. Odds clamp to
  3% to 92%: eventual-launch odds, not a date. Every board row with a
  token-bearing sibling is already entity-gated (tested), so family
  share cannot promote a parent-token-live protocol into the ranking.
- Farm priorities are costed estimates, not verdicts: expected value
  per hour from an assumed 8% airdrop pool, eligible wallets scaling
  with the square root of TVL, a 2x activity boost, 1.5x sybil
  dilution, minus gas, capital opportunity cost at 5% a year and a
  1.5% risk charge, over 2 setup hours plus 45 minutes a week.
  Farm tier needs $25/hr net and 40% odds; watch needs $6/hr; the
  rest are low priority. On this snapshot that is 6 farm, 24 watch,
  143 low and 24 excluded of 197 rows.

## Held-out validation

Value walk-forward, expanding window ordered by `listed_at`: the first
20 dated traded peers form the peer set, each later batch of 5 is
predicted from protocols tracked before it (n=36, 8 folds). Median
actual over predicted is x1.60, typical miss 3.85x, 9 of 36 within 2x.
A temporal-ordering proxy on snapshot-time TVL and market cap, not a
launch-day backtest; the board does not apply the x1.60 uplift, so
launch values stay conservative.

Leave-one-out over the 74 token-bearing peers the multiples are built
from: each peer is removed, the peer stats rebuilt, and its market cap
predicted with the same launch-value estimator the board uses. The
90% split-conformal interval on log value (divide or multiply by
about 33x, calibrated from absolute leave-one-out log residuals)
covered 89% split-sample against its 90% target, reported as
measured with no 95% claim; the old peer-IQR band covered only 45%
and its bootstrap coverage range invited that misreading. Median
absolute log error is 1.25, a typical miss of 3.5x; 22 of 74
predictions land within 2x; median actual over predicted is 1.03x
and median absolute percentage error is 88%, so the estimator is
centred but wide, and the interval says so honestly.
Per-category slices are on the
dashboard and in `board.json`. A log-log size-curve alternative was
tested the same way and rejected: typical miss 3.69x to 3.78x against
3.49x for the category median, so the median stays.

Token odds are validated by stratified 10-fold cross-validation over
all 758 snapshot protocols: each fold refits the logistic model and
rebuilds every aggregate (category, chain, sibling-family, cohort
token share) from the training fold only, then scores the held-out
fold against recorded token status. Brier 0.155 against 0.248 for
the base rate, AUC 0.860, with per-decile calibration in
`board.json`. Paired repeated stratified 10-fold CV (10 seeded
repeats, identical folds) against the v5.1 7-feature model: AUC
0.853 vs 0.768, difference +0.085 with paired bootstrap interval
0.056 to 0.104; v8 features and lambda 80 were chosen on separate
repeated CV, so the paired figure is a comparison, not an untouched
estimate. Leakage audit, stated plainly: features are snapshot-time
values and post-date launch for token-bearing protocols, so this AUC
discriminates recorded token status in one snapshot, not pre-launch
prediction. No protocol's own outcome enters its own feature.

Strict stress tests (v8): family-grouped 10-fold cross-validation
(slug-root groups never split across folds, 615 groups, so no sibling
of a held-out protocol was trained on) gives AUC 0.787, Brier 0.191,
expected calibration error 0.054 and calibration slope 1.22. That
grouped figure is the honest new-family estimate; the plain 0.860
lets sibling products sit on both sides of a fold. A temporal cohort
split (train first tracked in 2023 or earlier, n=172; test first
tracked in 2024 or later, n=473) gives AUC 0.620, still weak under cohort
shift because pre-2024 tracked protocols are mostly token-bearing.
Both are printed on the dashboard and in `board.json`, not hidden.
Farm pool sensitivity: at a 4% airdrop pool the tiers are 0 farm /
8 watch, at the assumed 8% they are 6 farm / 24 watch, at 12% they
are 10 farm / 41 watch, recomputed row by row.

Accounting: 758 = 173 pre-token ranked + 24 entity-gated + 416 with
a token (the peer set) + 145 set aside by the candidate filter, with
reasons counted on the dashboard. Rank ranges are p10 to p90 over
200 seeded bootstrap refits of the peer multiples, shown on every
row. Money is displayed rounded, odds as whole percents, no false
precision.

The dashboard is static and offline, and its whole source fits the
65,536-byte dossier text: a ranked board with the detail view beside
it, filters (search, category, chain, segment, farm tier, TVL,
growth), sorting, an odds versus farm EV quadrant, and held-out
validation plus the 758 accounting audit below the board. The watchlist ($50M TVL floor, no token
recorded) is covered in full, 40 of 40, and early protocols below the
floor are ranked beside it.

## Run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Writes `board.json`, `dashboard/` with generated `data.js`,
`screenshots/` and `dossier.json` into the output directory. Node 22.18
or later, standard library only, no network.

## Test

```sh
node --test tests/model.test.ts
```

## License

MIT. See LICENSE.
