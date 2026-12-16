import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BSON, ObjectId } from 'mongodb'

import { applyCollectionValidators, ensureIndexes } from '#/data/collections.js'
import {
  RISK_ASSESSMENTS_COLLECTION,
  WAHIS_OUTBREAKS_COLLECTION
} from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { toRiskId } from '#/data/risk-id.js'
import { buildDataset } from '../../../synthetic-data/generate.js'
import { run, runOrFail } from '../../../synthetic-data/lib/load-mongo.cjs'
import { getRiskAssessment } from '../../mocks/risk-assessments.js'
import { getWahisOutbreak } from '../../mocks/wahis-outbreak.js'

const SYNTHETIC_DIR = new URL('../../../synthetic-data/', import.meta.url)
  .pathname
const RISK_ASSESSMENTS_FILE = 'data/mongo/risk_assessments.json'
const WAHIS_OUTBREAKS_FILE = 'data/mongo/wahis_outbreaks.json'
const FIRST_SYNTHETIC_OUTBREAK = 9_100_001
const WAHIS_FIXTURE_SIZE = 3

// Built in memory, like the generator's own test
const { files } = await buildDataset({ wahisFrom: '/nonexistent' })

/** A synthetic WAHIS outbreak, marked the way apha-insights-ingestion marks them */
function syntheticOutbreak(index) {
  const outbreak = getWahisOutbreak()
  const outbreakId = FIRST_SYNTHETIC_OUTBREAK + index
  return {
    ...outbreak,
    _id: new ObjectId(outbreakId.toString(16).padStart(24, '0')),
    source: {
      ...outbreak.source,
      outbreakId,
      eventId: FIRST_SYNTHETIC_OUTBREAK,
      reportId: outbreakId,
      createdByReportId: outbreakId,
      lastUpdateReportId: outbreakId,
      oieReference: `ob_${outbreakId}`,
      nationalReference: `SYNTHETIC-${outbreakId}`
    },
    raw: {
      ...outbreak.raw,
      description: `SYNTHETIC DATA ${outbreak.raw.description}`
    }
  }
}

const SYNTHETIC_ASSESSMENTS = JSON.parse(files.get(RISK_ASSESSMENTS_FILE))
  .documents.length

/**
 * A real assessment of a risk the generator does not make. A real assessment
 * of a synthetic risk would collide with it on { risk_id, sequence }.
 */
function realAssessment() {
  const assessment = getRiskAssessment('HPAI')
  const strain = 'H7N9'
  return {
    ...assessment,
    strain,
    risk_id: toRiskId({ code: 'HPAI', strain })
  }
}

const syntheticOutbreaks = () =>
  Array.from({ length: WAHIS_FIXTURE_SIZE }, (_, i) => syntheticOutbreak(i))

/** A real outbreak whose id happens to fall in the synthetic range */
function realOutbreakInSyntheticRange() {
  const outbreak = getWahisOutbreak()
  return {
    ...outbreak,
    source: { ...outbreak.source, outbreakId: 9_500_000 }
  }
}

