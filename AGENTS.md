# AGENTS.md

Instructions for AI agents working on apha-risk-insights-backend.

## Before you start

Work in a git worktree of your own, not the main checkout, when another session may be working in the repo. See [docs/conventions.md](docs/conventions.md#git).

## Planning work

Plan work as vertical slices, each a pull request under the [size limit](docs/conventions.md#pull-request-size) that leaves its base working. Stack related slices with `gh stack`. If a change cannot be split, ask.

## Before you finish

Run these and fix any failures. CI runs lint and format checks on every pull request, and a pull request cannot merge until they pass.

- `npm run docker:test`: tests need the Mongo container, so do not run `npm test` on the host
- `npm run lint`: ESLint with SonarCloud's JavaScript rules, ShellCheck, and a check that rejects rule-suppression comments (fix JavaScript with `npm run lint:js:fix`)
- `npm run format:check` (fix with `npm run format`)

Fix lint findings in the code. Do not suppress them with comments, and do not change the lint, hook or CI setup: Claude Code blocks and reverts those changes. If a rule is wrong for a case, tell the user. The protected files are listed in [docs/conventions.md](docs/conventions.md#lint-and-hook-setup).

## Proposing rules

Use the [propose-rule skill](.claude/skills/propose-rule/SKILL.md) to open a GitHub issue for a person to review when:

- a person corrects you, such as a review comment, "undo that" or a reverted change
- `npm run harness:report` shows the same rule tripped repeatedly
- you notice a rule in this file or a skill that a tool could check

Not after every session, and not for problems that have not happened.

## Service

- Hapi.js API, MongoDB, Node `type: module`
- Reference repo for conventions: `fcp-sfd-object-processor` (same org, same stack)

## Naming conventions

- Dev Compose project name: `apha-risk-insights-backend`
- Test Compose project name: `apha-risk-insights-backend-test` (always pass `-p` explicitly)
- Docker network: `apha-risk` (pinned, shared by dev and test)
- Container names: `apha-risk-insights-backend-development` (dev), `apha-risk-insights-backend-test` (test)
- Mongo hostnames: `mongodb` (dev), `mongo-test` (test). The test project never starts a `mongodb` service, so `mongodb` on the shared network always means the dev database.

## Standing decisions — do not re-litigate

- Keep current `src/` layout (`common/helpers`, `plugins`, `routes`, `services`); add `data/`, `repos/`, `mappers/` only as needed.
- Only `floci` carried over from object-processor's AWS stack (future S3/SNS). No `redis`, `cdp-uploader`, messaging/outbox.
- MongoDB always runs as a real container, for app and tests. No in-memory Mongo, ever.
- OpenAPI docs are hand-rolled (no `hapi-swagger`), served via `/documentation`.
- Python ingestion/processing lives in top-level `ingestion/`, dockerised separately, not part of the Node build.
- Prettier stays. Git hooks use husky, see [adr/use-husky-for-git-hooks.adr.md](adr/use-husky-for-git-hooks.adr.md). `.snyk` skipped.

## ADRs

Record significant, hard-to-reverse decisions (architecture, data model,
cross-cutting conventions, dependency choices, security boundaries,
error-handling strategy) in `adr/`.

- One file per decision: `adr/<kebab-case-verb-phrase>.adr.md`
- Sections in order: Status, Context, Decision (active voice), Consequences
- Check `adr/` first before writing a new one — update/reference existing, or
  supersede explicitly (mark old one `Status: Superseded`, cross-link).

## Contents

| When you need to                           | Read                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| Follow lint, hook, git and worktree rules  | [docs/conventions.md](docs/conventions.md)                                       |
| See which rules fire, or propose a rule    | [docs/harness.md](docs/harness.md)                                               |
| Understand why things are the way they are | [adr/](adr/)                                                                     |
| Run the app or the ingestion locally       | [README.md](README.md), [docs/risk-pdf-ingestion.md](docs/risk-pdf-ingestion.md) |
