import { Double, ObjectId } from 'mongodb'

import { applyCollectionValidators, ensureIndexes } from '#/data/collections.js'
import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { clearCollections } from '../../helpers/mongo.js'
import {
  getRiskAssessment,
  getRiskAssessments
} from '../../mocks/risk-assessments.js'

const DOCUMENT_FAILED_VALIDATION = 121
const DUPLICATE_KEY = 11000

/**
 * Return a valid document with the given mutation applied.
 * @param {(doc: object) => void} mutate - Mutates the document in place
 * @returns {object} The mutated document
 */
function buildRiskAssessment(mutate) {
  const doc = getRiskAssessment()
  mutate(doc)
  return doc
}

describe('risk_assessments $jsonSchema validator', () => {
  let collection

  beforeAll(async () => {
    const db = getDb()
    await applyCollectionValidators(db)
    await ensureIndexes(db)
    collection = db.collection(RISK_ASSESSMENTS_COLLECTION)
  })

  beforeEach(async () => {
    await clearCollections()
  })

  afterEach(async () => {
    await clearCollections()
  })

  describe('accepts', () => {
    test('every mock document', async () => {
      const docs = getRiskAssessments()

      await collection.insertMany(docs)

      const stored = await collection.find().sort({ _id: 1 }).toArray()
      const expected = [...docs].sort((a, b) => a._id.localeCompare(b._id))
      expect(stored).toEqual(expected)
    })

    test.each([
      ['no strain', (doc) => delete doc.strain],
      ['a null previous_status', (doc) => (doc.previous_status = null)],
      ['an upper case UUID', (doc) => (doc._id = doc._id.toUpperCase())]
    ])('a document with %s', async (_, mutate) => {
      const doc = buildRiskAssessment(mutate)

      await expect(collection.insertOne(doc)).resolves.toMatchObject({
        acknowledged: true
      })
    })
  })

  describe('rejects', () => {
    test.each([
      ['_id is an ObjectId', (doc) => (doc._id = new ObjectId())],
      ['_id is not a UUID', (doc) => (doc._id = 'not-a-uuid')],
      ['risk_id is missing', (doc) => delete doc.risk_id],
      ['risk_id is not a UUID', (doc) => (doc.risk_id = 'HPAI|H5N1')],
      ['sequence is missing', (doc) => delete doc.sequence],
      ['sequence is 0', (doc) => (doc.sequence = 0)],
      ['sequence is a double', (doc) => (doc.sequence = new Double(2))],
      ['sequence is a string', (doc) => (doc.sequence = '2')],
      ['there is an unknown top-level field', (doc) => (doc.extra = 'x')],
      ['disease is missing', (doc) => delete doc.disease],
      ['disease code is unknown', (doc) => (doc.disease.code = 'XYZ')],
      ['disease name is missing', (doc) => delete doc.disease.name],
      [
        'disease code and name do not match',
        (doc) => (doc.disease.name = 'Bluetongue')
      ],
      ['disease has an unknown field', (doc) => (doc.disease.extra = 'x')],
      ['strain is empty', (doc) => (doc.strain = '')],
      ['strain is null', (doc) => (doc.strain = null)],
      ['status is unknown', (doc) => (doc.status = 'extreme')],
      ['status is missing', (doc) => delete doc.status],
      ['previous_status is unknown', (doc) => (doc.previous_status = 'x')],
      ['previous_status is missing', (doc) => delete doc.previous_status],
      ['level_change is unknown', (doc) => (doc.level_change = 'worse')],
      ['reason is missing', (doc) => delete doc.reason],
      ['reason is empty', (doc) => (doc.reason = '')],
      ['source is missing', (doc) => delete doc.source],
      ['source is empty', (doc) => (doc.source = '')],
      [
        'date_reported is a string',
        (doc) => (doc.date_reported = '2026-10-01')
      ],
      ['recorded_at is missing', (doc) => delete doc.recorded_at],
      ['recorded_by is missing', (doc) => delete doc.recorded_by],
      ['recorded_by is empty', (doc) => (doc.recorded_by = '')]
    ])('a document where %s', async (_, mutate) => {
      const doc = buildRiskAssessment(mutate)

      await expect(collection.insertOne(doc)).rejects.toMatchObject({
        name: 'MongoServerError',
        code: DOCUMENT_FAILED_VALIDATION
      })
      expect(await collection.countDocuments()).toBe(0)
    })

    test('an update that makes a stored document invalid', async () => {
      const doc = getRiskAssessment()
      await collection.insertOne(doc)

      const update = collection.updateOne(
        { _id: doc._id },
        { $set: { status: 'extreme' } }
      )

      await expect(update).rejects.toMatchObject({
        name: 'MongoServerError',
        code: DOCUMENT_FAILED_VALIDATION
      })
      expect(await collection.findOne({ _id: doc._id })).toEqual(doc)
    })

    test('a second assessment with the same risk_id and sequence', async () => {
      const doc = getRiskAssessment()
      await collection.insertOne(doc)

      const duplicate = { ...doc, _id: crypto.randomUUID() }

      await expect(collection.insertOne(duplicate)).rejects.toMatchObject({
        name: 'MongoServerError',
        code: DUPLICATE_KEY
      })
      expect(await collection.countDocuments()).toBe(1)
    })
  })
})
