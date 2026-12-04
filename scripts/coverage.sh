#!/usr/bin/env bash
# Measures what the unit tests execute. Needs cargo-llvm-cov 0.9.3 with the
# llvm-tools-preview component, and risk-engine/requirements-checks.txt.
set -euo pipefail
cd "$(dirname "$0")/.."

# The programs run in LiteSVM as SBF binaries, which this tool cannot follow, so only
# the shared math is measured on the Rust side.
echo "== Rust math"
cargo llvm-cov --package solend-math --summary-only
echo "== Python"
COVERAGE_FILE=target/.coverage "${PYTHON_BIN:-.venv/bin}/pytest" -q risk-engine \
  --cov="$PWD/risk-engine/solend_risk" --cov-branch --cov-report=term
echo "== Web app"
pnpm --dir app coverage
