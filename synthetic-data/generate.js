// Generate the synthetic data in synthetic-data/data and its manifest.
//
//   npm run synthetic:generate   write data/ and manifest.json
//
// Both are git ignored; npm run synthetic:seed generates them first.
//
// Options: --anchor YYYY-MM-DD (last day of data), --months N, --seed N.
// WAHIS outbreaks are read from apha-insights-ingestion, cloned as a sibling.
// The output depends only on these, so the same options always give the same
// files. See README.md in this folder.
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  generateRiskAssessments,
  ID_PREFIX,
  NOTICE,
  RECORDED_BY,
  SOURCE_MARKER
} from './lib/risk-assessments-generator.js'
import { MANIFEST_FILE, runGenerator, toJson } from './lib/output.js'
import { createRandom, subtractMonths } from './lib/random.js'
import trustedDatasets from './datasets.json' with { type: 'json' }

const ROOT = dirname(fileURLToPath(import.meta.url))

// Collections, files and synthetic filters are defined once, in the committed
// datasets.json that the loader reads
const DATASETS = Object.fromEntries(
  trustedDatasets.datasets.map(
    ({
      name,
      database,
      collection,
      path,
      requireValidator,
      syntheticFilter
    }) => [
      name,
      { database, collection, path, requireValidator, syntheticFilter }
    ]
  )
)
const RISK_ASSESSMENTS_FILE = DATASETS['risk-assessments'].path
const WAHIS_OUTBREAKS_FILE = DATASETS['wahis-outbreaks'].path

// WAHIS outbreak records are not generated here. They are the transformed
// records from apha-insights-ingestion's synthetic data, which is expected
// as a sibling repo, plus the `_id` MongoDB needs. Generate them there first
// (npm run synthetic:generate, or its synthetic:seed). Without them this
// dataset is left out, and risk assessments are generated on their own.
const DEFAULT_WAHIS_SOURCE = join(
  ROOT,
  '../../apha-insights-ingestion/synthetic-data'
)
const WAHIS_TRANSFORMED_DIR = 'data/s3/transformed/wahis-outbreak'
const WAHIS_NOTICE =
  'SYNTHETIC DATA. Every document here is made up for development and testing: a transformed outbreak record from apha-insights-ingestion/synthetic-data. None of it is a real WAHIS outbreak. Do not use it as a source of truth.'
// Every synthetic WAHIS id is at or above this (set by apha-insights-ingestion)
const WAHIS_SYNTHETIC_ID_FLOOR = 9_000_000
const OBJECT_ID_HEX_LENGTH = 24

// The same period as apha-insights-ingestion's synthetic data
export const DEFAULTS = { anchor: '2026-11-08', months: 6, seed: 20261108 }

/**
 * Build every synthetic file in memory.
 * @param {object} [options]
 * @param {string} [options.anchor] - Last day of data, "YYYY-MM-DD"
 * @param {number} [options.months] - Months of data before the anchor
 * @param {number} [options.seed] - Seed for the random source
 * @param {string} [options.wahisFrom] - apha-insights-ingestion's
 * synthetic-data folder
 * @returns {Promise<{ files: Map<string, string>, manifest: object }>} File
 * contents by path relative to this folder
 */
export async function buildDataset({
  anchor = DEFAULTS.anchor,
  months = DEFAULTS.months,
  seed = DEFAULTS.seed,
  wahisFrom = DEFAULT_WAHIS_SOURCE
} = {}) {
  const from = subtractMonths(anchor, months)
  const riskAssessments = {
    _comment: NOTICE,
    documents: generateRiskAssessments({
      random: createRandom(seed),
      from,
      anchor
    })
  }
  const wahisOutbreaks = await loadWahisOutbreaks(wahisFrom)

  const files = new Map([[RISK_ASSESSMENTS_FILE, toJson(riskAssessments)]])
  if (wahisOutbreaks) {
    files.set(WAHIS_OUTBREAKS_FILE, toJson(wahisOutbreaks))
  }
  const manifest = buildManifest({
    anchor,
    months,
    seed,
    from,
    riskAssessments,
    wahisOutbreaks
  })
  files.set(MANIFEST_FILE, toJson(manifest))
  return { files, manifest }
}

/**
 * Read the ingestion service's transformed synthetic outbreaks and add an
 * `_id`.
 * @returns {Promise<object|null>} The Extended JSON file contents, or null if
 * the ingestion service's synthetic data has not been generated
 */
