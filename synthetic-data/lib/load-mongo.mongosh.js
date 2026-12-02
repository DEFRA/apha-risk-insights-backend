// mongosh script: load the synthetic MongoDB datasets listed in
// manifest.json, or remove them again. This file is the same in every repo
// whose synthetic data includes MongoDB datasets: change them together.
//
// Each dataset in the manifest with `store: "mongo"` names its Extended JSON
// file (an object with the documents under `documents`), its collection, and
// a `syntheticFilter` that matches the synthetic documents and nothing else.
// Loading first deletes the documents the filter matches, so it can be run
// again and never touches other data.
//
// Usage, normally through seed.sh:
//   SYNTHETIC_DIR=<synthetic-data folder> mongosh <mongo uri> --file load-mongo.mongosh.js
//
// Environment:
//   SYNTHETIC_DIR    folder holding manifest.json (required)
//   SYNTHETIC_MODE   seed (default) or clear
//   SYNTHETIC_ONLY   load or clear only the dataset with this name
//   SYNTHETIC_WIPE   1 to delete every document in each collection first
//   MONGO_DATABASE   overrides the database named in the manifest

/* global db, EJSON, print */

// Everything is wrapped in one block so it also works pasted into an
// interactive mongosh session, where a top-level throw would not stop the
// statements after it.
{
  const fs = require('node:fs')
  const path = require('node:path')

  const dir = process.env.SYNTHETIC_DIR
  if (!dir) {
    throw new Error('Set SYNTHETIC_DIR to the synthetic-data folder')
  }
  const mode = process.env.SYNTHETIC_MODE || 'seed'
  if (!['seed', 'clear'].includes(mode)) {
    throw new Error(`SYNTHETIC_MODE must be seed or clear, not ${mode}`)
  }
  const only = process.env.SYNTHETIC_ONLY
  const wipe = process.env.SYNTHETIC_WIPE === '1'

  const manifest = JSON.parse(
    fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')
  )
  if (manifest.synthetic !== true) {
    throw new Error(`${dir}/manifest.json is not a synthetic data manifest`)
  }
  const datasets = manifest.datasets.filter(
    ({ store, name }) => store === 'mongo' && (!only || name === only)
  )
  if (datasets.length === 0) {
    throw new Error(`No MongoDB dataset${only ? ` named ${only}` : ''}`)
  }

  for (const dataset of datasets) {
    const database = db.getSiblingDB(
      process.env.MONGO_DATABASE || dataset.database
    )
    const collection = database.getCollection(dataset.collection)
    const label = `${dataset.name} (${database.getName()}.${dataset.collection})`

    // Not generated, e.g. because it is built from another service's data.
    // Clear it, but leave anything already loaded when seeding
    if (!dataset.path && mode === 'seed') {
      print(`${label}: not generated, skipped`)
      continue
    }

    // deleteMany, not drop(): dropping a collection removes its validator
    const { deletedCount } = collection.deleteMany(
      wipe ? {} : dataset.syntheticFilter
    )
    if (mode === 'clear') {
      print(`${label}: removed ${deletedCount}`)
      continue
    }

    const [info] = database.getCollectionInfos({ name: dataset.collection })
    if (dataset.requireValidator && !info?.options?.validator) {
      throw new Error(
        `${dataset.collection} has no validator. Start the API so it applies one, then rerun.`
      )
    }
    const { documents } = EJSON.parse(
      fs.readFileSync(path.join(dir, dataset.path), 'utf8')
    )
    if (!Array.isArray(documents)) {
      throw new TypeError(`Expected a "documents" array in ${dataset.path}`)
    }
    const insertedIds =
      documents.length > 0
        ? Object.values(collection.insertMany(documents).insertedIds)
        : []

    // Never leave behind a document that a later clear would not find
    const marked = collection.countDocuments(dataset.syntheticFilter)
    if (marked !== documents.length) {
      collection.deleteMany({ _id: { $in: insertedIds } })
      throw new Error(
        `${dataset.path} holds documents its syntheticFilter does not match. Nothing was loaded.`
      )
    }
    print(`${label}: removed ${deletedCount}, loaded ${insertedIds.length}`)
  }
}
