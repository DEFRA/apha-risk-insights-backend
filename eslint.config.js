import neostandard from 'neostandard'
import sonarjs from 'eslint-plugin-sonarjs'

const countCode = { skipBlankLines: true, skipComments: true }
const srcFiles = ['src/**/*.js']
const testFiles = ['test/**/*.js', 'src/**/*.test.js']

// Size limits for src/. See docs/conventions.md#modules
const maxFileLines = 200
const maxTestFileLines = 400
const maxFunctionLines = 40
const maxParams = 4
const maxDepth = 3

// Code that was over the limits when they were added. Each limit is held at the file's
// size then, so the file cannot grow. Lower or remove an entry when the file is split
const ingestRiskPdfMaxFunctionLines = 62
const createServerMaxFunctionLines = 42

export default [
  {
    // Inline ESLint directive comments have no effect. Exceptions belong in this file, where they are reviewed
    linterOptions: { noInlineConfig: true }
  },
  {
    ignores: ['coverage/**', '.cache/**', '.claude/worktrees/**']
  },
  ...neostandard({
    env: ['node', 'vitest'],
    ignores: [...neostandard.resolveIgnoresFromGitignore()],
    noJsx: true,
    noStyle: true
  }),
  sonarjs.configs.recommended,
  {
    // mongosh scripts run inside the mongo shell, which provides these globals
    files: [
      'ingestion/scripts/load-disease-risks*.js',
      'synthetic-data/lib/*.mongosh.js'
    ],
    languageOptions: {
      globals: {
        db: 'readonly',
        EJSON: 'readonly',
        print: 'readonly',
        quit: 'readonly'
      }
    }
  },
  {
    // SonarCloud treats to-do comments as informational, so they warn rather than fail
    rules: { 'sonarjs/todo-tag': 'warn' }
  },
  {
    files: srcFiles,
    ignores: ['src/config.js'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message: 'Read settings through #/config.js instead.'
        }
      ],
      'no-restricted-exports': [
        'error',
        { restrictDefaultExports: { direct: true, named: true } }
      ]
    }
  },
  {
    files: srcFiles,
    ignores: ['src/constants/**', 'src/config.js'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[id.name=/^[A-Z][A-Z0-9_]*$/]',
          message:
            'Shared constants belong in src/constants/. Keep file-private constants unexported.'
        }
      ]
    }
  },
  {
    // Small files and functions keep pull requests small and reviewable. See docs/harness.md
    files: srcFiles,
    ignores: testFiles,
    rules: {
      'max-lines': ['error', { max: maxFileLines, ...countCode }],
      'max-lines-per-function': [
        'error',
        { max: maxFunctionLines, ...countCode }
      ],
      'max-params': ['error', maxParams],
      'max-depth': ['error', maxDepth]
    }
  },
  {
    // A describe callback counts as one function, so function length is not useful in tests
    files: testFiles,
    rules: { 'max-lines': ['error', { max: maxTestFileLines, ...countCode }] }
  },
  {
    files: ['src/scripts/ingest-risk-pdf.js'],
    rules: {
      'max-lines-per-function': [
        'error',
        { max: ingestRiskPdfMaxFunctionLines, ...countCode }
      ]
    }
  },
  {
    files: ['src/server.js'],
    rules: {
      'max-lines-per-function': [
        'error',
        { max: createServerMaxFunctionLines, ...countCode }
      ]
    }
  },
  // Match the Node >= 24 runtime, e.g. for JSON import attributes
  { languageOptions: { ecmaVersion: 'latest' } }
]