async function loadWahisOutbreaks(wahisFrom) {
  const dir = join(wahisFrom, WAHIS_TRANSFORMED_DIR)
  let names
  try {
    names = await readdir(dir)
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }
    return null
  }

  const source = JSON.parse(
    await readFile(join(wahisFrom, MANIFEST_FILE), 'utf8')
  )
  const records = await Promise.all(
    names.map(async (name) =>
      JSON.parse(await readFile(join(dir, name), 'utf8'))
    )
  )
  return {
    _comment: WAHIS_NOTICE,
    _derivedFrom: {
      service: source.service,
      dataset: 'wahis-outbreaks',
      generator: source.generator
    },
    documents: records
      .sort((a, b) => a.source.outbreakId - b.source.outbreakId)
      .map((record) => ({
        // A fixed ObjectId per outbreak, so reloading replaces the document
        _id: {
          $oid: record.source.outbreakId
            .toString(16)
            .padStart(OBJECT_ID_HEX_LENGTH, '0')
        },
        ...record
      }))
  }
}

function buildManifest({
  anchor,
  months,
  seed,
  from,
  riskAssessments,
  wahisOutbreaks
}) {
  return {
    synthetic: true,
    notice: NOTICE,
    conventionVersion: 1,
    service: 'apha-risk-insights-backend',
    generator: {
      command: 'npm run synthetic:generate',
      seed,
      anchorDate: anchor,
      months
    },
    coverage: { from, to: anchor },
    datasets: [
      riskAssessmentsManifestEntry(riskAssessments),
      wahisOutbreaksManifestEntry(wahisOutbreaks)
    ]
  }
}

function riskAssessmentsManifestEntry(riskAssessments) {
  const { documents } = riskAssessments
  const assessmentDates = documents
    .map((assessment) => assessment.date_reported.$date.slice(0, 10))
    .sort()
  const byDisease = Object.groupBy(documents, ({ disease }) => disease.code)

  return {
    name: 'risk-assessments',
    description:
      'One document per assessment: an assessment every week or two for each disease.',
    store: 'mongo',
    ...DATASETS['risk-assessments'],
    schema: 'src/data/schemas/risk-assessments.schema.json',
    files: 1,
    records: documents.length,
    counts: {
      risks: new Set(documents.map(({ risk_id: riskId }) => riskId)).size,
      assessmentsByDisease: Object.fromEntries(
        Object.entries(byDisease).map(([code, docs]) => [code, docs.length])
      )
    },
    coverage: {
      firstAssessment: assessmentDates[0],
      lastAssessment: assessmentDates.at(-1)
    },
    markers: {
      ids: `Every _id starts with "${ID_PREFIX}"`,
      field: `source starts with "${SOURCE_MARKER}", and recorded_by is "${RECORDED_BY}"`,
      text: 'The file has a top-level "_comment" notice'
    }
  }
}

function wahisOutbreaksManifestEntry(wahisOutbreaks) {
  const outbreakStarts = (wahisOutbreaks?.documents ?? [])
    .map(({ dates }) => dates.outbreakStartDate)
    .sort()

  return {
    name: 'wahis-outbreaks',
    description:
      'Transformed WAHIS outbreak records, one per outbreak, copied from the synthetic data in apha-insights-ingestion.',
    store: 'mongo',
    ...DATASETS['wahis-outbreaks'],
    // null when the ingestion service's data has not been generated: the
    // loader then skips loading it, but still clears it
    path: wahisOutbreaks ? WAHIS_OUTBREAKS_FILE : null,
    schema: 'src/data/schemas/wahis-outbreak.schema.json',
    files: wahisOutbreaks ? 1 : 0,
    records: outbreakStarts.length,
    derivedFrom: wahisOutbreaks?._derivedFrom ?? null,
    coverage: {
      firstOutbreakStart: outbreakStarts[0],
      lastOutbreakStart: outbreakStarts.at(-1)
    },
    markers: {
      ids: `source.outbreakId, source.eventId and source.reportId are ${WAHIS_SYNTHETIC_ID_FLOOR} or above. Every _id starts with 16 zeros`,
      field: 'source.nationalReference starts with "SYNTHETIC-"',
      text: 'raw.description starts with "SYNTHETIC DATA". The file has a top-level "_comment" notice'
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runGenerator({
    root: ROOT,
    // The WAHIS source is always the sibling repo, never a command line path
    buildDataset: async ({ anchor, months, seed }) => {
      const dataset = await buildDataset({ anchor, months, seed })
      if (!dataset.files.has(WAHIS_OUTBREAKS_FILE)) {
        console.warn(
          `No generated WAHIS data in ${DEFAULT_WAHIS_SOURCE}, so wahis-outbreaks is left out. To include it, run npm run synthetic:generate in apha-insights-ingestion first.\n`
        )
      }
      return dataset
    }
  })
}
