import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { toRiskAssessment } from '#/mappers/disease-risks.js'
import { createServer } from '#/server.js'
import { clearCollections } from '../../helpers/mongo.js'
import { buildRiskAssessments } from '../../helpers/risk-assessments.js'

const HPAI = { code: 'HPAI', strain: 'H5N1' }

// sequence 1 to 6, oldest first
const hpai = buildRiskAssessments(HPAI, [
  ['2026-03-01', 'low'],
  ['2026-05-01', 'medium'],
  ['2026-06-01', 'medium'], // no change
  ['2026-07-01', 'high'],
  ['2026-08-01', 'medium'],
  ['2026-09-01', 'medium'] // no change, and the latest
])
const [first, , beforeWindow, rise, fall, latest] = hpai.map(toRiskAssessment)

// Another risk with assessments in the same window, which must not leak in
const fmd = buildRiskAssessments({ code: 'FMD' }, [
  ['2026-06-10', 'low'],
  ['2026-08-10', 'high']
])

describe('GET /risks/{riskId} against Mongo', () => {
  let server

  const getRisk = async (query = '') => {
    const response = await server.inject({
      method: 'GET',
      url: `/risks/${hpai[0].risk_id}${query}`
    })
    return { statusCode: response.statusCode, body: response.result }
  }

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
    await clearCollections()
    await getDb()
      .collection(RISK_ASSESSMENTS_COLLECTION)
      .insertMany([...hpai, ...fmd])
  })

  afterAll(async () => {
    await clearCollections()
    await server.stop({ timeout: 0 })
  })

  test('without since, returns only the latest assessment', async () => {
    const { statusCode, body } = await getRisk()

    expect(statusCode).toBe(200)
    expect(body).toEqual({
      id: hpai[0].risk_id,
      disease: { code: 'HPAI', name: 'Highly Pathogenic Avian Influenza' },
      strain: 'H5N1',
      risk: latest
    })
  })

  test('with since, returns the window newest first and the level at its start', async () => {
    const { body } = await getRisk('?since=2026-06-07')

    expect(body.risk).toEqual(latest)
    expect(body.assessments).toEqual([latest, fall, rise])
    expect(body.levelAtStart).toEqual(beforeWindow)
  })

  test('includes an assessment dated on since', async () => {
    const { body } = await getRisk('?since=2026-07-01')

    expect(body.assessments).toEqual([latest, fall, rise])
  })

  test('levelAtStart is null when nothing is dated before since', async () => {
    const { body } = await getRisk('?since=2026-03-01')

    expect(body.assessments.at(-1)).toEqual(first)
    expect(body.assessments).toHaveLength(6)
    expect(body.levelAtStart).toBeNull()
  })

  test('with nothing in the window, assessments is empty and levelAtStart is set', async () => {
    const { body } = await getRisk('?since=2026-10-01')

    expect(body.assessments).toEqual([])
    expect(body.levelAtStart).toEqual(latest)
  })

  test('when the latest is dated before since, risk is set but assessments does not include it', async () => {
    const { body } = await getRisk('?since=2026-09-02')

    expect(body.risk).toEqual(latest)
    expect(body.assessments).toEqual([])
  })

  test('changesOnly excludes a latest assessment that is no change', async () => {
    const { body } = await getRisk('?since=2026-06-07&changesOnly=true')

    expect(body.risk).toEqual(latest)
    expect(body.assessments).toEqual([fall, rise])
  })

  test('changesOnly does not filter levelAtStart', async () => {
    const { body } = await getRisk('?since=2026-06-07&changesOnly=true')

    expect(body.levelAtStart).toEqual(beforeWindow)
    expect(body.levelAtStart.levelChange).toBe('no change')
  })

  test('accepts since on the earliest allowed date', async () => {
    const { statusCode } = await getRisk('?since=2025-01-01')

    expect(statusCode).toBe(200)
  })

  test('returns 400 for a since before 2025-01-01', async () => {
    const { statusCode } = await getRisk('?since=2024-12-31')

    expect(statusCode).toBe(400)
  })

  test('returns 404 problem for a risk with no assessments', async () => {
    const riskId = '80d1d0e4-381f-4a68-887b-fd5c5556943d'
    const response = await server.inject({
      method: 'GET',
      url: `/risks/${riskId}?since=2026-06-07`
    })

    expect(response.statusCode).toBe(404)
    expect(response.headers['content-type']).toContain(
      'application/problem+json'
    )
    expect(response.result.detail).toBe(`Risk ${riskId} not found`)
  })
})
