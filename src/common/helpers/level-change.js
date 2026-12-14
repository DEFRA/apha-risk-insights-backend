import { RISK_STATUSES } from '#/constants/disease-risk-values.js'

/**
 * Derive how the level moved from the assessment before.
 * @param {string|null} previous - Status of the assessment before, if any
 * @param {string} status - Status of this assessment
 * @returns {string} The level change
 */
export function toLevelChange(previous, status) {
  if (previous === null) {
    return 'undetermined'
  }
  const change = RISK_STATUSES.indexOf(status) - RISK_STATUSES.indexOf(previous)
  if (change === 0) {
    return 'no change'
  }
  return change > 0 ? 'deteriorating' : 'improving'
}
