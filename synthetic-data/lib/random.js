// Seeded random numbers and date helpers for the synthetic data generators.
// The same seed always gives the same data, so everyone who generates it gets
// the same records. This file is the same in every repo that has a
// synthetic-data folder: change them together.

const DAY_MS = 24 * 60 * 60 * 1000
// mulberry32's state increment
const MULBERRY32_INCREMENT = 0x6d2b79f5
// Length of "YYYY-MM"
const YEAR_MONTH_LENGTH = 7

/**
 * Seeded pseudo-random source (mulberry32). Not for anything security related.
 * @param {number} seed
 */
export function createRandom(seed) {
  let state = seed >>> 0

  /** @returns {number} A float in [0, 1) */
  const next = () => {
    state = (state + MULBERRY32_INCREMENT) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  /** @returns {number} An integer in [min, max] */
  const int = (min, max) => min + Math.floor(next() * (max - min + 1))

  return {
    next,
    int,
    /** @returns {boolean} True with the given probability */
    chance: (probability) => next() < probability,
    /** @returns {*} One item of the list */
    pick: (list) => list[int(0, list.length - 1)],
    /**
     * @param {[*, number][]} options - [value, weight] pairs
     * @returns {*} One value, chosen in proportion to its weight
     */
    weighted: (options) => {
      const total = options.reduce((sum, [, weight]) => sum + weight, 0)
      let roll = next() * total
      for (const [value, weight] of options) {
        roll -= weight
        if (roll < 0) {
          return value
        }
      }
      return options.at(-1)[0]
    }
  }
}

/** "2026-05-08" plus a number of days (may be negative) -> "2026-05-09" */
export function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

/** Whole days from one "YYYY-MM-DD" date to another */
export function daysBetween(from, to) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS
  )
}

/** "2026-11-08" minus 6 months -> "2026-05-08" */
export function subtractMonths(date, months) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCMonth(result.getUTCMonth() - months)
  return result.toISOString().slice(0, 10)
}

/** Every "YYYY-MM" from the month of `from` to the month of `to`, inclusive */
export function monthsBetween(from, to) {
  const months = []
  const yearMonth = (date) => date.slice(0, YEAR_MONTH_LENGTH)
  const cursor = new Date(`${yearMonth(from)}-01T00:00:00Z`)
  while (yearMonth(cursor.toISOString()) <= yearMonth(to)) {
    months.push(yearMonth(cursor.toISOString()))
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  }
  return months
}
