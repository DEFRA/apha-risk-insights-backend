import Joi from 'joi'

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/
const DATE_LENGTH = 'YYYY-MM-DD'.length

const toUtcMidnight = (value, helpers) => {
  const date = new Date(`${value}T00:00:00.000Z`)
  // An impossible month such as 2026-13-01 is an Invalid Date, and Date rolls
  // an impossible day such as 2026-02-30 over into the next month
  const isRealDate =
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, DATE_LENGTH) === value
  return isRealDate ? date : helpers.message('{{#label}} must be a real date')
}

/**
 * Joi schema for a UTC calendar date sent as YYYY-MM-DD. It rejects a time of
 * day, so two assessments on the same day compare equal, and converts the
 * value to midnight UTC.
 * @returns {import('joi').StringSchema} The schema
 */
export function calendarDate() {
  return Joi.string()
    .pattern(CALENDAR_DATE)
    .messages({
      'string.pattern.base': '{{#label}} must be a date in YYYY-MM-DD format'
    })
    .custom(toUtcMidnight)
}
