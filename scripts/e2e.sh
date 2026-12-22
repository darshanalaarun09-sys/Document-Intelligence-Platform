#!/usr/bin/env bash
set -euo pipefail

# Basic smoke test against a running backend (defaults to http://localhost:8000)
API_URL="${API_URL:-http://localhost:8000}"

echo "Checking /health at ${API_URL}/health ..."
curl -fsS "${API_URL}/health"
echo ""
echo "Health check passed. Run full automated suites via:"
echo "  cd backend && pytest -q"
echo "  cd frontend && npm test"
