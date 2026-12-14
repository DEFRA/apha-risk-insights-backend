const DATE_LENGTH = 'YYYY-MM-DD'.length

/**
 * Whether a date falls on a later UTC calendar day than today. The one place
 * that reads the clock for this, so tests can control it.
 * @param {Date} date - Date to check
 * @returns {boolean} True when the date's UTC day is after today's
 */
export function isAfterTodayUtc(date) {
  const day = (value) => value.toISOString().slice(0, DATE_LENGTH)
  return day(date) > day(new Date())
}
