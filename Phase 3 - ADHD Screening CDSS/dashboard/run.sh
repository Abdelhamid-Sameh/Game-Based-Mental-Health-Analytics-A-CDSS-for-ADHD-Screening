#!/bin/bash
# run.sh — start the Phase 3 local system (game server + analysis dashboard).
#
# Usage:
#   bash dashboard/run.sh              # default ports: 5000 (Flask), 8501 (Streamlit)
#   FLASK_PORT=5001 bash dashboard/run.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FLASK_PORT="${FLASK_PORT:-5000}"

# ── Start game server ─────────────────────────────────────────────────────────
echo ""
echo "Starting game server on port ${FLASK_PORT}..."
FLASK_PORT="${FLASK_PORT}" python "${SCRIPT_DIR}/server/app.py" &
FLASK_PID=$!

# Brief pause so Flask is ready before Streamlit starts.
sleep 1

# ── Start analysis dashboard ──────────────────────────────────────────────────
echo "Starting analysis dashboard on port 8501..."
FLASK_PORT="${FLASK_PORT}" streamlit run "${SCRIPT_DIR}/dashboard.py" \
  --server.port 8501 \
  --server.headless true &
STREAMLIT_PID=$!

# ── Print URLs ────────────────────────────────────────────────────────────────
LAN_IP=$(python -c "
import socket
try:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.connect(('8.8.8.8', 80))
    print(s.getsockname()[0])
    s.close()
except Exception:
    print('127.0.0.1')
")

echo ""
echo "========================================================"
echo "  ADHD Screening System — Phase 3"
echo "========================================================"
echo "  Psychologist (intake form):  http://localhost:${FLASK_PORT}"
echo "  Analysis dashboard:          http://localhost:8501"
echo ""
echo "  *** Share with patient: ***"
echo "  http://${LAN_IP}:${FLASK_PORT}/play"
echo "========================================================"
echo ""
echo "Press Ctrl+C to stop both services."

# ── Wait and clean up ─────────────────────────────────────────────────────────
cleanup() {
  echo ""
  echo "Stopping services..."
  kill "${FLASK_PID}" 2>/dev/null || true
  kill "${STREAMLIT_PID}" 2>/dev/null || true
  exit 0
}
trap cleanup INT TERM

wait
