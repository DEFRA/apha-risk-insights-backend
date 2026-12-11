#!/usr/bin/env bash
# After `gh stack submit`, checks the title of every open pull request in the stack.
# Without a terminal, gh stack submit makes up titles, and check-pr-title.sh never sees them.
# PRs are squash-merged, so each title becomes a commit on main and must follow Conventional Commits.
# Unlike commit messages, titles starting Merge or fixup! are not exempt.
# A title that cannot be looked up is reported too, so no pull request goes unchecked.
# Exit code 2 sends the titles back to Claude to fix with `gh pr edit --title`.
# A failure is recorded in the harness event log, see docs/harness.md.

input=$(cat)
command=$(printf '%s' "$input" | node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => process.stdout.write(JSON.parse(s).tool_input?.command ?? ""))')

[[ "$command" =~ gh[[:space:]]+stack[[:space:]]+submit ]] || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

checks=$(printf '%s' "$input" | node .claude/hooks/list-size-checks.js)
error_file=$(mktemp)
failures=""
lookup_failures=""

while read -r _ head; do
  [[ -n "$head" ]] || continue
  if ! pr=$(gh pr view "$head" --json number,title --template '{{.number}} {{.title}}' 2>"$error_file"); then
    error=$(grep -m 1 . "$error_file")
    # A branch that gh stack submit opened no pull request for has no title to check
    [[ "$error" == *"no pull requests found"* ]] && continue
    lookup_failures+="$head: ${error:-gh pr view failed}"$'\n'
    continue
  fi
  number=${pr%% *}
  title=${pr#* }
  if ! sh scripts/check-conventional-title.sh "$title" 2>/dev/null; then
    failures+="#$number ($head): $title"$'\n'
  fi
done <<< "$checks"

rm -f "$error_file"
[[ -n "$failures" || -n "$lookup_failures" ]] || exit 0

if [[ -n "$failures" ]]; then
  node scripts/log-harness-event.js --layer claude-hook --check check-stack-pr-titles --outcome blocked --rule conventional-commits --detail "${failures%%$'\n'*}" <<< "$input" 2>/dev/null
  echo "These pull request titles do not follow Conventional Commits. PRs are squash-merged, so each title becomes a commit on main:" >&2
  printf '%s' "$failures" >&2
  echo "Fix each one with gh pr edit <number> --title \"<type>(<optional scope>): <description>\"." >&2
fi
if [[ -n "$lookup_failures" ]]; then
  echo "Could not look up the pull request title for these branches, so they were not checked:" >&2
  printf '%s' "$lookup_failures" >&2
  echo "Check each title with gh pr view <branch> and fix it with gh pr edit if needed." >&2
fi
exit 2
