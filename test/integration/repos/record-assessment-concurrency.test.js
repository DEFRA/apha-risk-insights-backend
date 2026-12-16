import { applyCollectionValidators, ensureIndexes } from '#/data/collections.js'
import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { recordAssessment } from '#/repos/record-assessment.js'
import { toRiskId } from '#/data/risk-id.js'
import { findLatestAssessment } from '#/repos/risk-assessments.js'
import { clearCollections } from '../../helpers/mongo.js'

// Lets a test count the write path's reads, or make it read a stale latest
// assessment, as if another writer inserted one between the read and the insert
vi.mock('#/repos/risk-assessments.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, findLatestAssessment: vi.fn(actual.findLatestAssessment) }
})

const RISK_ID = toRiskId({ code: 'ASF' })

const assessment = (status, date) => ({
  disease: { code: 'ASF' },
  status,
  reason: `Now ${status}`,
  source: 'IDM Backoffice',
  dateReported: new Date(`${date}T00:00:00.000Z`),
  recordedBy: 'user-1'
})

describe('recordAssessment with a concurrent write', () => {
  let collection

  beforeAll(async () => {
    const db = getDb()
    await applyCollectionValidators(db)
    await ensureIndexes(db)
    collection = db.collection(RISK_ASSESSMENTS_COLLECTION)
    await clearCollections()
  })

  afterAll(async () => {
    await clearCollections()
  })

  test('an update reads the latest assessment once', async () => {
    await recordAssessment(assessment('medium', '2026-11-01'))
    vi.mocked(findLatestAssessment).mockClear()

    await recordAssessment(assessment('high', '2026-11-02'), {
      riskId: RISK_ID,
      expectedSequence: 1
    })

    expect(findLatestAssessment).toHaveBeenCalledTimes(1)
    await clearCollections()
  })

  test('a duplicate key is a conflict, and is not retried', async () => {
    const first = await recordAssessment(assessment('medium', '2026-12-01'))
    await recordAssessment(assessment('high', '2026-12-02'), {
      riskId: RISK_ID,
      expectedSequence: 1
    })
    vi.mocked(findLatestAssessment).mockClear()
    // The other writer's assessment 2 is not seen yet
    vi.mocked(findLatestAssessment).mockResolvedValueOnce(first)

    await expect(
      recordAssessment(assessment('low', '2026-12-03'), {
        riskId: RISK_ID,
        expectedSequence: 1
      })
    ).rejects.toMatchObject({
      output: { statusCode: 409 },
      message: expect.stringContaining('at the same time')
    })
    expect(findLatestAssessment).toHaveBeenCalledTimes(1)
    expect(await collection.countDocuments()).toBe(2)
  })
})
