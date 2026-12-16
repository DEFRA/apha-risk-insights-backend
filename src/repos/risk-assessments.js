import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'

const NEWEST_FIRST = { sequence: -1 }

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
 * Find every assessment of a risk.
 * @param {string} riskId - Risk ID
 * @returns {Promise<object[]>} Assessments, newest first; empty when the risk does not exist
 */
export function findAssessments(riskId) {
  return riskAssessments()
    .find({ risk_id: riskId })
    .sort(NEWEST_FIRST)
    .toArray()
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
