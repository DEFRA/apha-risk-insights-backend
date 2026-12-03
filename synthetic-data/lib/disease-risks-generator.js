// Builds synthetic `disease_risks` documents: one per disease, each with an
// assessment every week or two across the window. Levels follow a made-up
// seasonal trend per disease, so the data has rises, falls and flat spells.
import { addDays, daysBetween } from './random.js'

export const NOTICE =
  'SYNTHETIC DATA. Every document here is made up by apha-risk-insights-backend/synthetic-data/generate.js for development and testing. None of it is a real APHA risk assessment. Do not use it as a source of truth.'

// Every synthetic assessment's `source` starts with this
export const SOURCE_MARKER = 'SYNTHETIC: '

// Every synthetic document's `_id` starts with this. A random UUID never does.
export const ID_PREFIX = '00000000-0000-4000-a000-'

const STATUSES = ['negligible', 'very low', 'low', 'medium', 'high']

const DAYS_PER_TREND_STEP = 30
const MIN_GAP_DAYS = 7
const MAX_GAP_DAYS = 14
// Chance an assessment moves one level towards the trend, when it is not there
const MOVE_TOWARDS_TREND_CHANCE = 0.7
// Digits after ID_PREFIX, making up the last group of a UUID
const ID_SUFFIX_LENGTH = 12

// `trend` is the level each disease heads towards in each 30 days of the
// window, oldest first. The last entry repeats if the window is longer.
const DISEASES = [
  {
    disease: { code: 'FMD', name: 'Foot and Mouth Disease' },
    source: 'APHA outbreak assessment',
    trend: ['low', 'low', 'low', 'medium', 'medium', 'medium', 'low']
  },
  {
    disease: { code: 'ASF', name: 'African Swine Fever' },
    source: 'APHA preliminary outbreak assessment',
    trend: ['medium', 'medium', 'medium', 'medium', 'high', 'medium', 'medium']
  },
  {
    disease: { code: 'HPAI', name: 'Highly Pathogenic Avian Influenza' },
    strain: 'H5N1',
    source: 'APHA risk assessment',
    trend: ['medium', 'low', 'low', 'low', 'medium', 'high', 'high']
  },
  {
    disease: { code: 'AHS', name: 'African Horse Sickness' },
    source: 'APHA risk assessment',
    trend: [
      'negligible',
      'negligible',
      'negligible',
      'very low',
      'very low',
      'negligible',
      'negligible'
    ]
  },
  {
    disease: { code: 'BTV', name: 'Bluetongue' },
    strain: 'BTV-3',
    source: 'APHA outbreak assessment',
    trend: ['low', 'medium', 'medium', 'high', 'high', 'medium', 'low']
  }
]

/**
 * Generate one `disease_risks` document per disease, as Extended JSON.
 * @param {object} options
 * @param {ReturnType<import('./random.js').createRandom>} options.random
 * @param {string} options.from - First day of the window, "YYYY-MM-DD"
 * @param {string} options.anchor - Last day of the window, "YYYY-MM-DD"
 * @returns {object[]} Documents matching disease-risks.schema.json
 */
export function generateDiseaseRisks({ random, from, anchor }) {
  return DISEASES.map(({ disease, strain, source, trend }, index) => {
    const assessments = buildAssessments({
      random,
      from,
      anchor,
      trend,
      source: `${SOURCE_MARKER}${source}`
    })
    // Newest first: the latest is the current risk, the rest are history
    const [risk, ...riskHistory] = assessments.toReversed()

    return {
      _id: `${ID_PREFIX}${String(index + 1).padStart(ID_SUFFIX_LENGTH, '0')}`,
      disease,
      ...(strain ? { strain } : {}),
      risk,
      risk_history: riskHistory
    }
  })
}

/**
 * One assessment on the last day, then one every 7 to 14 days back to the
 * first day or just before it, so each disease has at least the whole window.
 * Returned oldest first.
 */
function buildAssessments({ random, from, anchor, trend, source }) {
  const dates = [anchor]
  while (dates[0] > from) {
    dates.unshift(addDays(dates[0], -random.int(MIN_GAP_DAYS, MAX_GAP_DAYS)))
  }

  let level = null
  return dates.map((date) => {
    const previous = level
    const step = Math.floor(daysBetween(from, date) / DAYS_PER_TREND_STEP)
    const target = STATUSES.indexOf(
      trend[Math.min(Math.max(step, 0), trend.length - 1)]
    )
    level = nextLevel(random, previous, target)

    return {
      status: STATUSES[level],
      previous_status: previous === null ? null : STATUSES[previous],
      level_change: levelChange(previous, level),
      source,
      date_reported: { $date: `${date}T00:00:00.000Z` }
    }
  })
}

/** Move one level at a time towards the trend, and not every time */
function nextLevel(random, previous, target) {
  if (previous === null) {
    return target
  }
  if (target !== previous && random.chance(MOVE_TOWARDS_TREND_CHANCE)) {
    return previous + Math.sign(target - previous)
  }
  return previous
}

function levelChange(previous, level) {
  if (previous === null) {
    return 'undetermined'
  }
  if (level === previous) {
    return 'no change'
  }
  return level > previous ? 'deteriorating' : 'improving'
}
