# Token Radar

[![make.fun Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rangga-jakti/token-radar-rangga/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/rangga-jakti/token-radar-rangga/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the make.fun Token Radar bounty. It reads the
sealed DefiLlama snapshot, ranks every protocol that records no token and
is not a wrapped, staked, bridged or exchange product, and values each
one from the snapshot's own figures:

**Implied value = TVL x category multiple x momentum x maturity x chain breadth**

- Category multiple: median market-cap-to-TVL of token-bearing peers in
  the same category, shrunk toward the global peer median by peer count.
  Token-bearing protocols are the peer set only, never board rows.
- Momentum: the 7-day TVL change, dampened and clamped.
- Maturity: how long the protocol has been tracked with no token recorded.
- Breadth: a capped premium per extra chain.

The dashboard is static and offline: a sortable, filterable board, a
detail view per protocol with the full valuation breakdown, and a farm
plan with capital, cadence, cost and risk for every row. The watchlist
($50M TVL floor, no token recorded) is covered in full, and early
protocols below the floor are ranked beside it.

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
