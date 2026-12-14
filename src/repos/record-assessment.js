import Boom from '@hapi/boom'

import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { toLevelChange } from '#/common/helpers/level-change.js'
import { DISEASE_NAMES } from '#/constants/disease-risk-values.js'
import { getDb } from '#/data/db.js'
import { toRiskId } from '#/data/risk-id.js'
import { findLatestAssessment } from '#/repos/risk-assessments.js'

const DUPLICATE_KEY = 11000

/**
 * Throw if the assessment cannot be recorded on top of `latest`.
 * @param {string} riskId - Risk ID
 * @param {object|null} latest - The risk's latest assessment, if any
 * @param {{ dateReported: Date, expectedSequence?: number }} request - What the caller sent
 */
function checkCanRecord(riskId, latest, { dateReported, expectedSequence }) {
  const isUpdate = expectedSequence !== undefined

  if (isUpdate && !latest) {
    throw Boom.notFound(`Risk ${riskId} not found`)
  }
  if (isUpdate && latest.sequence !== expectedSequence) {
    throw Boom.conflict(
      `The latest assessment of risk ${riskId} is ${latest.sequence}, not ${expectedSequence}. It changed after it was reviewed; reload it and try again.`
    )
  }
  if (!isUpdate && latest) {
    throw Boom.conflict(`Risk ${riskId} already exists`)
  }
  if (latest && dateReported < latest.date_reported) {
    throw Boom.conflict(
      `dateReported must not be before ${latest.date_reported.toISOString()}, the date of the latest assessment of risk ${riskId}`
    )
  }
}

/**
 * The ID, disease and strain of a risk created by `assessment`.
 * @param {{ disease: { code: string }, strain?: string }} assessment - The first assessment
 * @returns {{ riskId: string, disease: object, strain?: string }} The new risk's identity
 */
function newRiskIdentity({ disease, strain }) {
  return {
    riskId: toRiskId({ code: disease.code, strain }),
    disease: { code: disease.code, name: DISEASE_NAMES[disease.code] },
    strain
  }
}

/**
 * Record a new assessment of a risk. Creates the risk when `expectedSequence`
 * is undefined, with an ID derived from its disease and strain. Otherwise adds
 * to the risk `riskId`, keeping its disease and strain, only if its latest
 * assessment is still `expectedSequence`. A concurrent write that takes the
 * same `sequence` is a conflict, and is not retried.
 * @param {object} assessment - `status`, `reason`, `source`, `dateReported`
 *   and `recordedBy`, and when creating a risk, `disease` ({ code }) and
 *   optional `strain`
 * @param {{ riskId?: string, expectedSequence?: number }} [precondition] -
 *   The risk and the `sequence` the caller reviewed; both required when
 *   updating a risk
 * @returns {Promise<object>} The stored document
 * @throws {import('@hapi/boom').Boom} 404 when updating an unknown risk, and
 *   409 when the risk exists, has changed, or the date is too early
 */
export async function recordAssessment(assessment, precondition = {}) {
  const { expectedSequence } = precondition
  const { status, reason, source, dateReported, recordedBy } = assessment
  const newRisk =
    expectedSequence === undefined ? newRiskIdentity(assessment) : null
  const riskId = newRisk?.riskId ?? precondition.riskId
  const latest = await findLatestAssessment(riskId)

  checkCanRecord(riskId, latest, { dateReported, expectedSequence })

  // Past the check, only an update has a latest assessment
  const { disease, strain } = latest ?? newRisk
  const previousStatus = latest?.status ?? null
  const doc = {
    _id: crypto.randomUUID(),
    risk_id: riskId,
    sequence: (latest?.sequence ?? 0) + 1,
    disease,
    ...(strain && { strain }),
    status,
    previous_status: previousStatus,
    level_change: toLevelChange(previousStatus, status),
    reason,
    source,
    date_reported: dateReported,
    recorded_at: new Date(),
    recorded_by: recordedBy
  }

  try {
    await getDb().collection(RISK_ASSESSMENTS_COLLECTION).insertOne(doc)
  } catch (error) {
    if (error.code === DUPLICATE_KEY) {
      throw Boom.conflict(
        `Another assessment of risk ${riskId} was recorded at the same time; reload it and try again.`
      )
    }
    throw error
  }

  return doc
}
