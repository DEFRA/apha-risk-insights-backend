import { calendarDate } from '#/common/helpers/calendar-date.js'

describe('#calendarDate', () => {
  test('converts a date to midnight UTC', () => {
    expect(calendarDate().validate('2026-12-07')).toEqual({
      value: new Date('2026-12-07T00:00:00.000Z')
    })
  })

  test.each(['2026-12-07T15:00:00Z', '2026-12-07T00:00:00.000Z', '07/12/2026'])(
    'rejects %s, which is not YYYY-MM-DD',
    (value) => {
      expect(calendarDate().validate(value).error.message).toBe(
        '"value" must be a date in YYYY-MM-DD format'
      )
    }
  )

  test.each([
    ['2026-02-30', 'a day after the end of the month'],
    ['2026-02-29', 'the 29th of February outside a leap year'],
    ['2026-13-01', 'a month after December'],
    ['2026-00-10', 'month zero']
  ])('rejects %s, %s', (value) => {
    expect(calendarDate().validate(value).error.message).toBe(
      '"value" must be a real date'
    )
  })

  test('accepts the 29th of February in a leap year', () => {
    expect(calendarDate().validate('2028-02-29')).toEqual({
      value: new Date('2028-02-29T00:00:00.000Z')
    })
  })
})
