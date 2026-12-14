import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { toRiskId } from '#/data/risk-id.js'
import { createServer } from '#/server.js'
import { clearCollections } from '../../helpers/mongo.js'

const PROBLEM_CONTENT_TYPE = 'application/problem+json'
const RISK_ID = toRiskId({ code: 'HPAI', strain: 'H5N1' })
const DAY_MS = 24 * 60 * 60 * 1000

const isoDay = (offsetDays = 0) =>
  new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10)

const fields = (status, dateReported = isoDay(-2)) => ({
  status,
  reason: `Now ${status}`,
  source: 'IDM Backoffice',
  dateReported,
  recordedBy: 'user-8f2c'
})

const newRisk = (status = 'medium', dateReported = isoDay(-2)) => ({
  disease: { code: 'HPAI' },
  strain: 'H5N1',
  ...fields(status, dateReported)
})

describe('POST risk routes against Mongo', () => {
  let server
  let collection

  const post = (url, payload) => server.inject({ method: 'POST', url, payload })
  const create = (payload = newRisk()) => post('/risks', payload)
  const update = (payload, riskId = RISK_ID) =>
    post(`/risks/${riskId}/assessments`, payload)

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
    collection = getDb().collection(RISK_ASSESSMENTS_COLLECTION)
  })

  beforeEach(async () => {
    await clearCollections()
  })

  afterAll(async () => {
    await clearCollections()
    await server.stop({ timeout: 0 })
  })

  test('creates a risk, then updates it twice', async () => {
    const created = await create()
    const rise = await update({ expectedSequence: 1, ...fields('high') })
    const fall = await update({
      expectedSequence: 2,
      ...fields('low', isoDay(-1))
    })

    expect(created.statusCode).toBe(201)
    expect(created.headers.location).toBe(`/risks/${RISK_ID}`)
    expect(created.result).toEqual({
      id: RISK_ID,
      disease: { code: 'HPAI', name: 'Highly Pathogenic Avian Influenza' },
      strain: 'H5N1',
      risk: expect.objectContaining({
        sequence: 1,
        status: 'medium',
        previousStatus: null,
        levelChange: 'undetermined',
        reason: 'Now medium',
        source: 'IDM Backoffice',
        dateReported: `${isoDay(-2)}T00:00:00.000Z`,
        recordedBy: 'user-8f2c'
      })
    })
    expect(rise.statusCode).toBe(201)
    expect(rise.headers.location).toBe(`/risks/${RISK_ID}`)
    expect(rise.result.risk).toMatchObject({
      sequence: 2,
      previousStatus: 'medium',
      levelChange: 'deteriorating'
    })
    expect(fall.result.risk).toMatchObject({
      sequence: 3,
      previousStatus: 'high',
      levelChange: 'improving'
    })

    const get = await server.inject({ method: 'GET', url: `/risks/${RISK_ID}` })
    expect(get.result).toEqual(fall.result)
  })

  test('resubmitting the same update is a conflict and writes nothing', async () => {
    await create()
    const payload = { expectedSequence: 1, ...fields('high') }
    await update(payload)

    const again = await update(payload)

    expect(again.statusCode).toBe(409)
    expect(again.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
    expect(again.result.detail).toContain('is 2, not 1')
    expect(await collection.countDocuments()).toBe(2)
  })

  test('creating a risk that exists is a conflict', async () => {
    await create()

    const response = await create(newRisk('high'))

    expect(response.statusCode).toBe(409)
    expect(response.result.detail).toBe(`Risk ${RISK_ID} already exists`)
    expect(await collection.countDocuments()).toBe(1)
  })

  test('a back-dated update is a conflict', async () => {
    await create()

    const response = await update({
      expectedSequence: 1,
      ...fields('high', isoDay(-3))
    })

    expect(response.statusCode).toBe(409)
    expect(response.result.detail).toContain('dateReported must not be before')
  })

  test('accepts a second assessment on the same day', async () => {
    await create()

    const response = await update({ expectedSequence: 1, ...fields('high') })

    expect(response.statusCode).toBe(201)
  })

  test('rejects a dateReported with a time of day', async () => {
    const response = await create(
      newRisk('medium', `${isoDay(-2)}T15:00:00.000Z`)
    )

    expect(response.statusCode).toBe(400)
    expect(response.result.detail).toContain('YYYY-MM-DD')
  })

  test('updating an unknown risk is not found', async () => {
    const response = await update({ expectedSequence: 1, ...fields('high') })

    expect(response.statusCode).toBe(404)
    expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
    expect(response.result.detail).toBe(`Risk ${RISK_ID} not found`)
  })

  test('accepts an assessment dated today', async () => {
    const response = await create(newRisk('medium', isoDay()))

    expect(response.statusCode).toBe(201)
  })

  test('creating with a dateReported after today is rejected', async () => {
    const response = await create(newRisk('medium', isoDay(1)))

    expect(response.statusCode).toBe(400)
    expect(response.result.detail).toContain('must not be after today')
    expect(await collection.countDocuments()).toBe(0)
  })

  test('updating with a dateReported after today is rejected', async () => {
    await create()

    const response = await update({
      expectedSequence: 1,
      ...fields('high', isoDay(1))
    })

    expect(response.statusCode).toBe(400)
    expect(response.result.detail).toContain('must not be after today')
    expect(await collection.countDocuments()).toBe(1)
  })
})
