/**
 * Map a stored risk assessment to the API `RiskAssessment` shape.
 * @param {object} assessment - `risk_assessments` document
 * @returns {object} The API risk assessment
 */
export function toRiskAssessment(assessment) {
  return {
    status: assessment.status,
    previousStatus: assessment.previous_status,
    levelChange: assessment.level_change,
    source: assessment.source,
    dateReported: assessment.date_reported.toISOString()
  }
}

/**
 * Map a stored disease to the API `Disease` shape.
 * @param {{ code: string, name: string }} disease - `disease` from Mongo
 * @returns {{ code: string, name: string }} The API disease
 */
export function toDisease({ code, name }) {
  return { code, name }
}

/**
 * Map a risk's latest assessment to the API `RiskSummary` shape.
 * @param {object} latest - The risk's latest `risk_assessments` document
 * @returns {object} The API risk summary
 */
export function toRiskSummary(latest) {
  return {
    id: latest.risk_id,
    disease: toDisease(latest.disease),
    ...(latest.strain && { strain: latest.strain }),
    risk: toRiskAssessment(latest)
  }
}

/**
 * Map a risk's assessments to the API `RiskDetail` shape.
 * @param {object} latest - The risk's latest `risk_assessments` document
 * @param {object[]} others - The risk's other assessments, newest first
 * @returns {object} The API risk detail
 */
export function toRiskDetail(latest, others) {
  return {
    ...toRiskSummary(latest),
    riskHistory: others.map(toRiskAssessment)
  }
}
