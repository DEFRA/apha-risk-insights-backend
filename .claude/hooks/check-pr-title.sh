#!/usr/bin/env bash
# Blocks `gh pr create` and `gh pr edit` when --title is not a Conventional Commits message.
# PRs are squash-merged, so the title becomes the commit on main. Exit code 2 sends the reason back to Claude.
# Unlike commit messages, titles starting Merge or fixup! are not exempt.
# A block is recorded in the harness event log, see docs/harness.md.

input=$(cat)
title=$(printf '%s' "$input" | node "$(dirname "$0")/extract-pr-title.js")

[[ -n "$title" ]] || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

if ! output=$(sh scripts/check-conventional-title.sh "$title" 2>&1); then
  node scripts/log-harness-event.js --layer claude-hook --check check-pr-title --outcome blocked --rule conventional-commits <<< "$input" 2>/dev/null
  echo "PR titles become the squash commit on main, so they must follow Conventional Commits." >&2
  echo "$output" >&2
  exit 2
fi
