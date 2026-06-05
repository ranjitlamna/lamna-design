#!/usr/bin/env sh
# Quick health checks after deploy. Requires curl and a reachable API base.
set -e
BASE="${1:-http://127.0.0.1:4000}"
echo "Smoke: GET $BASE/healthz (or /api/health) …"
if curl -fsS "$BASE/healthz" >/dev/null 2>&1; then
  echo "OK /healthz"
  exit 0
fi
if curl -fsS "$BASE/api/health" >/dev/null 2>&1; then
  echo "OK /api/health"
  exit 0
fi
echo "FAIL: no health endpoint responded. Adjust BASE or add a /healthz route on your fork."
exit 1
