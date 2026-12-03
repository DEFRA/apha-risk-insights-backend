#!/usr/bin/env bash
# After `git commit` or `gh stack add`, warns Claude when the branch has grown past the pull request
# size limit, so it splits the work while building it rather than when opening the pull request.
# A warning only: it never blocks, and it is not logged. check-pr-size.sh enforces the limit.

input=$(cat)
checks=$(printf '%s' "$input" | node "$(dirname "$0")/list-size-checks.js" --on-commit)

[[ -n "$checks" ]] || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

read -r base head <<< "$checks"
output=$(scripts/check-diff-size.sh "$base" "$head" 2>&1) && exit 0

message="$output Stop adding to this branch and start the next slice with gh stack add. If this branch already holds more than one slice, ask the person how to split it. See docs/conventions.md."
node -e 'process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: process.argv[1] } }))' "$message"
