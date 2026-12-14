// Builds synthetic `risk_assessments` documents: for each disease, an
// assessment every week or two across the window. Levels follow a made-up
// seasonal trend per disease, so the data has rises, falls and flat spells.
import { toLevelChange } from '../../src/common/helpers/level-change.js'
import { RISK_STATUSES as STATUSES } from '../../src/constants/disease-risk-values.js'
import { toRiskId } from '../../src/data/risk-id.js'
import { addDays, daysBetween } from './random.js'

export const NOTICE =
  'SYNTHETIC DATA. Every document here is made up by apha-risk-insights-backend/synthetic-data/generate.js for development and testing. None of it is a real APHA risk assessment. Do not use it as a source of truth.'

// Every synthetic assessment's `source` starts with this
export const SOURCE_MARKER = 'SYNTHETIC: '

// Every synthetic document's `_id` starts with this. A random UUID never does.
export const ID_PREFIX = '00000000-0000-4000-a000-'

export const RECORDED_BY = 'synthetic-data'

const DAYS_PER_TREND_STEP = 30
const MIN_GAP_DAYS = 7
const MAX_GAP_DAYS = 14
// Chance an assessment moves one level towards the trend, when it is not there
const MOVE_TOWARDS_TREND_CHANCE = 0.7
// Digits after ID_PREFIX, making up the last group of a UUID
const ID_SUFFIX_LENGTH = 12
// Assessments are recorded on the morning of the day they apply
const RECORDED_AT_TIME = 'T09:30:00.000Z'

const SAMPLE_REASONS = {
  undetermined: 'Sample reason: first assessment of this risk.',
  'no change': 'Sample reason: routine review, no change in the situation.',
  deteriorating: 'Sample reason: more outbreaks reported near the UK.',
  improving: 'Sample reason: fewer outbreaks reported near the UK.'
}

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
 * Generate every assessment of every disease's risk, as Extended JSON.
 * @param {object} options
 * @param {ReturnType<import('./random.js').createRandom>} options.random
 * @param {string} options.from - First day of the window, "YYYY-MM-DD"
 * @param {string} options.anchor - Last day of the window, "YYYY-MM-DD"
 * @returns {object[]} Documents matching risk-assessments.schema.json,
 * grouped by disease and oldest first within each
 */
export function generateRiskAssessments({ random, from, anchor }) {
  return DISEASES.flatMap(({ disease, strain, source, trend }) => {
    const riskId = toRiskId({ code: disease.code, strain })

    return buildAssessments({ random, from, anchor, trend }).map(
      ({ date, ...levels }, index) => ({
        risk_id: riskId,
        sequence: index + 1,
        disease,
        ...(strain ? { strain } : {}),
        ...levels,
        reason: SAMPLE_REASONS[levels.level_change],
        source: `${SOURCE_MARKER}${source}`,
        date_reported: { $date: `${date}T00:00:00.000Z` },
        recorded_at: { $date: `${date}${RECORDED_AT_TIME}` },
        recorded_by: RECORDED_BY
      })
    )
  }).map((doc, index) => ({
    _id: `${ID_PREFIX}${String(index + 1).padStart(ID_SUFFIX_LENGTH, '0')}`,
    ...doc
  }))
}

/**
 * One assessment on the last day, then one every 7 to 14 days back to the
 * first day or just before it, so each disease has at least the whole window.
 * Never after the anchor. Returned oldest first.
 */
function buildAssessments({ random, from, anchor, trend }) {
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

    const previousStatus = previous === null ? null : STATUSES[previous]
    return {
      status: STATUSES[level],
      previous_status: previousStatus,
      level_change: toLevelChange(previousStatus, STATUSES[level]),
      date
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
