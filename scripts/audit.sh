#!/usr/bin/env bash
# Looks up the pinned dependencies in public advisory databases. Needs the network,
# cargo-audit 0.23.0 and risk-engine/requirements-checks.txt.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Rust"
cargo audit
cargo audit --file exercises/Cargo.lock
echo "== Python"
"${PYTHON_BIN:-.venv/bin}/pip-audit" --requirement risk-engine/requirements.txt --no-deps --disable-pip
echo "== Web app"
pnpm --dir app audit
