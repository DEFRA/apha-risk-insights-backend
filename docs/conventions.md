# Conventions

Conventions that apply across the repo. Rules marked _(enforced)_ are checked automatically by ESLint, Prettier or a git hook. Service-specific decisions are in [AGENTS.md](../AGENTS.md) and [adr/](../adr/).

## Lint and hook setup

- Do not switch off rules with comments such as `eslint-disable`, `shellcheck disable` or `NOSONAR`. ESLint ignores inline directives, and `npm run lint` fails on all of them _(enforced)_
- A justified exception goes in the tool's config file, where it is reviewed. For example, mongosh globals are declared in `eslint.config.js`
- Claude Code cannot change these, and reverts any change made through a shell command _(enforced)_:
  - `eslint.config.js`, `.prettierrc.js`, `.prettierignore`, `.shellcheckrc`, `sonar-project.properties`
  - `.claude/settings.json`, `.claude/hooks/`, `.husky/pre-commit`, `.husky/commit-msg`, `scripts/`, `.github/workflows/`
  - the `scripts` section of `package.json`, and git's `core.hooksPath`
- Each time one of these rules fires, it is recorded in a local event log. To propose a new rule, open a GitHub issue. See [harness.md](harness.md)
- When a change adds, changes or removes a rule, update the [rules table](harness.md#rules) in the same pull request

## Modules

- In `src/`: files up to 200 lines, functions up to 40, at most 4 parameters and 3 levels of nesting. Test files up to 400 lines. Code already over a limit has an exception in `eslint.config.js`. Lower it when you split that code _(enforced)_

## Pull request size

- At most 400 changed lines in 15 files per pull request, against its base branch, not counting tests, docs and `package-lock.json` _(enforced)_
- Build related work as a stack with [gh-stack](https://github.com/github/gh-stack): `gh stack init`, `gh stack add` per slice, `gh stack submit --auto`, then set each title with `gh pr edit --title`. `gh stack sync` rebases the stack after a change or merge
- A change that cannot be split needs a person to open it with the `large-pr` label

## Git

- Make changes in a git worktree of your own, not the main checkout, when another session may be working in the repo. Sessions in one checkout share a working tree, so one session's protected-config check can revert or remove another's changes. Run `npm install` in a new worktree before running anything
- Branch as `<type>/<description>`, for example `feat/risk-level-history`
- Conventional commit messages, `<type>(<optional scope>): <description>`, with type one of `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style` or `test` _(enforced)_
- Pull request titles use the same format, because pull requests are squash-merged and the title becomes the commit on `main`. Claude Code blocks `gh pr create` and `gh pr edit` with a non-conforming `--title`
