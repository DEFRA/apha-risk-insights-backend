/**
 * Map a stored risk assessment to the API `RiskAssessment` shape.
 * @param {object} assessment - `risk_assessments` document
 * @returns {object} The API risk assessment
 */
export function toRiskAssessment(assessment) {
  return {
    id: assessment._id,
    sequence: assessment.sequence,
    status: assessment.status,
    previousStatus: assessment.previous_status,
    levelChange: assessment.level_change,
    reason: assessment.reason,
    source: assessment.source,
    dateReported: assessment.date_reported.toISOString(),
    recordedAt: assessment.recorded_at.toISOString(),
    recordedBy: assessment.recorded_by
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
 * Map a risk to the API `RiskDetail` shape. `assessments` and `levelAtStart`
 * are included only when `since` was given.
 * @param {object} latest - The risk's latest `risk_assessments` document
 * @param {{ assessments: object[], levelAtStart: object|null }} [history] -
 *   Assessments in the window, newest first, and the newest one before it
 * @returns {object} The API risk detail
 */
export function toRiskDetail(latest, history) {
  const summary = toRiskSummary(latest)
  if (!history) {
    return summary
  }

  const { assessments, levelAtStart } = history
  return {
    ...summary,
    assessments: assessments.map(toRiskAssessment),
    levelAtStart: levelAtStart ? toRiskAssessment(levelAtStart) : null
  }
}
