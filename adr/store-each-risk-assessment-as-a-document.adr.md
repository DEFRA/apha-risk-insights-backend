# Store each risk assessment as its own document

## Status

Accepted

## Context

`disease_risks` holds one document per disease and strain. The current assessment is in `risk`, and every past one is nested in a `risk_history` array. `upsertDiseaseRisk` in `src/data/collections.js` reads the document and rewrites all of it on every change.

History entries are array items, so they have no id and no reason. We cannot record why a level changed, or address one entry.

`upsertDiseaseRisk` also has three bugs:

- Whatever is written last becomes current, whatever its `date_reported`.
- Two writes at once lose one of them, because it reads and then calls `replaceOne`.
- No unique index covers disease and strain, so a risk can be stored twice.

Risk levels will change only by POST from `apha-insights-backoffice` (see `remove-ingestion-from-backend.adr.md`). Users need to see the last six months of a risk, get every record related to it, and record a new assessment with a reason, whether the level changed or not.

Document size was never a problem and is not a reason for this change.

## Decision

We store one document per assessment in a single `risk_assessments` collection. A risk is not stored on its own: it is every assessment for one disease and strain, and its current level is the newest one. A risk cannot exist without an assessment, so there is no parent collection, no foreign key and no copied "current" value.

- **`risk_id`** is a UUID version 5 derived from `<disease code>|<strain or empty>` in a fixed namespace, by `toRiskId` in `src/data/risk-id.js`. Disease and strain therefore never change within a risk, and a risk's id is known before it is stored.
- **`sequence`** numbers a risk's assessments from 1. A unique `{ risk_id: 1, sequence: -1 }` index orders the history and stops two writers recording the same `sequence`. Each write is a single `insertOne`, so we use no transactions and need no replica set.
- **`expectedSequence`** is the precondition on updating a risk. The caller sends the `sequence` of the assessment it showed the user. A mismatch, or a duplicate key from a concurrent write, is a 409 and is never retried. This also stops a resubmitted form recording the same change twice.
- **`previous_status` and `level_change`** are computed by the service from the assessment before. Callers cannot set them.
- **Back-dated and future entries** are rejected: a `date_reported` before the latest one is a 409, and one after today (UTC) is a 400. So `sequence` order and `date_reported` order always agree.

We rejected:

- keeping history embedded in an array, because it loses one document per assessment
- a `disease_risks` record plus an assessments log, because the record would hold nothing the assessments don't, and would add a foreign key Mongo cannot enforce and a transaction on every write
- copying the newest assessment into a "current" field, an unnecessary second source of truth at this scale
- a submission key or batch endpoint for multi-risk form submissions, because `expectedSequence` already stops duplicates

## Consequences

- `GET /risks` becomes an aggregation that groups assessments by `risk_id`. Filters on the level (`status`, `levelChange`, `source`) must run after the grouping step, or they match a risk on any past assessment.
- `disease` and `strain` are repeated on every assessment.
- Changing the namespace or the name format in `toRiskId` changes every risk's id.
- If a risk ever needs data of its own, that means a new collection.
- Callers must send the `sequence` they reviewed when updating a risk.
- The API creates indexes on start up, so the unique index exists before the first write.
