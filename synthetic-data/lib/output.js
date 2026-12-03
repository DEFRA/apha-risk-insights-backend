// Writes generated synthetic files, and runs a generator from the command
// line. This file is the same in every repo that has a synthetic-data folder:
// change them together.
//
// Generated files (data/ and manifest.json) are git ignored. Only the
// generator is committed; seed.sh generates the data before loading it.
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'

export const DATA_DIR = 'data'
export const MANIFEST_FILE = 'manifest.json'

/** The format every generated file is written in */
export const toJson = (body) => `${JSON.stringify(body, null, 2)}\n`

async function writeFiles(root, files) {
  await rm(join(root, DATA_DIR), { recursive: true, force: true })
  await Promise.all(
    [...files].map(async ([path, content]) => {
      await mkdir(dirname(join(root, path)), { recursive: true })
      await writeFile(join(root, path), content)
    })
  )
}

/**
 * Command line entry point shared by every generator:
 *
 *   --anchor YYYY-MM-DD  last day of the data
 *   --months N           months of data before the anchor
 *   --seed N             seed for the random source
 *
 * @param {object} options
 * @param {string} options.root - The synthetic-data folder
 * @param {(options: object) => Promise<{ files: Map<string, string>,
 * manifest: object }>} options.buildDataset
 * @param {object} [options.extraOptions] - More parseArgs string options,
 * passed to `buildDataset` under their own names
 */
export async function runGenerator({ root, buildDataset, extraOptions = {} }) {
  const { values } = parseArgs({
    options: {
      anchor: { type: 'string' },
      months: { type: 'string' },
      seed: { type: 'string' },
      ...extraOptions
    }
  })
  const { months, seed, ...rest } = values
  const { files, manifest } = await buildDataset({
    ...rest,
    months: months ? Number(months) : undefined,
    seed: seed ? Number(seed) : undefined
  })

  await writeFiles(root, files)
  for (const { name, files: count, records } of manifest.datasets) {
    console.log(`${name}: ${records} records in ${count} files`)
  }
  console.log(`Coverage: ${manifest.coverage.from} to ${manifest.coverage.to}`)
}
