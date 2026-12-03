// mongosh script: seed the synthetic MongoDB datasets, or remove them again.
// The work is done by load-mongo.cjs, which the tests also run. Collections
// and synthetic filters come from the committed datasets.json.
//
// Usage, normally through seed.sh:
//   SYNTHETIC_DIR=<synthetic-data folder> mongosh <mongo uri> --file load-mongo.mongosh.js
//
// Environment:
//   SYNTHETIC_DIR    the synthetic-data folder (required)
//   SYNTHETIC_MODE   seed (default) or clear
//   SYNTHETIC_ONLY   seed or clear only the dataset with this name
//   SYNTHETIC_WIPE   1 to delete every document in each collection first
//   MONGO_DATABASE   overrides each dataset's database

/* global db, EJSON, print, quit */

const path = require('node:path')

const dir = process.env.SYNTHETIC_DIR
if (!dir) {
  throw new Error('Set SYNTHETIC_DIR to the synthetic-data folder')
}
const { run } = require(path.resolve(dir, 'lib/load-mongo.cjs'))

// mongosh does not allow await in a --file script (checked with mongosh
// 2.14), so chain the promise. mongosh waits for it, and quit(1) makes a
// failure fail seed.sh. NOSONAR below: Sonar's "prefer top-level await"
// does not apply, as top-level await is a syntax error here
function fail(error) {
  print(`Error: ${error.message}`)
  quit(1)
}

run({
  dir,
  getDatabase: (name) => db.getSiblingDB(name),
  parseEjson: (text) => EJSON.parse(text),
  mode: process.env.SYNTHETIC_MODE || 'seed',
  only: process.env.SYNTHETIC_ONLY,
  wipe: process.env.SYNTHETIC_WIPE === '1',
  database: process.env.MONGO_DATABASE,
  log: print
}).catch(fail) // NOSONAR
