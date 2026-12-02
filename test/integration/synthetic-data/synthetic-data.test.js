import { BSON } from 'mongodb'

import {
  applyCollectionValidators,
  DISEASE_RISKS_COLLECTION
} from '#/data/collections.js'
import { getDb } from '#/data/db.js'
import {
  DISEASE_CODES,
  LEVEL_CHANGES,
  RISK_STATUSES
} from '#/data/disease-risk-values.js'
import wahisOutbreakValidator from '#/data/schemas/wahis-outbreak.schema.json' with { type: 'json' }
import { buildDataset, DEFAULTS } from '../../../synthetic-data/generate.js'
import {
  ID_PREFIX,
  SOURCE_MARKER
} from '../../../synthetic-data/lib/disease-risks-generator.js'
import { daysBetween } from '../../../synthetic-data/lib/random.js'
import { clearCollections } from '../../helpers/mongo.js'

const MIN_DAYS = 180
const MIN_GAP_DAYS = 7
const MAX_GAP_DAYS = 14
const WAHIS_SYNTHETIC_ID_FLOOR = 9_000_000
const SYNTHETIC_OBJECT_ID = /^0{16}[0-9a-f]{8}$/

// Built in memory: generated synthetic data is never committed
const { files, manifest } = await buildDataset()
const [diseaseRisksDataset, wahisOutbreaksDataset] = manifest.datasets

// WAHIS outbreaks are copied from apha-insights-ingestion's generated data.
// That sibling repo is there locally, not in the test container.
const hasWahisOutbreaks = wahisOutbreaksDataset.path !== null

/** The documents of a dataset, with Extended JSON parsed into BSON types */
const documentsOf = ({ path }) =>
  BSON.EJSON.deserialize(JSON.parse(files.get(path)).documents)

const dateOf = ({ date_reported: date }) => date.toISOString().slice(0, 10)

/** Oldest first: risk_history is newest first and excludes the current risk */
const assessmentsOf = ({ risk, risk_history: history }) =>
  [risk, ...history].reverse()

describe('synthetic data', () => {
  test('the same options give the same files', async () => {
    const again = await buildDataset()

    expect([...again.files]).toEqual([...files])
  })

  test('the manifest marks the data as synthetic', () => {
    expect(manifest).toMatchObject({
      synthetic: true,
      notice: expect.stringContaining('SYNTHETIC DATA'),
      generator: { anchorDate: DEFAULTS.anchor, seed: DEFAULTS.seed }
    })
  })

  describe('disease risks', () => {
    const docs = documentsOf(diseaseRisksDataset)

    afterEach(async () => {
      await clearCollections()
    })

    test('the disease_risks validator accepts every document', async () => {
      const db = getDb()
      await applyCollectionValidators(db)

      const { insertedCount } = await db
        .collection(DISEASE_RISKS_COLLECTION)
        .insertMany(docs)

      expect(insertedCount).toBe(docs.length)
    })

    test('there is one document for each disease', () => {
      expect(docs.map(({ disease }) => disease.code).sort()).toEqual(
        [...DISEASE_CODES].sort()
      )
    })

    test('every document and assessment is marked as synthetic', () => {
      const unmarked = docs.filter(
        (doc) =>
          !doc._id.startsWith(ID_PREFIX) ||
          assessmentsOf(doc).some(
            ({ source }) => !source.startsWith(SOURCE_MARKER)
          )
      )

      expect(unmarked).toEqual([])
    })

    test.each(docs.map((doc) => [doc.disease.code, doc]))(
      '%s has at least six months of assessments, one or two weeks apart',
      (_, doc) => {
        const dates = assessmentsOf(doc).map(dateOf)
        const gaps = dates
          .slice(1)
          .map((date, i) => daysBetween(dates[i], date))

        expect(daysBetween(dates[0], dates.at(-1))).toBeGreaterThanOrEqual(
          MIN_DAYS
        )
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MIN_GAP_DAYS)
        expect(Math.max(...gaps)).toBeLessThanOrEqual(MAX_GAP_DAYS)
      }
    )

    test.each(docs.map((doc) => [doc.disease.code, doc]))(
      '%s assessments follow on from each other',
      (_, doc) => {
        const assessments = assessmentsOf(doc)
        const expected = assessments.map(({ status }, i) => {
          const previous = assessments[i - 1]?.status ?? null
          const change =
            RISK_STATUSES.indexOf(status) - RISK_STATUSES.indexOf(previous)
          return {
            previous_status: previous,
            level_change:
              previous === null
                ? 'undetermined'
                : ['improving', 'no change', 'deteriorating'][
                    Math.sign(change) + 1
                  ]
          }
        })

        expect(
          assessments.map((assessment) => ({
            previous_status: assessment.previous_status,
            level_change: assessment.level_change
          }))
        ).toEqual(expected)
        expect(LEVEL_CHANGES).toEqual(
          expect.arrayContaining(expected.map((e) => e.level_change))
        )
      }
    )
  })

  describe.skipIf(!hasWahisOutbreaks)('WAHIS outbreaks', () => {
    const docs = hasWahisOutbreaks ? documentsOf(wahisOutbreaksDataset) : []

    afterEach(async () => {
      await getDb().collection(wahisOutbreaksDataset.collection).drop()
    })

    test('the WAHIS outbreak validator accepts every document', async () => {
      const collection = await getDb().createCollection(
        wahisOutbreaksDataset.collection,
        {
          validator: wahisOutbreakValidator,
          validationLevel: 'strict',
          validationAction: 'error'
        }
      )

      const { insertedCount } = await collection.insertMany(docs)

      expect(insertedCount).toBe(docs.length)
    })

    test('every document is marked as synthetic', () => {
      const unmarked = docs.filter(
        ({ _id, source, raw }) =>
          !SYNTHETIC_OBJECT_ID.test(_id.toHexString()) ||
          source.outbreakId < WAHIS_SYNTHETIC_ID_FLOOR ||
          !source.nationalReference.startsWith('SYNTHETIC-') ||
          !raw.description.startsWith('SYNTHETIC DATA')
      )

      expect(unmarked).toEqual([])
    })

    test('outbreaks start across at least six months', () => {
      const starts = docs.map(({ dates }) => dates.outbreakStartDate).sort()

      expect(daysBetween(starts[0], starts.at(-1))).toBeGreaterThanOrEqual(
        MIN_DAYS
      )
    })
  })
})
