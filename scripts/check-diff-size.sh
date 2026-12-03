#!/usr/bin/env bash
# Fails when a branch changes more than MAX_LINES lines or MAX_FILES files against its base,
# not counting tests, docs and the lockfile. In a stack, the base is the branch below.
# Usage: scripts/check-diff-size.sh [base] [head]   (defaults: origin/main HEAD)
# Used by the Claude Code hooks and by CI, see docs/harness.md.
set -euo pipefail

base="${1:-origin/main}"
head="${2:-HEAD}"
max_lines="${MAX_LINES:-400}"
max_files="${MAX_FILES:-15}"
pathspec=(. ':!test' ':!docs' ':!adr' ':!*.md' ':!package-lock.json')

lines=$(git diff --numstat "$base...$head" -- "${pathspec[@]}" | awk '{ s += $1 + $2 } END { print s + 0 }')
files=$(git diff --name-only "$base...$head" -- "${pathspec[@]}" | wc -l | tr -d ' ')

if (( lines > max_lines || files > max_files )); then
  echo "$head changes $lines lines in $files files against $base, not counting tests and docs (limit $max_lines lines, $max_files files)." >&2
  exit 1
fi
