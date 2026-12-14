import riskAssessmentsValidator from './schemas/risk-assessments.schema.json' with { type: 'json' }
import wahisOutbreakValidator from './schemas/wahis-outbreak.schema.json' with { type: 'json' }
import {
  RISK_ASSESSMENTS_COLLECTION,
  WAHIS_OUTBREAKS_COLLECTION
} from '#/constants/collections.js'

const NAMESPACE_EXISTS = 48

// Reject invalid inserts and updates outright, including updates to documents
// that were stored before the validator existed
const VALIDATION_OPTIONS = {
  validationLevel: 'strict',
  validationAction: 'error'
}

const VALIDATED_COLLECTIONS = [
  { name: RISK_ASSESSMENTS_COLLECTION, validator: riskAssessmentsValidator },
  { name: WAHIS_OUTBREAKS_COLLECTION, validator: wahisOutbreakValidator }
]

/**
 * Create each validated collection with its `$jsonSchema` validator, or update
 * the validator on a collection that already exists. Safe to run on every
 * start up, and by more than one instance at once.
 *
 * `collMod` does not re-check documents already stored. Writers must clear a
 * collection with `deleteMany({})`, not `drop()`, which removes the validator.
 * @param {import('mongodb').Db} db - Connected database
 * @returns {Promise<void>}
 */
export async function applyCollectionValidators(db) {
  for (const { name, validator } of VALIDATED_COLLECTIONS) {
    try {
      await db.createCollection(name, { validator, ...VALIDATION_OPTIONS })
    } catch (e) {
      if (e.code !== NAMESPACE_EXISTS) {
        throw e
      }
      await db.command({ collMod: name, validator, ...VALIDATION_OPTIONS })
    }
  }
}

/**
 * Create the indexes the service relies on. Safe to run on every start up.
 *
 * The unique `{ risk_id, sequence }` index on `risk_assessments` serves the
 * latest assessment of each risk and its history, and stops two writers
 * recording the same `sequence` for a risk.
 * @param {import('mongodb').Db} db - Connected database
 * @returns {Promise<void>}
 */
export async function ensureIndexes(db) {
  await db
    .collection(RISK_ASSESSMENTS_COLLECTION)
    .createIndexes([{ key: { risk_id: 1, sequence: -1 }, unique: true }])
  await db
    .collection(WAHIS_OUTBREAKS_COLLECTION)
    .createIndexes([{ key: { 'source.outbreakId': 1 }, unique: true }])
}
