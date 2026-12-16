import riskAssessmentsSchema from '#/data/schemas/risk-assessments.schema.json' with { type: 'json' }

// Read allowed values from the $jsonSchema validator so the API and the
// database share one definition
const {
  disease,
  status,
  level_change: levelChange
} = riskAssessmentsSchema.$jsonSchema.properties

export const DISEASE_CODES = disease.properties.code.enum

export const RISK_STATUSES = status.enum

export const LEVEL_CHANGES = levelChange.enum
