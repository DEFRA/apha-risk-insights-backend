// Seed or clear the synthetic MongoDB datasets. Runs in mongosh (through
// load-mongo.mongosh.js) and in node (the tests), so it awaits every call and
// uses only the collection methods both share.
//
// Safety rules:
// - Collections and synthetic filters come from the committed datasets.json,
//   never from a generated manifest.
// - Every input is checked before the first write: each selected data file is
//   read and parsed, and each collection that must have a validator has one.
// - The synthetic documents a dataset replaces are kept in memory. If loading
//   its new documents fails, they are put back.
// - Every loaded document must match its dataset's filter, so a later clear
//   always finds it.
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const DATASETS_FILE = 'datasets.json'

/**
 * Read the committed dataset definitions.
 * @param {string} dir - The synthetic-data folder
 * @returns {object[]} Dataset definitions
 */
function readDatasets(dir) {
  const { datasets } = JSON.parse(
    fs.readFileSync(path.join(dir, DATASETS_FILE), 'utf8')
  )
  for (const { name, syntheticFilter } of datasets) {
    if (!syntheticFilter || Object.keys(syntheticFilter).length === 0) {
      throw new Error(`${name} in ${DATASETS_FILE} has no syntheticFilter`)
    }
  }
  return datasets
}

/** Collection handle in mongosh (getCollection) or node (collection) */
function collectionOf(database, name) {
  return typeof database.getCollection === 'function'
    ? database.getCollection(name)
    : database.collection(name)
}

async function hasValidator(database, name) {
  const infos =
    typeof database.getCollectionInfos === 'function'
      ? await database.getCollectionInfos({ name })
      : await database.listCollections({ name }).toArray()
  return Boolean(infos[0]?.options?.validator)
}

/**
 * Check one dataset's inputs, without writing anything.
 * @returns {Promise<object|null>} What to load, or null to skip it
 */
async function prepare({ dir, dataset, database, mode, parseEjson, log }) {
  const label = `${dataset.name} (${database.getName?.() ?? database.databaseName}.${dataset.collection})`
  const plan = {
    dataset,
    label,
    collection: collectionOf(database, dataset.collection)
  }
  if (mode === 'clear') {
    return plan
  }

  const file = path.join(dir, dataset.path)
  if (!fs.existsSync(file)) {
    if (dataset.optional) {
      log(`${label}: not generated, skipped`)
      return null
    }
    throw new Error(
      `${dataset.path} is missing. Run npm run synthetic:generate. Nothing was changed.`
    )
  }
  const { documents } = parseEjson(fs.readFileSync(file, 'utf8'))
  if (!Array.isArray(documents)) {
    throw new TypeError(
      `Expected a "documents" array in ${dataset.path}. Nothing was changed.`
    )
  }
  if (documents.some(({ _id }) => _id === undefined)) {
    throw new Error(
      `Every document in ${dataset.path} needs an _id. Nothing was changed.`
    )
  }
  if (
    dataset.requireValidator &&
    !(await hasValidator(database, dataset.collection))
  ) {
    throw new Error(
      `${dataset.collection} has no validator. Start the API so it applies one, then rerun. Nothing was changed.`
    )
  }
  return { ...plan, documents }
}

/** Call `fn` on each item in turn, waiting for each before the next */
function inSequence(items, fn) {
  return items.reduce(
    (previous, item) => previous.then(() => fn(item)),
    Promise.resolve()
  )
}

/** Insert one at a time, recording each `_id` in `inserted` as it lands */
async function insertAll(collection, documents, inserted = []) {
  await inSequence(documents, async (document) => {
    await collection.insertOne(document)
    inserted.push(document._id)
  })
  return inserted
}

/** Replace a dataset's documents, putting the old ones back on failure */
async function replace({ collection, dataset, documents, label }, wipe, log) {
  const filter = wipe ? {} : dataset.syntheticFilter
  // mongosh's find() returns a promise of a cursor, node's a cursor
  const previous = await (await collection.find(filter)).toArray()
  const { deletedCount } = await collection.deleteMany(filter)

  // Filled as documents land, so a failure part way through can undo them
  const inserted = []
  try {
    await insertAll(collection, documents, inserted)
    // Never leave behind a document that a later clear would not find
    const marked = await collection.countDocuments(dataset.syntheticFilter)
    if (marked !== documents.length) {
      throw new Error(
        `${dataset.path} holds documents its syntheticFilter does not match`
      )
    }
  } catch (error) {
    await collection.deleteMany({ _id: { $in: inserted } })
    await insertAll(collection, previous)
    throw new Error(
      `${label}: ${error.message}. Nothing was loaded and the previous documents were put back.`,
      { cause: error }
    )
  }
  log(`${label}: removed ${deletedCount}, loaded ${inserted.length}`)
}

/**
 * Seed or clear the synthetic datasets.
 * @param {object} options
 * @param {string} options.dir - The synthetic-data folder
 * @param {(name: string) => object} options.getDatabase - Database by name
 * @param {(text: string) => object} options.parseEjson - Extended JSON parser
 * @param {'seed'|'clear'} [options.mode]
 * @param {string} [options.only] - Seed or clear only this dataset
 * @param {boolean} [options.wipe] - Delete every document in each collection
 * @param {string} [options.database] - Overrides each dataset's database
 * @param {(line: string) => void} [options.log]
 * @returns {Promise<void>}
 */
async function run({
  dir,
  getDatabase,
  parseEjson,
  mode = 'seed',
  only,
  wipe = false,
  database,
  log = console.log
}) {
  if (!['seed', 'clear'].includes(mode)) {
    throw new Error(`mode must be seed or clear, not ${mode}`)
  }
  const datasets = readDatasets(dir).filter(
    ({ name }) => !only || name === only
  )
  if (datasets.length === 0) {
    const named = only ? ` named ${only}` : ''
    throw new Error(`No MongoDB dataset${named}`)
  }

  // Checking writes nothing, so every dataset can be checked at once
  const plans = (
    await Promise.all(
      datasets.map((dataset) =>
        prepare({
          dir,
          dataset,
          database: getDatabase(database || dataset.database),
          mode,
          parseEjson,
          log
        })
      )
    )
  ).filter(Boolean)

  // One dataset at a time, so a failure stops before the next is touched
  await inSequence(plans, async (plan) => {
    if (mode === 'clear') {
      const { deletedCount } = await plan.collection.deleteMany(
        wipe ? {} : plan.dataset.syntheticFilter
      )
      log(`${plan.label}: removed ${deletedCount}`)
    } else {
      await replace(plan, wipe, log)
    }
  })
}

/**
 * Runs the loader and hands any error to onError. For mongosh, which does not
 * allow top-level await in a --file script, so the caller cannot await run
 * @param {Parameters<typeof run>[0]} options
 * @param {(error: Error) => void} onError
 * @returns {Promise<void>}
 */
function runOrFail(options, onError) {
  return run(options).catch(onError)
}

module.exports = { run, runOrFail, readDatasets }
