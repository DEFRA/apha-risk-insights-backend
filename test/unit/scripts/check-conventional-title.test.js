import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const env = { ...process.env, HARNESS_LOG: '0' }

function checkTitle(title) {
  return spawnSync('/bin/sh', ['scripts/check-conventional-title.sh', title], {
    encoding: 'utf8',
    env
  }).status
}

function checkCommitMessage(message) {
  const file = join(mkdtempSync(join(tmpdir(), 'commit-msg-')), 'MESSAGE')
  writeFileSync(file, `${message}\n`)
  return spawnSync('/bin/sh', ['.husky/commit-msg', file], {
    encoding: 'utf8',
    env
  }).status
}

describe('check-conventional-title.sh', () => {
  test.each([
    'feat: add a page',
    'fix(api): handle errors',
    'ci!: drop node 20'
  ])('accepts %s', (title) => {
    expect(checkTitle(title)).toBe(0)
  })

  test.each([
    'Add a page',
    'feat:missing space',
    'Merge branch main',
    'fixup! feat: add a page',
    'Revert "feat: add a page"'
  ])('rejects %s, with no exemptions', (title) => {
    expect(checkTitle(title)).toBe(1)
  })
})

describe('commit-msg', () => {
  test.each([
    'feat: add a page',
    'Merge branch main',
    'fixup! feat: add a page',
    'Revert "feat: add a page"'
  ])('accepts %s', (message) => {
    expect(checkCommitMessage(message)).toBe(0)
  })

  test('rejects a message that is not Conventional Commits', () => {
    expect(checkCommitMessage('Add a page')).toBe(1)
  })
})
