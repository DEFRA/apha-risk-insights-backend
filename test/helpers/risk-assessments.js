import { randomUUID } from 'node:crypto'

import { RISK_STATUSES } from '#/constants/disease-risk-values.js'
import { toRiskId } from '#/data/risk-id.js'

const DISEASE_NAMES = {
  FMD: 'Foot and Mouth Disease',
  ASF: 'African Swine Fever',
  HPAI: 'Highly Pathogenic Avian Influenza',
  AHS: 'African Horse Sickness',
  BTV: 'Bluetongue'
}

function levelChange(previous, status) {
  if (previous === null) {
    return 'undetermined'
  }
  const change = RISK_STATUSES.indexOf(status) - RISK_STATUSES.indexOf(previous)
  return ['improving', 'no change', 'deteriorating'][Math.sign(change) + 1]
}

/**
 * Build a consistent history of `risk_assessments` documents for one risk.
 * @param {{ code: string, strain?: string }} risk - Disease code and optional strain
 * @param {[string, string][]} entries - `[dateReported, status]` pairs, oldest first
 * @returns {object[]} Documents, oldest first, with `sequence` from 1
 */
export function buildRiskAssessments({ code, strain }, entries) {
  return entries.map(([date, status], index) => {
    const previous = index === 0 ? null : entries[index - 1][1]
    return {
      _id: randomUUID(),
      risk_id: toRiskId({ code, strain }),
      sequence: index + 1,
      disease: { code, name: DISEASE_NAMES[code] },
      ...(strain && { strain }),
      status,
      previous_status: previous,
      level_change: levelChange(previous, status),
      reason: `Reason ${index + 1}`,
      source: 'Test',
      date_reported: new Date(`${date}T00:00:00.000Z`),
      recorded_at: new Date(`${date}T12:00:00.000Z`),
      recorded_by: 'test-user'
    }
  })
}
