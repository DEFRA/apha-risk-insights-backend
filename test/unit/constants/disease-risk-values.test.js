import {
  DISEASE_CODES,
  DISEASE_NAMES
} from '#/constants/disease-risk-values.js'

describe('DISEASE_NAMES', () => {
  test('names every disease code', () => {
    expect(DISEASE_NAMES).toEqual({
      FMD: 'Foot and Mouth Disease',
      ASF: 'African Swine Fever',
      HPAI: 'Highly Pathogenic Avian Influenza',
      AHS: 'African Horse Sickness',
      BTV: 'Bluetongue'
    })
    expect(Object.keys(DISEASE_NAMES).sort()).toEqual([...DISEASE_CODES].sort())
  })
})
