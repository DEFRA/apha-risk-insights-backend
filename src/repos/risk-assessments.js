import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'

const NEWEST_FIRST = { sequence: -1 }
const LEVEL_CHANGED = ['deteriorating', 'improving']

function riskAssessments() {
  return getDb().collection(RISK_ASSESSMENTS_COLLECTION)
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Build a filter that matches a case-insensitive substring of the disease
 * code or disease name.
 * @param {string} q - Search text
 * @returns {object} Mongo filter
 */
function diseaseSearchFilter(q) {
  const pattern = { $regex: escapeRegex(q), $options: 'i' }
  return { $or: [{ 'disease.code': pattern }, { 'disease.name': pattern }] }
}

/**
 * Build a Mongo filter from the list risks parameters that identify a risk.
 * Disease and strain never change within a risk, so this can run on every
 * assessment before grouping. All filters are combined using AND.
 * @param {object} filters - Validated query parameters
 * @returns {object} Mongo filter
 */
export function buildIdentityFilter({ diseaseCode, strain, q }) {
  return {
    ...(diseaseCode && { 'disease.code': diseaseCode }),
    ...(strain && { strain }),
    ...(q && diseaseSearchFilter(q))
  }
}

/**
 * Build a Mongo filter from the list risks parameters about the level. These
 * apply to a risk's latest assessment only, so run it after grouping. All
 * filters are combined using AND.
 * @param {object} filters - Validated query parameters
 * @returns {object} Mongo filter
 */
export function buildLevelFilter({ status, levelChange, source }) {
  return {
    ...(status && { status }),
    ...(levelChange && { level_change: levelChange }),
    ...(source && { source })
  }
}

/**
 * Find a page of risks, each as its latest assessment, ordered by disease
 * code then risk ID.
 * @param {object} filters - Validated query parameters
 * @param {{ page: number, pageSize: number }} paging - Page to return
 * @returns {Promise<{ documents: object[], totalItems: number }>} Latest assessments and the number of matching risks
 */
export async function findRisks(filters, { page, pageSize }) {
  const [{ documents, total }] = await riskAssessments()
    .aggregate([
      { $match: buildIdentityFilter(filters) },
      { $sort: { risk_id: 1, ...NEWEST_FIRST } },
      { $group: { _id: '$risk_id', latest: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$latest' } },
      { $match: buildLevelFilter(filters) },
      { $sort: { 'disease.code': 1, risk_id: 1 } },
      {
        $facet: {
          documents: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
          total: [{ $count: 'n' }]
        }
      }
    ])
    .toArray()

  return { documents, totalItems: total[0]?.n ?? 0 }
}

/**
 * Find the latest assessment of a risk.
 * @param {string} riskId - Risk ID
 * @returns {Promise<object|null>} The assessment, or null when the risk does not exist
 */
export function findLatestAssessment(riskId) {
  return riskAssessments().findOne({ risk_id: riskId }, { sort: NEWEST_FIRST })
}

/**
 * Find a risk's assessments dated on or after a date, up to and including
 * `latest`, and the level the risk had at that date. Stopping both at `latest`
 * keeps them consistent with it when another assessment is recorded between
 * the reads.
 * @param {{ risk_id: string, sequence: number }} latest - The risk's latest assessment
 * @param {Date} since - Start of the window
 * @param {{ changesOnly: boolean }} options - With `changesOnly`, return only
 *   assessments that changed the level. It never filters `levelAtStart`
 * @returns {Promise<{ assessments: object[], levelAtStart: object|null }>}
 *   Assessments in the window, newest first, and the newest one before it
 */
export async function findAssessmentsSince(latest, since, { changesOnly }) {
  const riskId = latest.risk_id
  const [assessments, levelAtStart] = await Promise.all([
    riskAssessments()
      .find({
        risk_id: riskId,
        sequence: { $lte: latest.sequence },
        date_reported: { $gte: since },
        ...(changesOnly && { level_change: { $in: LEVEL_CHANGED } })
      })
      .sort(NEWEST_FIRST)
      .toArray(),
    riskAssessments().findOne(
      {
        risk_id: riskId,
        sequence: { $lte: latest.sequence },
        date_reported: { $lt: since }
      },
      { sort: NEWEST_FIRST }
    )
  ])

  return { assessments, levelAtStart }
}

/**
 * Find the distinct diseases that have risks, ordered by code.
 * @param {string} [q] - Optional case-insensitive search text
 * @returns {Promise<{ code: string, name: string }[]>} Distinct diseases
 */
export function findDiseases(q) {
  return riskAssessments()
    .aggregate([
      { $match: q ? diseaseSearchFilter(q) : {} },
      { $group: { _id: { code: '$disease.code', name: '$disease.name' } } },
      { $replaceRoot: { newRoot: '$_id' } },
      { $sort: { code: 1 } }
    ])
    .toArray()
}

/**
 * Find a disease that has risks.
 * @param {string} diseaseCode - Disease code
 * @returns {Promise<{ code: string, name: string }|null>} The disease, or null when not found
 */
export async function findDiseaseByCode(diseaseCode) {
  const doc = await riskAssessments().findOne(
    { 'disease.code': diseaseCode },
    { projection: { _id: 0, disease: 1 } }
  )
  return doc?.disease ?? null
}
