#!/usr/bin/env bash
# Runs every check required before merging into main.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Rust format"
cargo fmt --all --check
echo "== Rust lint"
cargo clippy --all-targets -- -D warnings
echo "== Anchor build"
# ANCHOR_BUILD_ARGS lets a machine reuse already installed platform tools.
# shellcheck disable=SC2086
NO_DNA=1 anchor build ${ANCHOR_BUILD_ARGS:-}
echo "== Rust tests"
cargo test

if [ -d risk-engine ]; then
  echo "== Python"
  PYTHON_BIN="${PYTHON_BIN:-.venv/bin}"
  "$PYTHON_BIN/ruff" check risk-engine
  "$PYTHON_BIN/ruff" format --check risk-engine
  "$PYTHON_BIN/pytest" -q risk-engine
fi

if [ -d app ]; then
  echo "== Web app"
  pnpm --dir app lint
  pnpm --dir app typecheck
  pnpm --dir app test
  pnpm --dir app build
fi
echo "All checks passed."
