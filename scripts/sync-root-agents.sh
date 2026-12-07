#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
kernel="$root/kernel/AGENTS.md"
target="$root/AGENTS.md"

if [[ "${1:-}" == "--check" ]]; then
  if ! diff -u "$kernel" "$target" >/dev/null; then
    printf 'AGENTS.md is out of sync with kernel/AGENTS.md. Run scripts/sync-root-agents.sh\n' >&2
    exit 1
  fi
  exit 0
fi

cp "$kernel" "$target"
printf 'Synced AGENTS.md from kernel/AGENTS.md\n'
