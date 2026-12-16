import {
  buildIdentityFilter,
  buildLevelFilter
} from '#/repos/risk-assessments.js'

describe('risk assessments repository', () => {
  describe('buildIdentityFilter', () => {
    test('returns an empty filter when no filters are supplied', () => {
      expect(buildIdentityFilter({})).toEqual({})
    })

    test('maps each identity filter to its document field', () => {
      expect(
        buildIdentityFilter({ diseaseCode: 'ASF', strain: 'Genotype II' })
      ).toEqual({ 'disease.code': 'ASF', strain: 'Genotype II' })
    })

    test('ignores level filters', () => {
      expect(
        buildIdentityFilter({
          status: 'high',
          levelChange: 'deteriorating',
          source: 'APHA risk assessment'
        })
      ).toEqual({})
    })

    test('matches q case-insensitively against disease code and name', () => {
      expect(buildIdentityFilter({ q: 'swine' })).toEqual({
        $or: [
          { 'disease.code': { $regex: 'swine', $options: 'i' } },
          { 'disease.name': { $regex: 'swine', $options: 'i' } }
        ]
      })
    })

    test('escapes regex characters in q', () => {
      const filter = buildIdentityFilter({ q: 'a.b*(c)' })

      expect(filter.$or[0]['disease.code'].$regex).toBe('a\\.b\\*\\(c\\)')
    })
  })

  describe('buildLevelFilter', () => {
    test('returns an empty filter when no filters are supplied', () => {
      expect(buildLevelFilter({})).toEqual({})
    })

    test('maps each level filter to its document field', () => {
      expect(
        buildLevelFilter({
          status: 'high',
          levelChange: 'deteriorating',
          source: 'APHA risk assessment'
        })
      ).toEqual({
        status: 'high',
        level_change: 'deteriorating',
        source: 'APHA risk assessment'
      })
    })

    test('ignores identity filters', () => {
      expect(
        buildLevelFilter({ diseaseCode: 'ASF', strain: 'x', q: 'swine' })
      ).toEqual({})
    })
  })
})
