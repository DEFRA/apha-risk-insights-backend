import Boom from '@hapi/boom'
import Joi from 'joi'

import {
  DISEASE_CODES,
  EARLIEST_SINCE,
  LEVEL_CHANGES,
  RISK_STATUSES
} from '#/constants/disease-risk-values.js'
import { isAfterTodayUtc } from '#/common/helpers/dates.js'
import { toRiskDetail, toRiskSummary } from '#/mappers/disease-risks.js'
import { calendarDate } from '#/common/helpers/calendar-date.js'
import { recordAssessment } from '#/repos/record-assessment.js'
import {
  findAssessmentsSince,
  findLatestAssessment,
  findRisks
} from '#/repos/risk-assessments.js'

// Maximum lengths of free-text fields, in characters
const MAX_STRAIN_LENGTH = 200
const MAX_SOURCE_LENGTH = 500
const MAX_SEARCH_LENGTH = 100
const MAX_REASON_LENGTH = 2000
const MAX_RECORDED_BY_LENGTH = 200

const DEFAULT_PAGE_SIZE = 50
const MAX_PAGE_SIZE = 200

const riskIdParams = Joi.object({
  riskId: Joi.string().guid({ wrapper: false }).required()
})

export const listRisks = {
  method: 'GET',
  path: '/risks',
  options: {
    validate: {
      query: Joi.object({
        diseaseCode: Joi.string().valid(...DISEASE_CODES),
        status: Joi.string().valid(...RISK_STATUSES),
        strain: Joi.string().min(1).max(MAX_STRAIN_LENGTH),
        levelChange: Joi.string().valid(...LEVEL_CHANGES),
        source: Joi.string().min(1).max(MAX_SOURCE_LENGTH),
        q: Joi.string().min(1).max(MAX_SEARCH_LENGTH),
        page: Joi.number().integer().min(1).default(1),
        pageSize: Joi.number()
          .integer()
          .min(1)
          .max(MAX_PAGE_SIZE)
          .default(DEFAULT_PAGE_SIZE)
      })
    }
  },
  handler: async (request) => {
    const { page, pageSize, ...filters } = request.query
    const { documents, totalItems } = await findRisks(filters, {
      page,
      pageSize
    })

    return {
      items: documents.map(toRiskSummary),
      page,
      pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / pageSize)
    }
  }
}

const notBeforeEarliestSince = (value, helpers) =>
  value < new Date(EARLIEST_SINCE)
    ? helpers.message(`{{#label}} must be on or after ${EARLIEST_SINCE}`)
    : value

export const getRisk = {
  method: 'GET',
  path: '/risks/{riskId}',
  options: {
    validate: {
      params: riskIdParams,
      query: Joi.object({
        since: calendarDate().custom(notBeforeEarliestSince),
        changesOnly: Joi.boolean().default(false)
      })
    }
  },
  handler: async (request) => {
    const { riskId } = request.params
    const { since, changesOnly } = request.query
    const latest = await findLatestAssessment(riskId)

    if (!latest) {
      throw Boom.notFound(`Risk ${riskId} not found`)
    }

    if (!since) {
      return toRiskDetail(latest)
    }

    const history = await findAssessmentsSince(latest, since, { changesOnly })
    return toRiskDetail(latest, history)
  }
}

const notAfterToday = (value, helpers) =>
  isAfterTodayUtc(value)
    ? helpers.message('{{#label}} must not be after today (UTC)')
    : value

// Fields the caller sends for every new assessment. The service sets
// sequence, previousStatus, levelChange and recordedAt, so they are rejected
const assessmentFields = {
  status: Joi.string()
    .valid(...RISK_STATUSES)
    .required(),
  reason: Joi.string().trim().min(1).max(MAX_REASON_LENGTH).required(),
  source: Joi.string().trim().min(1).max(MAX_SOURCE_LENGTH).required(),
  dateReported: calendarDate().custom(notAfterToday).required(),
  recordedBy: Joi.string().trim().min(1).max(MAX_RECORDED_BY_LENGTH).required()
}

const created = (h, doc) =>
  h.response(toRiskDetail(doc)).created(`/risks/${doc.risk_id}`)

export const createRisk = {
  method: 'POST',
  path: '/risks',
  options: {
    validate: {
      payload: Joi.object({
        disease: Joi.object({
          code: Joi.string()
            .valid(...DISEASE_CODES)
            .required()
        }).required(),
        strain: Joi.string().trim().min(1).max(MAX_STRAIN_LENGTH),
        ...assessmentFields
      })
    }
  },
  handler: async (request, h) =>
    created(h, await recordAssessment(request.payload))
}

export const addAssessment = {
  method: 'POST',
  path: '/risks/{riskId}/assessments',
  options: {
    validate: {
      params: riskIdParams,
      payload: Joi.object({
        expectedSequence: Joi.number().integer().min(1).required(),
        ...assessmentFields
      })
    }
  },
  handler: async (request, h) => {
    const { riskId } = request.params
    const { expectedSequence, ...assessment } = request.payload
    const doc = await recordAssessment(assessment, { riskId, expectedSequence })
    return created(h, doc)
  }
}
