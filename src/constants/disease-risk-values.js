import riskAssessmentsSchema from '#/data/schemas/risk-assessments.schema.json' with { type: 'json' }

// Read allowed values from the $jsonSchema validator so the API and the
// database share one definition
const {
  disease,
  status,
  level_change: levelChange
} = riskAssessmentsSchema.$jsonSchema.properties

export const DISEASE_CODES = disease.properties.code.enum

// Full name of each disease code, from the schema's code and name pairs
export const DISEASE_NAMES = Object.fromEntries(
  disease.oneOf.map(({ properties }) => [
    properties.code.enum[0],
    properties.name.enum[0]
  ])
)

export const RISK_STATUSES = status.enum

export const LEVEL_CHANGES = levelChange.enum

// The earliest `since` accepted by GET /risks/{riskId}. A lower bound, not a
// default: without `since`, only the latest assessment is returned
export const EARLIEST_SINCE = '2025-01-01'