describe('synthetic data loader', () => {
  let db
  let dir
  let riskAssessments
  let wahisOutbreaks
  const log = vi.fn()

  const writeDocuments = (file, documents) =>
    writeFile(
      join(dir, file),
      JSON.stringify({ documents: BSON.EJSON.serialize(documents) })
    )

  const load = (options = {}) =>
    run({
      dir,
      getDatabase: () => db,
      parseEjson: (text) => BSON.EJSON.parse(text),
      log,
      ...options
    })

  const snapshot = async () => ({
    riskAssessments: await riskAssessments.find().sort({ _id: 1 }).toArray(),
    wahisOutbreaks: await wahisOutbreaks.find().sort({ _id: 1 }).toArray()
  })

  beforeAll(async () => {
    db = getDb()
    riskAssessments = db.collection(RISK_ASSESSMENTS_COLLECTION)
    wahisOutbreaks = db.collection(WAHIS_OUTBREAKS_COLLECTION)
  })

  beforeEach(async () => {
    await applyCollectionValidators(db)
    await ensureIndexes(db)
    await riskAssessments.deleteMany({})
    await wahisOutbreaks.deleteMany({})

    // The committed dataset definitions, with fixture data beside them
    dir = await mkdtemp(join(tmpdir(), 'synthetic-load-'))
    await copyFile(
      join(SYNTHETIC_DIR, 'datasets.json'),
      join(dir, 'datasets.json')
    )
    await mkdir(join(dir, 'data/mongo'), { recursive: true })
    await writeFile(
      join(dir, RISK_ASSESSMENTS_FILE),
      files.get(RISK_ASSESSMENTS_FILE)
    )
    await writeDocuments(WAHIS_OUTBREAKS_FILE, syntheticOutbreaks())
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
    await riskAssessments.deleteMany({})
    await wahisOutbreaks.deleteMany({})
  })

  test('seeding loads every dataset', async () => {
    await load()

    expect(await riskAssessments.countDocuments()).toBe(SYNTHETIC_ASSESSMENTS)
    expect(await wahisOutbreaks.countDocuments()).toBe(WAHIS_FIXTURE_SIZE)
  })

  test('seeding again replaces the synthetic documents', async () => {
    await load()
    await load()

    expect(await riskAssessments.countDocuments()).toBe(SYNTHETIC_ASSESSMENTS)
    expect(await wahisOutbreaks.countDocuments()).toBe(WAHIS_FIXTURE_SIZE)
  })

  test('seeding and clearing leave real documents alone', async () => {
    const real = realAssessment()
    const realOutbreak = realOutbreakInSyntheticRange()
    await riskAssessments.insertOne(real)
    await wahisOutbreaks.insertOne(realOutbreak)

    await load()
    await load({ mode: 'clear' })

    expect(await snapshot()).toEqual({
      riskAssessments: [real],
      wahisOutbreaks: [realOutbreak]
    })
  })

  test('only seeds the named dataset', async () => {
    await load({ only: 'risk-assessments' })

    expect(await riskAssessments.countDocuments()).toBe(SYNTHETIC_ASSESSMENTS)
    expect(await wahisOutbreaks.countDocuments()).toBe(0)
  })

  test('a dataset that was not generated is skipped when it is optional', async () => {
    await rm(join(dir, WAHIS_OUTBREAKS_FILE))

    await load()

    expect(await riskAssessments.countDocuments()).toBe(SYNTHETIC_ASSESSMENTS)
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('not generated, skipped')
    )
  })

  test('a missing data file changes nothing', async () => {
    await load()
    const before = await snapshot()
    await rm(join(dir, RISK_ASSESSMENTS_FILE))

    await expect(load()).rejects.toThrow('Nothing was changed')
    expect(await snapshot()).toEqual(before)
  })

  test('a collection without a validator changes nothing', async () => {
    await load()
    const before = await snapshot()
    await db.command({ collMod: WAHIS_OUTBREAKS_COLLECTION, validator: {} })

    await expect(load()).rejects.toThrow('has no validator')
    expect(await snapshot()).toEqual(before)
  })

  test('a document the validator rejects puts the previous documents back', async () => {
    await load()
    const before = await snapshot()
    const invalid = syntheticOutbreaks()
    delete invalid[1].dates
    await writeDocuments(WAHIS_OUTBREAKS_FILE, invalid)

    await expect(load()).rejects.toThrow('previous documents were put back')
    expect(await snapshot()).toEqual(before)
  })

  test('a document the synthetic filter would not find is not loaded', async () => {
    await load()
    const before = await snapshot()
    const unmarked = syntheticOutbreaks()
    unmarked[2].source.nationalReference = '2026-001657'
    await writeDocuments(WAHIS_OUTBREAKS_FILE, unmarked)

    await expect(load()).rejects.toThrow('syntheticFilter does not match')
    expect(await snapshot()).toEqual(before)
  })

  test('the dataset definitions must give every dataset a filter', async () => {
    await writeFile(
      join(dir, 'datasets.json'),
      JSON.stringify({
        datasets: [{ name: 'risk-assessments', syntheticFilter: {} }]
      })
    )

    await expect(load({ mode: 'clear' })).rejects.toThrow(
      'has no syntheticFilter'
    )
  })

  test('clearing ignores filters in a generated manifest', async () => {
    await load()
    const real = realAssessment()
    await riskAssessments.insertOne(real)
    await writeFile(
      join(dir, 'manifest.json'),
      JSON.stringify({
        synthetic: true,
        datasets: [{ name: 'risk-assessments', syntheticFilter: {} }]
      })
    )

    await load({ mode: 'clear' })

    expect(await riskAssessments.find().toArray()).toEqual([real])
  })
})

describe('runOrFail', () => {
  test('hands an error to onError instead of rejecting', async () => {
    const onError = vi.fn()

    await runOrFail({ dir: SYNTHETIC_DIR, mode: 'unknown' }, onError)

    expect(onError).toHaveBeenCalledWith(
      new Error('mode must be seed or clear, not unknown')
    )
  })
})
