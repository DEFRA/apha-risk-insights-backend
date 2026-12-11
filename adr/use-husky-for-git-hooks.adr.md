# Use husky for git hooks

## Status

Accepted

## Context

Git hooks were managed by the Python [pre-commit](https://pre-commit.com/) framework, which ran detect-secrets, `eslint --fix` and `prettier --write` on commit. Each developer had to install it with pip and run `pre-commit install`, so hooks were often missing. The hooks also changed files rather than rejecting the commit.

The apha-insights-backoffice repo uses husky and a shared agent harness: a commit-msg hook for Conventional Commits, a pre-commit hook that checks formatting and lint, and an event log of the rules that fire. We want the same standards in both services.

## Decision

We manage git hooks with husky. `npm install` sets them up through the `prepare` script. The pre-commit hook runs detect-secrets when it is installed, then `npm run format:check` and `npm run lint`, and rejects the commit on failure rather than fixing files. The commit-msg hook enforces Conventional Commits. We remove `.pre-commit-config.yaml` and keep `.secrets.baseline`.

## Consequences

- Hooks are installed for everyone who runs `npm install`, with no Python tooling.
- Hooks check rather than fix. Run `npm run format` and `npm run lint:js:fix` to fix.
- detect-secrets is optional locally: without it, the pre-commit hook warns and skips the check. CI does not run it.
- The hooks match apha-insights-backoffice, so the harness can be shared. See [docs/harness.md](../docs/harness.md).
