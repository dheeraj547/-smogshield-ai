#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi

source .venv/bin/activate
pip install -r backend/requirements.txt --quiet
pytest backend/tests/test_api.py
echo "Starting SmogShield AI at http://127.0.0.1:8000 ..."
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
