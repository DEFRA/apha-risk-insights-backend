import { toRiskId } from '#/data/risk-id.js'
import {
  toDisease,
  toRiskAssessment,
  toRiskDetail,
  toRiskSummary
} from '#/mappers/disease-risks.js'
import {
  getRiskAssessment,
  getRiskAssessmentsFor
} from '../../mocks/risk-assessments.js'

describe('disease risk mappers', () => {
  describe('toRiskAssessment', () => {
    test('maps a stored assessment to the API shape', () => {
      const assessment = getRiskAssessment('HPAI')

      expect(toRiskAssessment(assessment)).toEqual({
        id: assessment._id,
        sequence: 3,
        status: 'low',
        previousStatus: 'high',
        levelChange: 'improving',
        reason: 'No new cases in wild birds for six weeks',
        source: 'APHA outbreak assessment',
        dateReported: '2026-11-20T00:00:00.000Z',
        recordedAt: '2026-11-20T10:30:00.000Z',
        recordedBy: 'mock-user'
      })
    })

    test('keeps a null previous status', () => {
      expect(
        toRiskAssessment(getRiskAssessment('AHS')).previousStatus
      ).toBeNull()
    })
  })

  describe('toDisease', () => {
    test('returns only the code and name', () => {
      expect(
        toDisease({ code: 'ASF', name: 'African Swine Fever', extra: true })
      ).toEqual({ code: 'ASF', name: 'African Swine Fever' })
    })
  })

  describe('toRiskSummary', () => {
    test('maps the latest assessment of a risk with a strain', () => {
      const latest = getRiskAssessment('HPAI')

      expect(toRiskSummary(latest)).toEqual({
        id: toRiskId({ code: 'HPAI', strain: 'H5N1' }),
        disease: { code: 'HPAI', name: 'Highly Pathogenic Avian Influenza' },
        strain: 'H5N1',
        risk: toRiskAssessment(latest)
      })
    })

    test('omits strain when the risk has none', () => {
      expect(toRiskSummary(getRiskAssessment('FMD'))).not.toHaveProperty(
        'strain'
      )
    })

    test('does not include assessments or levelAtStart', () => {
      const summary = toRiskSummary(getRiskAssessment('FMD'))

      expect(summary).not.toHaveProperty('assessments')
      expect(summary).not.toHaveProperty('levelAtStart')
    })
  })

  describe('toRiskDetail', () => {
    test('is the summary alone when there is no history', () => {
      const latest = getRiskAssessment('HPAI')

      expect(toRiskDetail(latest)).toEqual(toRiskSummary(latest))
    })

    test('maps the assessments in the order given, and the level at the start', () => {
      const [latest, rise, first] = getRiskAssessmentsFor('HPAI')

      expect(
        toRiskDetail(latest, {
          assessments: [latest, rise],
          levelAtStart: first
        })
      ).toEqual({
        ...toRiskSummary(latest),
        assessments: [toRiskAssessment(latest), toRiskAssessment(rise)],
        levelAtStart: toRiskAssessment(first)
      })
    })

    test('keeps an empty window and a null level at the start', () => {
      const latest = getRiskAssessment('AHS')

      expect(
        toRiskDetail(latest, { assessments: [], levelAtStart: null })
      ).toMatchObject({ assessments: [], levelAtStart: null })
    })
  })
})
