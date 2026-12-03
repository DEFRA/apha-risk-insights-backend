# Remove ingestion from the backend

## Status

Accepted

Supersedes `python-ingestion-kept-separate.adr.md`,
`bridge-local-ingestion-to-cdp-via-mongodump.adr.md` and
`bedrock-bearer-token-auth.adr.md`.

## Context

This service started with two ingestion paths. A top-level `ingestion/` folder
was reserved for a Python workload, but it only ever held a README and dev seed
scripts. A Node risk-PDF pipeline (`npm run ingest:risk-pdf`) read a PDF from
S3, extracted its text, sent it to Bedrock with a bearer token, and wrote the
result to `disease_risks` and `ingestion-logs`. That pipeline could not run
from CDP Terminal, so data reached CDP by `mongodump` from a laptop.

Ingestion now has owners outside this repo:

- Risk data is entered in `apha-insights-backoffice`, which sends it to this
  service by POST request.
- WAHIS and other external sources are fetched and transformed by
  `apha-insights-ingestion`, which publishes them to a shared S3 bucket.
- Extracting risk data from PDFs is descoped. It is not moving anywhere.

## Decision

We will not ingest data in this backend. It stores and serves data that other
services send or publish to it.

- We remove the `ingestion/` folder and the Node risk-PDF pipeline, with its
  Bedrock, PDF and S3 services, the `ingestion-logs` code, and the `bedrock`,
  `s3` and `ingestion` config.
- We keep the dev seed scripts for the fixed mock data, moved to
  `synthetic-data/mocks/`. They read `test/mocks/disease-risks.json` and hold
  no data of their own. We delete the inline copy of the mocks that was kept
  for pasting into mongosh in CDP Terminal: deployed environments get risk
  data through the POST route instead.
- We keep `npm run load:wahis` as the manual WAHIS load until the shared S3
  reader exists.

## Consequences

- No Bedrock, PDF or S3 SDK dependencies, and no Bedrock API key to hold as a
  secret. The `AWS_BEARER_TOKEN_BEDROCK` secret and any Bedrock or S3 settings
  must be removed from CDP service config by hand.
- The `mongodump` bridge is no longer needed for risk data.
- Existing `ingestion-logs` documents in deployed environments are left in
  place. Dropping the collection is a separate, manual step.
- Follow-up work: a POST endpoint for `apha-insights-backoffice`, and a reader
  for the shared S3 bucket. floci stays for local S3 (see
  `keep-floci-only-from-aws-stack.adr.md`).
