# Token Radar v5.1: 173 pre-token protocols ranked by calibrated token odds x launch value (CV AUC 0.76, Brier 0.197 vs 0.248 baseline, 90% conformal intervals, 24 parent-token-live excluded)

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
- Token odds are a ridge logistic regression (lambda 5, standardized
  features) trained on recorded token status. Features: logit of the
  leave-one-out category token-bearing share shrunk toward the
  snapshot-wide share, log TVL, time tracked with no token recorded,
  chain count and 7-day momentum, with missing-data flags. Odds are
  clamped to 3% to 92%: estimated eventual-launch odds, not a date.
- Farm priorities are costed estimates, not verdicts: expected value
  per hour from an assumed 8% airdrop pool, eligible wallets scaling
  with the square root of TVL, a 2x activity boost, 1.5x sybil
  dilution, minus gas, capital opportunity cost at 5% a year and a
  1.5% risk charge, over 2 setup hours plus 45 minutes a week.
  Farm tier needs $25/hr and 40% odds; watch needs $6/hr; the rest
  are low priority. On this snapshot that is 8 farm, 32 watch,
  133 low and 24 excluded of 197 rows.

## Held-out validation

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
rebuilds category base rates from the training fold only, then scores
the held-out fold against recorded token status. Brier 0.197 against
0.248 for the base rate, AUC 0.763, with per-decile calibration in
`board.json`. Paired repeated stratified 10-fold CV (10 repeats,
identical folds) against the v4 heuristic: AUC 0.763 vs 0.680,
difference +0.084 with paired bootstrap interval 0.052 to 0.117;
lambda 5 was fixed before any evaluation, not tuned on these folds.
Leakage audit, stated plainly: features are snapshot-time values,
and for token-bearing protocols TVL, momentum, chain count and
tracked age post-date their launch, so this AUC discriminates
recorded token status in one snapshot, not pre-launch prediction.
No protocol's own outcome enters its own feature: category base
rates are leave-one-out and rebuilt from training folds only.

Accounting: 758 = 173 pre-token ranked + 24 entity-gated + 416 with
a token (the peer set) + 145 set aside by the candidate filter, with
reasons counted on the dashboard. Rank ranges are p10 to p90 over
200 seeded bootstrap refits of the peer multiples, shown on every
row. Money is displayed rounded, odds as whole percents, no false
precision.

The dashboard is static and offline: a sortable, filterable board
(category, chain, segment, farm verdict, TVL, growth), a detail view
per protocol with the launch-value breakdown, odds arithmetic, farm
economics and sensitivity, and a farm plan with capital, cadence, cost
and risk for every row. The watchlist ($50M TVL floor, no token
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
