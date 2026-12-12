# Token Radar v4: launch value x peer token odds, both held-out tested, 758 accounted, bootstrap rank ranges, net-per-hour farm verdicts

[![make.fun Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rangga-jakti/token-radar-rangga/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/rangga-jakti/token-radar-rangga/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the make.fun Token Radar bounty. It reads the
sealed DefiLlama snapshot and ranks every protocol that records no token
and is not a wrapped, staked, bridged or exchange product. Two stages,
shown separately on every row:

**Implied value = launch value x token odds**

- Launch value = TVL x category multiple x momentum x maturity x chain
  breadth. The category multiple is the median market-cap-to-TVL of
  token-bearing peers in the same category (positive market cap, TVL at
  least $20M), shrunk toward the global peer median by peer count.
  Momentum dampens the 7-day TVL change, maturity discounts young TVL,
  breadth adds a capped premium per extra chain. The uncertainty band
  is the peer ratios' interquartile range, shrunk the same way.
  Token-bearing protocols are the peer set only, never board rows.
- Token odds start from the category's token-bearing share in the
  snapshot itself, shrunk toward the snapshot-wide share, then adjust
  in log-odds for size, time tracked with no token recorded (mature
  pre-token protocols score highest; very old tokenless ones decay),
  chain breadth and 7-day momentum. Odds are clamped to 3% to 92%:
  eventual-launch odds, not a launch date.
- Farm verdicts are costed, not vibes: expected value per hour from an
  assumed 8% airdrop pool, eligible wallets scaling with the square
  root of TVL, a 2x activity boost, 1.5x sybil dilution, minus gas,
  capital opportunity cost at 5% a year and a 1.5% risk charge, over
  2 setup hours plus 45 minutes a week. Farm needs $25/hr and 40% odds;
  watch needs $6/hr; the rest are skip. On this snapshot that is 20
  farm, 40 watch and 137 skip of 197 rows.

## Held-out validation

Leave-one-out over the 74 token-bearing peers the multiples are built
from: each peer is removed, the peer stats rebuilt, and its market cap
predicted with the same launch-value estimator the board uses. The
interquartile band covered the real market cap for 33 of 74 peers
(45%, close to the 50% an IQR band should hold). Median absolute log
error is 1.25, a typical miss of 3.5x; 22 of 74 predictions land
within 2x; median actual over predicted is 1.03x, so the estimator is
centred but wide, and the band says so. Per-category slices are on the
dashboard and in `board.json`. A log-log size-curve alternative was
tested the same way and rejected: typical miss 3.69x to 3.78x against
3.49x for the category median, so the median stays.

Token odds are validated leave-one-out over all 758 snapshot
protocols: each protocol is removed from its category base rate, its
odds predicted with the board adjustments, and scored against whether
it records a token. Brier 0.221 against 0.248 for the base rate, AUC
0.681, with per-decile calibration in `board.json`. That validates
discrimination on recorded token status, not a future launch date.

Every protocol is accounted for: 758 = 197 ranked + 416 with a token
(the peer set) + 145 set aside by the candidate filter, with reasons
counted on the dashboard. Rank ranges are p10 to p90 over 200 seeded
bootstrap refits of the peer multiples, shown on every row.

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
