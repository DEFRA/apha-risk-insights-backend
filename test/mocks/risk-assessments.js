import { BSON } from 'mongodb'

import riskAssessmentsJson from './risk-assessments.json' with { type: 'json' }

/**
 * Valid `risk_assessments` documents: a short history for each of the five
 * known diseases, with HPAI and BTV carrying a strain. This is dummy data, not
 * real risk assessments.
 *
 * `risk-assessments.json` holds the documents under `documents`, next to a
 * `_comment` that marks them as dummy data. They are Extended JSON so the dev
 * seed script (`synthetic-data/mocks/seed-dev.sh`) can load the same data.
 * @returns {object[]} Fresh copies, oldest first within each risk, safe to mutate
 */
export function getRiskAssessments() {
  return BSON.EJSON.deserialize(riskAssessmentsJson.documents)
}

/**
 * Every assessment of one disease's risk, newest first.
 * @param {string} code - Disease code
 * @returns {object[]} Fresh copies, safe to mutate
 */
export function getRiskAssessmentsFor(code) {
  return getRiskAssessments()
    .filter(({ disease }) => disease.code === code)
    .sort((a, b) => b.sequence - a.sequence)
}

/**
 * The latest assessment of one disease's risk. Defaults to HPAI, which
 * exercises every schema field including the optional strain.
 * @param {string} [code='HPAI'] - Disease code
 * @returns {object} A fresh copy of the latest assessment
 */
export function getRiskAssessment(code = 'HPAI') {
  return getRiskAssessmentsFor(code)[0]
}
