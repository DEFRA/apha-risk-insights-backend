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
      expect(toRiskAssessment(getRiskAssessment('HPAI'))).toEqual({
        status: 'low',
        previousStatus: 'high',
        levelChange: 'improving',
        source: 'APHA outbreak assessment',
        dateReported: '2026-11-20T00:00:00.000Z'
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

    test('does not include risk history', () => {
      expect(toRiskSummary(getRiskAssessment('FMD'))).not.toHaveProperty(
        'riskHistory'
      )
    })
  })

  describe('toRiskDetail', () => {
    test('maps the other assessments to risk history, in the order given', () => {
      const [latest, ...others] = getRiskAssessmentsFor('HPAI')

      expect(toRiskDetail(latest, others)).toEqual({
        ...toRiskSummary(latest),
        riskHistory: [
          expect.objectContaining({ dateReported: '2026-09-01T00:00:00.000Z' }),
          expect.objectContaining({ dateReported: '2026-06-01T00:00:00.000Z' })
        ]
      })
    })

    test('returns an empty history when there are no past assessments', () => {
      const [latest, ...others] = getRiskAssessmentsFor('AHS')

      expect(toRiskDetail(latest, others).riskHistory).toEqual([])
    })
  })
})
