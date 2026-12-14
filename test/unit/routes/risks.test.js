import { toRiskDetail, toRiskSummary } from '#/mappers/disease-risks.js'
import {
  findAssessmentsSince,
  findLatestAssessment,
  findRisks
} from '#/repos/risk-assessments.js'
import { createServer } from '#/server.js'
import {
  getRiskAssessment,
  getRiskAssessmentsFor
} from '../../mocks/risk-assessments.js'

vi.mock('#/repos/risk-assessments.js')

const DISEASE_CODES = ['AHS', 'ASF', 'BTV', 'FMD', 'HPAI']
vi.mock('#/plugins/mongodb.js', () => ({
  mongoDb: { plugin: { name: 'mongodb', register: () => {} } }
}))

const PROBLEM_CONTENT_TYPE = 'application/problem+json'

describe('Risk routes', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  describe('GET /risks', () => {
    test('returns a page of risk summaries', async () => {
      const documents = DISEASE_CODES.map((code) => getRiskAssessment(code))
      vi.mocked(findRisks).mockResolvedValue({
        documents,
        totalItems: documents.length
      })

      const response = await server.inject({ method: 'GET', url: '/risks' })

      expect(response.statusCode).toBe(200)
      expect(response.result).toEqual({
        items: documents.map(toRiskSummary),
        page: 1,
        pageSize: 50,
        totalItems: 5,
        totalPages: 1
      })
    })

    test('applies default paging', async () => {
      vi.mocked(findRisks).mockResolvedValue({ documents: [], totalItems: 0 })

      await server.inject({ method: 'GET', url: '/risks' })

      expect(findRisks).toHaveBeenCalledWith({}, { page: 1, pageSize: 50 })
    })

    test('passes filters and paging to the repository', async () => {
      vi.mocked(findRisks).mockResolvedValue({ documents: [], totalItems: 0 })

      await server.inject({
        method: 'GET',
        url: '/risks?diseaseCode=ASF&status=very%20low&strain=Genotype%20II&levelChange=no%20change&source=APHA&q=swine&page=2&pageSize=10'
      })

      expect(findRisks).toHaveBeenCalledWith(
        {
          diseaseCode: 'ASF',
          status: 'very low',
          strain: 'Genotype II',
          levelChange: 'no change',
          source: 'APHA',
          q: 'swine'
        },
        { page: 2, pageSize: 10 }
      )
    })

    test.each([
      [0, 0],
      [1, 1],
      [10, 1],
      [11, 2]
    ])('%i items with page size 10 gives %i pages', async (total, pages) => {
      vi.mocked(findRisks).mockResolvedValue({
        documents: [],
        totalItems: total
      })

      const response = await server.inject({
        method: 'GET',
        url: '/risks?pageSize=10'
      })

      expect(response.result.totalPages).toBe(pages)
    })

    test.each([
      ['an unknown disease code', 'diseaseCode=XYZ'],
      ['an unknown status', 'status=severe'],
      ['an unknown level change', 'levelChange=worse'],
      ['an empty search', 'q='],
      ['a search over 100 characters', `q=${'a'.repeat(101)}`],
      ['a strain over 200 characters', `strain=${'a'.repeat(201)}`],
      ['a source over 500 characters', `source=${'a'.repeat(501)}`],
      ['page 0', 'page=0'],
      ['a non-integer page', 'page=1.5'],
      ['page size 0', 'pageSize=0'],
      ['page size over 200', 'pageSize=201'],
      ['an unknown parameter', 'foo=bar']
    ])('returns 400 problem for %s', async (_, query) => {
      const response = await server.inject({
        method: 'GET',
        url: `/risks?${query}`
      })

      expect(response.statusCode).toBe(400)
      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
      expect(response.result).toMatchObject({
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
        instance: '/risks'
      })
      expect(findRisks).not.toHaveBeenCalled()
    })

    test('returns 500 problem without details when the repository fails', async () => {
      vi.mocked(findRisks).mockRejectedValue(new Error('connection lost'))

      const response = await server.inject({ method: 'GET', url: '/risks' })

      expect(response.statusCode).toBe(500)
      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
      expect(response.result).toEqual({
        type: 'about:blank',
        title: 'Internal Server Error',
        status: 500,
        instance: '/risks'
      })
    })
  })

  describe('GET /risks/{riskId}', () => {
    const [latest, rise, first] = getRiskAssessmentsFor('HPAI')
    const riskUrl = `/risks/${latest.risk_id}`

    test('returns the latest assessment alone without since', async () => {
      vi.mocked(findLatestAssessment).mockResolvedValue(latest)

      const response = await server.inject({ method: 'GET', url: riskUrl })

      expect(findLatestAssessment).toHaveBeenCalledWith(latest.risk_id)
      expect(findAssessmentsSince).not.toHaveBeenCalled()
      expect(response.statusCode).toBe(200)
      expect(response.result).toEqual(toRiskDetail(latest))
    })

    test('returns the assessments since a date and the level at its start', async () => {
      const history = { assessments: [latest, rise], levelAtStart: first }
      vi.mocked(findLatestAssessment).mockResolvedValue(latest)
      vi.mocked(findAssessmentsSince).mockResolvedValue(history)

      const response = await server.inject({
        method: 'GET',
        url: `${riskUrl}?since=2026-07-01`
      })

      expect(findAssessmentsSince).toHaveBeenCalledWith(
        latest,
        new Date('2026-07-01T00:00:00.000Z'),
        { changesOnly: false }
      )
      expect(response.statusCode).toBe(200)
      expect(response.result).toEqual(toRiskDetail(latest, history))
    })

    test('passes changesOnly to the repository', async () => {
      vi.mocked(findLatestAssessment).mockResolvedValue(latest)
      vi.mocked(findAssessmentsSince).mockResolvedValue({
        assessments: [],
        levelAtStart: null
      })

      await server.inject({
        method: 'GET',
        url: `${riskUrl}?since=2026-07-01&changesOnly=true`
      })

      expect(findAssessmentsSince).toHaveBeenCalledWith(
        latest,
        expect.any(Date),
        { changesOnly: true }
      )
    })

    test('returns 404 problem when the risk does not exist', async () => {
      const riskId = '80d1d0e4-381f-4a68-887b-fd5c5556943d'
      vi.mocked(findLatestAssessment).mockResolvedValue(null)

      const response = await server.inject({
        method: 'GET',
        url: `/risks/${riskId}?since=2026-07-01`
      })

      expect(response.statusCode).toBe(404)
      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
      expect(response.result).toEqual({
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: `Risk ${riskId} not found`,
        instance: `/risks/${riskId}`
      })
      expect(findAssessmentsSince).not.toHaveBeenCalled()
    })

    test.each([
      ['the risk ID is not a UUID', '/risks/not-a-uuid'],
      [
        'the risk ID is a UUID in braces',
        '/risks/%7B80d1d0e4-381f-4a68-887b-fd5c5556943d%7D'
      ],
      ['since is before 2025-01-01', `${riskUrl}?since=2024-12-31`],
      ['since is not a date', `${riskUrl}?since=last-week`],
      ['since has a time', `${riskUrl}?since=2026-07-01T12:00:00Z`],
      ['since has a month after December', `${riskUrl}?since=2026-13-01`],
      ['changesOnly is not a boolean', `${riskUrl}?changesOnly=maybe`],
      ['there is an unknown parameter', `${riskUrl}?foo=bar`]
    ])('returns 400 problem when %s', async (_, url) => {
      const response = await server.inject({ method: 'GET', url })

      expect(response.statusCode).toBe(400)
      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE)
      expect(findLatestAssessment).not.toHaveBeenCalled()
    })
  })
})
