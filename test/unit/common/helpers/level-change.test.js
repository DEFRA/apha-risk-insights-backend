import { toLevelChange } from '#/common/helpers/level-change.js'

const ADJACENT_STATUSES = [
  ['negligible', 'very low'],
  ['very low', 'low'],
  ['low', 'medium'],
  ['medium', 'high']
]

describe('#toLevelChange', () => {
  test('is undetermined for the first assessment of a risk', () => {
    expect(toLevelChange(null, 'medium')).toBe('undetermined')
  })

  test.each(['negligible', 'very low', 'low', 'medium', 'high'])(
    'is no change from %s to the same status',
    (status) => {
      expect(toLevelChange(status, status)).toBe('no change')
    }
  )

  test.each(ADJACENT_STATUSES)(
    'is deteriorating from %s to %s',
    (lower, higher) => {
      expect(toLevelChange(lower, higher)).toBe('deteriorating')
    }
  )

  test.each(ADJACENT_STATUSES)(
    'is improving from %s back to %s',
    (lower, higher) => {
      expect(toLevelChange(higher, lower)).toBe('improving')
    }
  )
})
