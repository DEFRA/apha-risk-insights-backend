import { v5 as uuidv5 } from 'uuid'

import { toRiskId } from '#/data/risk-id.js'

const DNS_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8'

describe('#toRiskId', () => {
  test('uses a UUIDv5 implementation that matches the RFC 9562 example', () => {
    expect(uuidv5('www.example.com', DNS_NAMESPACE)).toBe(
      '2ed6657d-e927-568b-95e1-2665a8aea6a2'
    )
  })

  test('derives a version 5 UUID', () => {
    expect(toRiskId({ code: 'HPAI', strain: 'H5N1' })).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    )
  })

  test('keeps the ids already stored', () => {
    // Fails if the namespace or name format changes, which would change
    // the id of every stored risk
    expect(toRiskId({ code: 'HPAI', strain: 'H5N1' })).toBe(
      '5e729f49-ede4-5687-8dc2-14aba5c61d72'
    )
  })

  test('gives the same id for the same disease and strain', () => {
    expect(toRiskId({ code: 'BTV', strain: 'BTV-3' })).toBe(
      toRiskId({ code: 'BTV', strain: 'BTV-3' })
    )
  })

  test('gives different ids with and without a strain', () => {
    expect(toRiskId({ code: 'HPAI' })).not.toBe(
      toRiskId({ code: 'HPAI', strain: 'H5N1' })
    )
  })

  test('treats a missing strain and an undefined strain alike', () => {
    expect(toRiskId({ code: 'FMD' })).toBe(
      toRiskId({ code: 'FMD', strain: undefined })
    )
  })

  test('gives different ids for different diseases', () => {
    expect(toRiskId({ code: 'FMD' })).not.toBe(toRiskId({ code: 'ASF' }))
  })
})
