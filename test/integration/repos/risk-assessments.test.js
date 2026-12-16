import { applyCollectionValidators, ensureIndexes } from '#/data/collections.js'
import { RISK_ASSESSMENTS_COLLECTION } from '#/constants/collections.js'
import { getDb } from '#/data/db.js'
import { toRiskId } from '#/data/risk-id.js'
import {
  findAssessmentsSince,
  findDiseaseByCode,
  findLatestAssessment,
  findDiseases,
  findRisks
} from '#/repos/risk-assessments.js'
import { clearCollections } from '../../helpers/mongo.js'
import {
  getRiskAssessments,
  getRiskAssessmentsFor
} from '../../mocks/risk-assessments.js'

const ALL_PAGES = { page: 1, pageSize: 200 }

const codes = ({ documents }) => documents.map(({ disease }) => disease.code)

describe('risk assessments repository against Mongo', () => {
  beforeAll(async () => {
    const db = getDb()
    await applyCollectionValidators(db)
    await ensureIndexes(db)
    await clearCollections()
    await db
      .collection(RISK_ASSESSMENTS_COLLECTION)
      .insertMany(getRiskAssessments())
  })

  afterAll(async () => {
    await clearCollections()
  })

  describe('findRisks', () => {
    test('returns the latest assessment of each risk, ordered by disease code', async () => {
      const result = await findRisks({}, ALL_PAGES)

      expect(result.totalItems).toBe(5)
      expect(codes(result)).toEqual(['AHS', 'ASF', 'BTV', 'FMD', 'HPAI'])
      expect(result.documents).toEqual(
        ['AHS', 'ASF', 'BTV', 'FMD', 'HPAI'].map(
          (code) => getRiskAssessmentsFor(code)[0]
        )
      )
    })

    test('combines filters using AND', async () => {
      const result = await findRisks(
        { status: 'medium', levelChange: 'deteriorating' },
        ALL_PAGES
      )

      expect(codes(result)).toEqual(['BTV', 'FMD'])
    })

    test('filters by disease code and strain', async () => {
      const result = await findRisks(
        { diseaseCode: 'HPAI', strain: 'H5N1' },
        ALL_PAGES
      )

      expect(result.documents.map(({ risk_id: id }) => id)).toEqual([
        toRiskId({ code: 'HPAI', strain: 'H5N1' })
      ])
    })

    test('matches q case-insensitively against code or name', async () => {
      expect(codes(await findRisks({ q: 'SWINE' }, ALL_PAGES))).toEqual(['ASF'])
      expect(codes(await findRisks({ q: 'hpa' }, ALL_PAGES))).toEqual(['HPAI'])
    })

    test('returns the requested page and the total count', async () => {
      const result = await findRisks({}, { page: 2, pageSize: 2 })

      expect(result.totalItems).toBe(5)
      expect(codes(result)).toEqual(['BTV', 'FMD'])
    })

    test('returns no documents and a zero count when nothing matches', async () => {
      expect(await findRisks({ diseaseCode: 'XYZ' }, ALL_PAGES)).toEqual({
        documents: [],
        totalItems: 0
      })
    })

    describe('level filters apply to the latest assessment only', () => {
      // HPAI was high, and is now low
      test('does not match a status the risk had before', async () => {
        expect(codes(await findRisks({ status: 'high' }, ALL_PAGES))).toEqual(
          []
        )
      })

      test('matches the current status', async () => {
        expect(codes(await findRisks({ status: 'low' }, ALL_PAGES))).toEqual([
          'HPAI'
        ])
      })

      // ASF was deteriorating, and its latest is no change
      test('does not match a level change the risk had before', async () => {
        const result = await findRisks(
          { diseaseCode: 'ASF', levelChange: 'deteriorating' },
          ALL_PAGES
        )

        expect(result).toEqual({ documents: [], totalItems: 0 })
      })

      test('matches the current level change', async () => {
        expect(
          codes(await findRisks({ levelChange: 'no change' }, ALL_PAGES))
        ).toEqual(['ASF'])
      })

      test('counts matching risks, not their assessments', async () => {
        const result = await findRisks(
          { levelChange: 'deteriorating' },
          { page: 1, pageSize: 1 }
        )

        // BTV and FMD; FMD has two deteriorating assessments
        expect(result.totalItems).toBe(2)
        expect(codes(result)).toEqual(['BTV'])
      })

      test('matches the source of the latest assessment', async () => {
        const result = await findRisks({ source: 'Other' }, ALL_PAGES)

        expect(result.totalItems).toBe(0)
      })
    })
  })

  describe('findLatestAssessment', () => {
    test('returns the assessment with the highest sequence', async () => {
      const [expected] = getRiskAssessmentsFor('HPAI')

      expect(await findLatestAssessment(expected.risk_id)).toEqual(expected)
    })

    test('returns null for an unknown risk', async () => {
      expect(
        await findLatestAssessment('80d1d0e4-381f-4a68-887b-fd5c5556943d')
      ).toBeNull()
    })
  })

  describe('findAssessmentsSince', () => {
    // HPAI: 2026-06-01 medium, 2026-09-01 high, 2026-11-20 low
    const [latest, rise, first] = getRiskAssessmentsFor('HPAI')
    const since = new Date('2026-07-01T00:00:00.000Z')

    test('returns the assessments on or after since, newest first, and the newest before it', async () => {
      expect(
        await findAssessmentsSince(latest, since, { changesOnly: false })
      ).toEqual({ assessments: [latest, rise], levelAtStart: first })
    })

    test('returns only changes with changesOnly', async () => {
      const { assessments } = await findAssessmentsSince(
        latest,
        new Date('2026-01-01T00:00:00.000Z'),
        { changesOnly: true }
      )

      expect(assessments).toEqual([latest, rise])
    })

    test('leaves out assessments recorded after the latest one it was given', async () => {
      // As if `latest` were recorded between reading `rise` and the history
      expect(
        await findAssessmentsSince(rise, since, { changesOnly: false })
      ).toEqual({ assessments: [rise], levelAtStart: first })
    })

    test('does not return a level at start newer than the latest one it was given', async () => {
      // As if `latest` were recorded between reading `rise` and the history
      expect(
        await findAssessmentsSince(rise, new Date('2026-12-01T00:00:00.000Z'), {
          changesOnly: false
        })
      ).toEqual({ assessments: [], levelAtStart: rise })
    })
  })

  describe('findDiseases', () => {
    test('returns distinct diseases ordered by code', async () => {
      expect(await findDiseases()).toEqual([
        { code: 'AHS', name: 'African Horse Sickness' },
        { code: 'ASF', name: 'African Swine Fever' },
        { code: 'BTV', name: 'Bluetongue' },
        { code: 'FMD', name: 'Foot and Mouth Disease' },
        { code: 'HPAI', name: 'Highly Pathogenic Avian Influenza' }
      ])
    })

    test('filters by q', async () => {
      expect(await findDiseases('african')).toEqual([
        { code: 'AHS', name: 'African Horse Sickness' },
        { code: 'ASF', name: 'African Swine Fever' }
      ])
    })
  })

  describe('findDiseaseByCode', () => {
    test('returns the disease', async () => {
      expect(await findDiseaseByCode('BTV')).toEqual({
        code: 'BTV',
        name: 'Bluetongue'
      })
    })

    test('returns null for a disease with no risks', async () => {
      await getDb()
        .collection(RISK_ASSESSMENTS_COLLECTION)
        .deleteMany({ 'disease.code': 'AHS' })

      expect(await findDiseaseByCode('AHS')).toBeNull()
    })
  })
})
