import { isAfterTodayUtc } from '#/common/helpers/dates.js'

describe('isAfterTodayUtc', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-14T23:30:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test.each([
    ['earlier today', '2026-12-14T00:00:00.000Z', false],
    ['later today', '2026-12-14T23:59:59.999Z', false],
    ['yesterday', '2026-12-13T12:00:00.000Z', false],
    ['tomorrow', '2026-12-15T00:00:00.000Z', true]
  ])('%s is %s', (_, date, expected) => {
    expect(isAfterTodayUtc(new Date(date))).toBe(expected)
  })
})
