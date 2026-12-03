# shellcheck shell=sh
# Fails when a title does not follow Conventional Commits: <type>(<optional scope>): <description>
# Used by the commit-msg hook, which exempts merge and fixup commits first, and by the
# Claude Code hooks for pull request titles, which have no exemptions. See docs/conventions.md
# Usage: sh scripts/check-conventional-title.sh "<title>"

if printf '%s\n' "$1" | grep -Eq '^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([a-z0-9-]+\))?!?: [^ ]'; then
  exit 0
fi

echo "Must follow Conventional Commits: <type>(<optional scope>): <description>" >&2
echo "Types: build, chore, ci, docs, feat, fix, perf, refactor, revert, style, test" >&2
echo "Got: $1" >&2
exit 1
