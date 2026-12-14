import { BSON } from 'mongodb'

import { applyCollectionValidators, ensureIndexes } from '#/data/collections.js'
import {
  RISK_ASSESSMENTS_COLLECTION,
  WAHIS_OUTBREAKS_COLLECTION
} from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { toRiskId } from '#/data/risk-id.js'
import {
  DISEASE_CODES,
  LEVEL_CHANGES,
  RISK_STATUSES
} from '#/constants/disease-risk-values.js'
import { buildDataset, DEFAULTS } from '../../../synthetic-data/generate.js'
import {
  ID_PREFIX,
  RECORDED_BY,
  SOURCE_MARKER
} from '../../../synthetic-data/lib/risk-assessments-generator.js'
import { daysBetween } from '../../../synthetic-data/lib/random.js'
import { clearCollections } from '../../helpers/mongo.js'

const MIN_DAYS = 180
const MIN_GAP_DAYS = 7
const MAX_GAP_DAYS = 14
const WAHIS_SYNTHETIC_ID_FLOOR = 9_000_000
const SYNTHETIC_OBJECT_ID = /^0{16}[0-9a-f]{8}$/

// Built in memory: generated synthetic data is never committed
const { files, manifest } = await buildDataset()
const [riskAssessmentsDataset, wahisOutbreaksDataset] = manifest.datasets

// WAHIS outbreaks are copied from apha-insights-ingestion's generated data.
// That sibling repo is there locally, not in the test container.
const hasWahisOutbreaks = wahisOutbreaksDataset.path !== null

/** The documents of a dataset, with Extended JSON parsed into BSON types */
const documentsOf = ({ path }) =>
  BSON.EJSON.deserialize(JSON.parse(files.get(path)).documents)

const dateOf = ({ date_reported: date }) => date.toISOString().slice(0, 10)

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

  describe('risk assessments', () => {
    const docs = documentsOf(riskAssessmentsDataset)
    // Each risk's assessments, oldest first, by disease code
    const risks = Object.entries(
      Object.groupBy(docs, ({ disease }) => disease.code)
    ).map(([code, assessments]) => [
      code,
      assessments.toSorted((a, b) => a.sequence - b.sequence)
    ])

    afterEach(async () => {
      await clearCollections()
    })

    test('the risk_assessments validator and indexes accept every document', async () => {
      const db = getDb()
      await applyCollectionValidators(db)
      await ensureIndexes(db)

      const { insertedCount } = await db
        .collection(RISK_ASSESSMENTS_COLLECTION)
        .insertMany(docs)

      expect(insertedCount).toBe(docs.length)
    })

    test('there is one risk for each disease', () => {
      expect(risks.map(([code]) => code).sort()).toEqual(
        [...DISEASE_CODES].sort()
      )
      expect(new Set(docs.map(({ risk_id: id }) => id)).size).toBe(
        DISEASE_CODES.length
      )
    })

    test('every document is marked as synthetic', () => {
      const unmarked = docs.filter(
        ({ _id, source, recorded_by: recordedBy }) =>
          !_id.startsWith(ID_PREFIX) ||
          !source.startsWith(SOURCE_MARKER) ||
          recordedBy !== RECORDED_BY
      )

      expect(unmarked).toEqual([])
    })

    test('no assessment is dated after the anchor date', () => {
      expect(docs.map(dateOf).toSorted().at(-1)).toBe(DEFAULTS.anchor)
    })

    test.each(risks)(
      '%s has at least six months of assessments, one or two weeks apart',
      (_, assessments) => {
        const dates = assessments.map(dateOf)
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

    test.each(risks)('%s is numbered 1 to n with no gaps', (_, assessments) => {
      expect(assessments.map(({ sequence }) => sequence)).toEqual(
        assessments.map((_assessment, i) => i + 1)
      )
    })

    test.each(risks)(
      '%s has one disease and strain, and the risk_id they derive',
      (_, assessments) => {
        const [{ disease, strain }] = assessments

        expect(
          assessments.map((assessment) => ({
            disease: assessment.disease,
            strain: assessment.strain,
            riskId: assessment.risk_id
          }))
        ).toEqual(
          assessments.map(() => ({
            disease,
            strain,
            riskId: toRiskId({ code: disease.code, strain })
          }))
        )
      }
    )

    test.each(risks)(
      '%s assessments follow on from each other',
      (_, assessments) => {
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
      await clearCollections()
    })

    test('the WAHIS outbreak validator accepts every document', async () => {
      const db = getDb()
      await applyCollectionValidators(db)

      const { insertedCount } = await db
        .collection(WAHIS_OUTBREAKS_COLLECTION)
        .insertMany(docs)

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
