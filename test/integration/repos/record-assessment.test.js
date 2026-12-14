import { applyCollectionValidators, ensureIndexes } from '#/data/collections.js'
import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { toRiskId } from '#/data/risk-id.js'
import { recordAssessment } from '#/repos/record-assessment.js'
import { clearCollections } from '../../helpers/mongo.js'

const HPAI = { disease: { code: 'HPAI' }, strain: 'H5N1' }
const RISK_ID = toRiskId({ code: 'HPAI', strain: 'H5N1' })

const assessment = (status, date, extra = {}) => ({
  ...HPAI,
  status,
  reason: `Now ${status}`,
  source: 'IDM Backoffice',
  dateReported: new Date(`${date}T00:00:00.000Z`),
  recordedBy: 'user-1',
  ...extra
})

describe('recordAssessment against Mongo', () => {
  let collection

  const stored = () => collection.find().sort({ sequence: 1 }).toArray()

  beforeAll(async () => {
    const db = getDb()
    await applyCollectionValidators(db)
    await ensureIndexes(db)
    collection = db.collection(RISK_ASSESSMENTS_COLLECTION)
  })

  beforeEach(async () => {
    await clearCollections()
  })

  afterAll(async () => {
    await clearCollections()
  })

  test('the first assessment gets sequence 1 and undetermined', async () => {
    const doc = await recordAssessment(assessment('medium', '2026-12-01'))

    expect(doc).toEqual({
      _id: expect.any(String),
      risk_id: RISK_ID,
      sequence: 1,
      disease: { code: 'HPAI', name: 'Highly Pathogenic Avian Influenza' },
      strain: 'H5N1',
      status: 'medium',
      previous_status: null,
      level_change: 'undetermined',
      reason: 'Now medium',
      source: 'IDM Backoffice',
      date_reported: new Date('2026-12-01T00:00:00.000Z'),
      recorded_at: expect.any(Date),
      recorded_by: 'user-1'
    })
    expect(await stored()).toEqual([doc])
  })

  test('leaves strain out when there is none', async () => {
    const doc = await recordAssessment({
      ...assessment('low', '2026-12-01'),
      disease: { code: 'FMD' },
      strain: undefined
    })

    expect(doc).not.toHaveProperty('strain')
    expect(doc.risk_id).toBe(toRiskId({ code: 'FMD' }))
  })

  test.each([
    ['the same level', 'medium', 'no change'],
    ['a rise', 'high', 'deteriorating'],
    ['a fall', 'low', 'improving']
  ])('%s gives %s', async (_, status, levelChange) => {
    await recordAssessment(assessment('medium', '2026-12-01'))

    const doc = await recordAssessment(assessment(status, '2026-12-02'), {
      riskId: RISK_ID,
      expectedSequence: 1
    })

    expect(doc).toMatchObject({
      sequence: 2,
      status,
      previous_status: 'medium',
      level_change: levelChange
    })
  })

  test('an update takes disease and strain from the risk', async () => {
    await recordAssessment(assessment('medium', '2026-12-01'))
    const { disease, strain, ...fields } = assessment('high', '2026-12-02')

    const doc = await recordAssessment(fields, {
      riskId: RISK_ID,
      expectedSequence: 1
    })

    expect(doc).toMatchObject({
      risk_id: RISK_ID,
      disease: { code: 'HPAI', name: 'Highly Pathogenic Avian Influenza' },
      strain: 'H5N1'
    })
  })

  test('accepts another assessment on the same day', async () => {
    await recordAssessment(assessment('medium', '2026-12-01'))

    await expect(
      recordAssessment(assessment('high', '2026-12-01'), {
        riskId: RISK_ID,
        expectedSequence: 1
      })
    ).resolves.toMatchObject({ sequence: 2 })
  })

  test('rejects a back-dated assessment and writes nothing', async () => {
    await recordAssessment(assessment('medium', '2026-12-01'))

    await expect(
      recordAssessment(assessment('high', '2026-11-30'), {
        riskId: RISK_ID,
        expectedSequence: 1
      })
    ).rejects.toMatchObject({
      output: { statusCode: 409 },
      message: expect.stringContaining('dateReported must not be before')
    })
    expect(await stored()).toHaveLength(1)
  })

  test('updating an unknown risk is not found', async () => {
    await expect(
      recordAssessment(assessment('high', '2026-12-01'), {
        riskId: RISK_ID,
        expectedSequence: 1
      })
    ).rejects.toMatchObject({ output: { statusCode: 404 } })
    expect(await stored()).toEqual([])
  })

  test('creating a risk that exists is a conflict', async () => {
    await recordAssessment(assessment('medium', '2026-12-01'))

    await expect(
      recordAssessment(assessment('high', '2026-12-02'))
    ).rejects.toMatchObject({
      output: { statusCode: 409 },
      message: `Risk ${RISK_ID} already exists`
    })
    expect(await stored()).toHaveLength(1)
  })

  test('a stale expectedSequence is a conflict and writes nothing', async () => {
    await recordAssessment(assessment('medium', '2026-12-01'))
    await recordAssessment(assessment('high', '2026-12-02'), {
      riskId: RISK_ID,
      expectedSequence: 1
    })

    await expect(
      recordAssessment(assessment('low', '2026-12-03'), {
        riskId: RISK_ID,
        expectedSequence: 1
      })
    ).rejects.toMatchObject({
      output: { statusCode: 409 },
      message: expect.stringContaining('is 2, not 1')
    })
    expect(await stored()).toHaveLength(2)
  })
})
