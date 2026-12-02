#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="${1:-$(pwd)}"
cd "$PROJECT_ROOT"

# Verifies that git working directory has no uncommitted changes (ignoring .squad-state-*.json)
STATUS=$(git status --porcelain -- ':!.squad-state-*.json')
if [ -n "$STATUS" ]; then
  echo "❌ Git working directory is dirty:"
  echo "$STATUS"
  exit 1
fi

echo "✅ Git working directory is clean."
exit 0
