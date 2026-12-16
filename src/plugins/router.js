import { health } from '#/routes/health.js'
import {
  documentation,
  openApiSpec,
  swaggerAssets
} from '#/routes/documentation.js'
import {
  addAssessment,
  createRisk,
  getRisk,
  listRisks
} from '#/routes/risks.js'

export const router = {
  plugin: {
    name: 'router',
    register: (server, _options) => {
      server.route([
        health,
        documentation,
        openApiSpec,
        swaggerAssets,
        listRisks,
        getRisk,
        createRisk,
        addAssessment
      ])
    }
  }
}
