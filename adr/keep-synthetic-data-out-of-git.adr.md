# Keep synthetic data out of git and generate it on demand

## Status

Accepted

## Context

Local development, and later the CDP `dev` and `test` environments, need
realistic volumes of data: months of disease risk history and WAHIS outbreak
records. The small hand-written mocks in `test/mocks/` are enough for unit and
integration tests, but too few to exercise the frontend's trends and history.

Real APHA or WOAH data must not be used. Committing generated data instead
would add large JSON files that drift from the generator and the schemas, and
make it hard to tell made-up records from real ones once loaded into a shared
database.

Other APHA Risk Insights services (`apha-insights-ingestion`) already generate
their synthetic data with the same layout and commands. WAHIS outbreak records
here are copied from that repo's generated data, so the services need to
agree on the convention.

## Decision

We will commit only a deterministic generator in `synthetic-data/`, and
generate the data on demand:

- `npm run synthetic:generate` writes `synthetic-data/data/` and
  `synthetic-data/manifest.json`. Both are git ignored. The same options
  (anchor date, months, seed) always give the same files.
- `npm run synthetic:seed` generates the data, then loads it into MongoDB.
  `npm run synthetic:clear` removes it again.
- Every synthetic record carries a marker (an `_id` prefix, a `SYNTHETIC`
  source or reference, a reserved id range), and the manifest records a
  filter for each dataset. Seeding and clearing touch only documents that
  match that filter, unless `--wipe` is given.
- The seed script refuses to run with `ENVIRONMENT=prod`.
- The tests build the data in memory and check it against the collection
  validators, so the generator cannot drift from the schemas unnoticed.
- The layout, commands and markers stay the same in every APHA Risk Insights
  service that has a `synthetic-data/` folder. `synthetic-data/lib/output.js`
  is shared and changed in all of them together.

## Consequences

- The repo stays small, and nobody reviews or merges generated JSON.
- Synthetic records can be found and removed from any shared database without
  touching real data.
- Anyone seeding needs node or the development image, and mongosh or Docker.
  `seed.sh` falls back to Docker for both.
- The WAHIS outbreak dataset depends on `apha-insights-ingestion` being cloned
  as a sibling and its synthetic data generated first. Without it, that
  dataset is left out and its tests are skipped, as in the test container.
- Changes to the convention, or to the shared `output.js`, need coordinating
  across repos.
- The production guard relies on `ENVIRONMENT` being set. Loading into a CDP
  environment still needs its own route (see
  `bridge-local-ingestion-to-cdp-via-mongodump.adr.md`).
