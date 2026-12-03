# tiny-token-radar-pika

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/pika991023/tiny-token-radar-pika/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/pika991023/tiny-token-radar-pika/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for the make.fun `token-radar-01` bounty: it reads the sealed DefiLlama snapshot (758 protocols, 2026-11-14), fits a comparables curve on the 128 protocols whose token already trades, estimates each pre-token protocol's chance of launching from its own age × category cohort, and ranks all 40 watchlist protocols — plus 138 early ones below the $50M floor — by implied launch value, with a concrete farm plan for every row.

## The model

- **Comparables curve** (`lib/model.ts`, `fitComps`): log10(market cap) = 3.0247 + 0.5223 × log10(TVL), with shrunk category offsets for the 7 categories with ≥ 8 traded protocols. R² 0.2264 on the 128 traded protocols.
- **Launch odds** (`launchOdds`): the launched share of the protocol's own age-bucket × category cohort (5 age buckets), shrunk with a prior weight of 20 toward the global 19% launched share, floored at 2% and capped at 60%. A protocol whose listing date is unknown belongs to no cohort and takes the global share.
- **Implied value** (`impliedValue`): fitted market cap × launch odds × a growth multiplier from the 7-day TVL change (clamped −60%…+120%, half weight).
- **Held-out check** (`validate`, 5-fold by slug hash): median |log10| error 0.5306 dex, against 0.6911 for the starter's 0.25 × TVL rule and 0.6735 for the median mcap/TVL ratio.
- **Farm plans** (`farmSteps`): 6 concrete steps per row, each with its cost and time, written from the protocol's own chains and category — never a hardcoded list of names.

Rank 1 is Steakhouse Financial at $9.4M implied; the board's implied values run $9.4M down to $172K, strictly decreasing, all distinct.

## Run it

```sh
# Node 22+ (TypeScript runs natively, standard library only, no network)
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
# out/board.json, out/data.js, out/dashboard/, out/screenshots/, out/dossier.json
```

Two runs are byte-identical. The dashboard (`dashboard/index.html` + `app.css` + `app.js`, 40,396 bytes total) is a static page with no network: it reads `data.js`, recomputes every row's implied value from the snapshot figures, and offers search, category / chain / scope / token-status filters, sorting, and a detail view per protocol with its model breakdown and farm plan.

## Layout

- `main.ts` — entrypoint: reads the snapshot, builds the board, copies the dashboard and screenshots, writes `dossier.json`.
- `lib/model.ts` — the model, the board, the farm plans, the validation, and the dashboard data.
- `dashboard/` — the static dashboard (index.html, app.css, app.js).
- `screenshots/` — the three hand-in screenshots: the board, a detail view, a filtered view (1440×900).
- `vendor/makefun-board.ts` — the kit's vendored dossier builder, unchanged.

---

Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards
