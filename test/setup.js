import { afterAll, beforeAll } from 'vitest'
import createFetchMock from 'vitest-fetch-mock'

import { config } from '#/config.js'
import { closeMongo, connectMongo } from '#/data/db.js'
import { clearCollections } from './helpers/mongo.js'

const fetchMock = createFetchMock(vi)

// Fail fast with a connection error when the Mongo container is not running
const SERVER_SELECTION_TIMEOUT_MS = 5000

let isMongoConnected = false

/**
 * Connect to the test Mongo container using app config, with a short server
 * selection timeout so a missing container fails the run quickly.
 * @returns {Promise<import('mongodb').Db>} The connected database
 */
function connectTestMongo() {
  const mongo = config.get('mongo')
  return connectMongo({
    ...mongo,
    mongoOptions: {
      ...mongo.mongoOptions,
      serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS
    }
  })
}

// Tests delete every document in the database they use, so they only run
// against a database named for testing. compose.test.yaml names one; a run on
// the host must name one too, or it would empty the development database
const TEST_DATABASE_SUFFIX = '-test'

function assertTestDatabase() {
  const name = config.get('mongo.databaseName')
  if (!name.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(
      `Refusing to run tests against the "${name}" database. Run npm run docker:test, or set MONGO_DATABASE to a name ending in "${TEST_DATABASE_SUFFIX}".`
    )
  }
}

beforeAll(async () => {
  assertTestDatabase()

  // Setup fetch mock
  fetchMock.enableMocks()
  global.fetch = fetchMock
  global.fetchMock = fetchMock

  await connectTestMongo()
  isMongoConnected = true
})

afterAll(async () => {
  fetchMock.disableMocks()

  if (!isMongoConnected) {
    return
  }

  // A server stop closes the shared client, so reconnect before cleaning up
  await connectTestMongo()
  await clearCollections()
  await closeMongo()
})
