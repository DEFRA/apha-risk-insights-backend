#!/usr/bin/env bash
# Blocks `gh pr create` and `gh stack submit` when a pull request would be too big to review.
# Each branch is measured against the branch below it in its stack, or against main.
# Exit code 2 sends the reason back to Claude. Only a person opens a pull request over the limit.
# A block is recorded in the harness event log, see docs/harness.md.

input=$(cat)
checks=$(printf '%s' "$input" | node "$(dirname "$0")/list-size-checks.js")

[[ -n "$checks" ]] || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

failures=""
while read -r base head; do
  if ! output=$(scripts/check-diff-size.sh "$base" "$head" 2>&1); then
    failures+="$output"$'\n'
  fi
done <<< "$checks"

[[ -n "$failures" ]] || exit 0

node scripts/log-harness-event.js --layer claude-hook --check check-pr-size --outcome blocked --rule pr-size --detail "${failures%%$'\n'*}" <<< "$input" 2>/dev/null
printf '%s' "$failures" >&2
echo "Split the work into stacked pull requests with gh stack, each a slice that leaves its base working. See docs/conventions.md." >&2
echo "If it cannot be split, stop and ask a person to open the pull request." >&2
exit 2
