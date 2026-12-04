#!/usr/bin/env bash
# Rejects staged content that looks like a key, a token or a personal path.
set -euo pipefail
pattern='BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|\[([0-9]{1,3}, ?){63}[0-9]{1,3}\]|/Users/[a-z]|/home/[a-z]+/|@gmail\.com'
if git diff --cached -U0 -- . ':!scripts/check-secrets.sh' | grep -nE "^\+.*($pattern)"; then
  echo "Possible secret or personal path in staged content." >&2
  exit 1
fi
if git diff --cached --name-only | grep -E '(keypair\.json|(^|/)id\.json|(^|/)\.env($|\.))'; then
  echo "Key or environment file staged." >&2
  exit 1
fi
echo "No secret found in staged content."
