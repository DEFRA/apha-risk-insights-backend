import Boom from '@hapi/boom'

import { toRiskDetail } from '#/mappers/disease-risks.js'
import { recordAssessment } from '#/repos/record-assessment.js'
import { findLatestAssessment } from '#/repos/risk-assessments.js'
import { createServer } from '#/server.js'
import { getRiskAssessmentsFor } from '../../mocks/risk-assessments.js'

vi.mock('#/repos/risk-assessments.js')
vi.mock('#/repos/record-assessment.js')
vi.mock('#/plugins/mongodb.js', () => ({
  mongoDb: { plugin: { name: 'mongodb', register: () => {} } }
}))

const PROBLEM_CONTENT_TYPE = 'application/problem+json'
const [latest] = getRiskAssessmentsFor('HPAI')
const riskUrl = `/risks/${latest.risk_id}`

const fields = {
  status: 'low',
  reason: 'No new cases',
  source: 'IDM Backoffice',
  dateReported: '2026-12-14',
  recordedBy: 'user-8f2c'
}
const createBody = { disease: { code: 'HPAI' }, strain: 'H5N1', ...fields }
const updateBody = { expectedSequence: 2, ...fields }

describe('POST risk routes', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-14T15:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  const post = (url, payload) => server.inject({ method: 'POST', url, payload })

  describe('POST /risks', () => {
    test('records the assessment and returns 201 with the risk', async () => {
      vi.mocked(recordAssessment).mockResolvedValue(latest)

      const response = await post('/risks', createBody)

      expect(recordAssessment).toHaveBeenCalledWith({
        ...createBody,
        dateReported: new Date('2026-12-14T00:00:00.000Z')
      })
      expect(response.statusCode).toBe(201)
      expect(response.headers.location).toBe(riskUrl)
      expect(response.result).toEqual(toRiskDetail(latest))
    })

    test('trims text and accepts a risk with no strain', async () => {
      vi.mocked(recordAssessment).mockResolvedValue(latest)
      const { strain, ...body } = createBody

      await post('/risks', { ...body, reason: '  Padded  ' })

      expect(recordAssessment).toHaveBeenCalledWith(
        expect.not.objectContaining({ strain })
      )
      expect(recordAssessment).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'Padded' })
      )
    })

    test.each([
      ['disease is missing', { disease: undefined }],
      ['the disease code is unknown', { disease: { code: 'XYZ' } }],
      ['the status is unknown', { status: 'extreme' }],
      ['reason is missing', { reason: undefined }],
      ['reason is blank', { reason: '   ' }],
      ['source is missing', { source: undefined }],
      ['recordedBy is missing', { recordedBy: undefined }],
      ['dateReported is missing', { dateReported: undefined }],
      ['dateReported is not a date', { dateReported: 'yesterday' }],
      ['dateReported has a time', { dateReported: '2026-12-14T00:00:00.000Z' }],
      ['dateReported is tomorrow', { dateReported: '2026-12-15' }],
      ['strain is empty', { strain: '' }],
      ['previousStatus is sent', { previousStatus: 'low' }],
      ['levelChange is sent', { levelChange: 'improving' }],
      ['sequence is sent', { sequence: 3 }],
      ['recordedAt is sent', { recordedAt: '2026-12-14' }]
    ])('returns 400 problem when %s', async (_, change) => {
      const response = await post('/risks', { ...createBody, ...change })

      expect(response.statusCode).toBe(400)
      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
      expect(recordAssessment).not.toHaveBeenCalled()
    })
  })

  describe('POST /risks/{riskId}/assessments', () => {
    test('records the assessment against the risk and returns 201', async () => {
      vi.mocked(recordAssessment).mockResolvedValue(latest)

      const response = await post(`${riskUrl}/assessments`, updateBody)

      expect(recordAssessment).toHaveBeenCalledWith(
        { ...fields, dateReported: new Date('2026-12-14T00:00:00.000Z') },
        { riskId: latest.risk_id, expectedSequence: 2 }
      )
      // recordAssessment reads the latest assessment, so the route does not
      expect(findLatestAssessment).not.toHaveBeenCalled()
      expect(response.statusCode).toBe(201)
      expect(response.headers.location).toBe(riskUrl)
      expect(response.result).toEqual(toRiskDetail(latest))
    })

    test.each([
      [404, Boom.notFound('Risk not found')],
      [409, Boom.conflict('The latest assessment changed')]
    ])(
      'returns %i problem when recording fails with it',
      async (status, error) => {
        vi.mocked(recordAssessment).mockRejectedValue(error)

        const response = await post(`${riskUrl}/assessments`, updateBody)

        expect(response.statusCode).toBe(status)
        expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
      }
    )

    test.each([
      ['expectedSequence is missing', { expectedSequence: undefined }],
      ['expectedSequence is 0', { expectedSequence: 0 }],
      ['expectedSequence is not an integer', { expectedSequence: 1.5 }],
      ['dateReported is tomorrow', { dateReported: '2026-12-15' }],
      ['disease is sent', { disease: { code: 'HPAI' } }],
      ['strain is sent', { strain: 'H5N8' }],
      ['levelChange is sent', { levelChange: 'improving' }]
    ])('returns 400 problem when %s', async (_, change) => {
      const response = await post(`${riskUrl}/assessments`, {
        ...updateBody,
        ...change
      })

      expect(response.statusCode).toBe(400)
      expect(recordAssessment).not.toHaveBeenCalled()
    })

    test('returns 400 problem when the risk ID is not a UUID', async () => {
      const response = await post('/risks/not-a-uuid/assessments', updateBody)

      expect(response.statusCode).toBe(400)
    })
  })
})
