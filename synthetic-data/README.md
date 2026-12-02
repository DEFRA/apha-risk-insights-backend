# Synthetic data

Made-up data for local development, and later for the CDP `dev` and `test`
environments.
**None of it is real.** It is not APHA or WOAH data and must never be loaded
into production.

Only the generator is committed. `data/` and `manifest.json` are git ignored
and `synthetic:seed` generates them, the same records every time. The tests
build the data in memory. The small hand-written mocks in `test/mocks/` are
separate test data and stay committed.

The layout, commands and markers are the same in every APHA Risk Insights
service. See `adr/keep-synthetic-data-out-of-git.adr.md` for why.

## Datasets

Six months, 2026-05-08 to 2026-11-08. The generated `manifest.json` has the
exact counts.

| Dataset           | Collection        | Contents                                                                                                             |
| ----------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| `disease-risks`   | `disease_risks`   | One document per disease (FMD, ASF, HPAI, AHS, BTV), 93 assessments in all: one every 7 to 14 days for each disease. |
| `wahis-outbreaks` | `wahis_outbreaks` | 164 WAHIS outbreak records: the transformed synthetic records from `apha-insights-ingestion`, with an `_id` added.   |

The API does not create or read `wahis_outbreaks` yet (see
`adr/validate-wahis-outbreaks-on-load-by-schema-version.adr.md`). The
collection name is a placeholder that follows `disease_risks`.

## Commands

```bash
npm run synthetic:generate     # write data/ and manifest.json
npm run synthetic:seed         # generate, then load into MongoDB (localhost:27017 by default)
npm run synthetic:clear        # remove the synthetic documents, and nothing else
npm run synthetic:seed -- --only disease-risks
npm run synthetic:seed -- --wipe   # empty each collection first
```

`synthetic:seed` generates the data first, with node, or in the
`apha-risk-insights-backend-development` image if node is not installed.
`--no-generate` loads `data/` as it is.

Start the API before seeding: it applies the `disease_risks` validator, and the
loader refuses to load disease risks into a collection without one.
`synthetic-data/seed.sh --help` lists the options and environment variables.

Seeding leaves other documents alone. If `disease_risks` already holds a
document for a disease, there will be two, and the frontend expects one per
disease. Use `--wipe`, or clear the collection first.

`ingestion/scripts/seed-dev.sh` still loads the five small test mocks from
`test/mocks/disease-risks.json`. Use that for the fixed test data, and this for
six months of history.

## How records are marked

- `disease_risks`: every `_id` starts with `00000000-0000-4000-a000-`, and
  `risk.source` and every `risk_history[].source` start with `SYNTHETIC: `.
- `wahis_outbreaks`: `source.outbreakId`, `eventId` and `reportId` are
  `9000000` or above, `source.nationalReference` starts with `SYNTHETIC-`,
  `raw.description` starts with `SYNTHETIC DATA`, and every `_id` starts with
  16 zeros.
- Both data files have a top-level `_comment` notice.

## How the data is made up

- **Disease risks.** Each disease follows a made-up seasonal trend, such as
  HPAI rising from low in summer to high in autumn. Each assessment moves at
  most one level towards the trend, so the data has rises, falls and flat
  spells, and `previous_status` and `level_change` always follow from the
  assessment before.
- **WAHIS outbreaks.** Not generated here. `generate.js` copies them from the
  data generated in the sibling `apha-insights-ingestion/synthetic-data`
  folder (or `--wahis-from`), so generate there first; `npm run seed` in
  apha-incubator-core does them in that order. Without that data, this
  dataset is left out: seeding loads disease risks only and says so, and the
  test skips its WAHIS checks (as it does in the test container).
