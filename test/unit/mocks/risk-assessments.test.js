import { toRiskId } from '#/data/risk-id.js'
import { getRiskAssessments } from '../../mocks/risk-assessments.js'

// The fixtures are Extended JSON for the mongosh dev seed, so they hold
// risk_id values rather than computing them. Check those values here.
describe('risk_assessments mocks', () => {
  test.each(getRiskAssessments().map((doc) => [doc._id, doc]))(
    '%s has the risk_id toRiskId derives',
    (_, { disease, strain, risk_id: riskId }) => {
      expect(riskId).toBe(toRiskId({ code: disease.code, strain }))
    }
  )

  test('numbers each risk from 1 with no gaps', () => {
    const byRisk = Object.groupBy(getRiskAssessments(), (doc) => doc.risk_id)

    for (const docs of Object.values(byRisk)) {
      expect(docs.map(({ sequence }) => sequence)).toEqual(
        docs.map((_, i) => i + 1)
      )
    }
  })
})
