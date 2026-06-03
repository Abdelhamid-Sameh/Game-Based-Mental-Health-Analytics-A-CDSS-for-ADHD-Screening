"""
app.py — Phase 3 local game server (Component A).

Serves the 4 browser-based games on the psychologist's LAN so the patient
can play from any device on the same network.  Collects features from each
game via REST endpoints and saves a session JSON when all 4 games are done.

Usage
-----
    python dashboard/server/app.py          # default: port 5000
    FLASK_PORT=5001 python dashboard/server/app.py

The patient navigates to:
    http://<psychologist-machine-LAN-IP>:<port>

The psychologist's intake form is at the same URL (served when no session is
active).  After intake the psychologist is shown the patient URL on /waiting.
"""

import os
import sys
import logging

from flask import Flask, send_from_directory

# Ensure the dashboard package is importable when this file is run directly.
_HERE = os.path.dirname(os.path.abspath(__file__))
_DASHBOARD_ROOT = os.path.dirname(_HERE)          # dashboard/
_PROJECT_ROOT = os.path.dirname(_DASHBOARD_ROOT)  # repo root

for _p in [_HERE, _DASHBOARD_ROOT]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

from routes.session import bp as session_bp
from routes.api import bp as api_bp

# ── Paths ────────────────────────────────────────────────────────────────────

# When frozen by PyInstaller, _MEIPASS is read-only; write sessions next to
# the .exe instead (sys.executable points to the .exe in that case).
if getattr(sys, "frozen", False):
    _WRITABLE_ROOT = os.path.dirname(sys.executable)
else:
    _WRITABLE_ROOT = _PROJECT_ROOT

GAMES_DIR = os.path.join(_PROJECT_ROOT, "games")
SESSIONS_DIR = os.path.join(_WRITABLE_ROOT, "sessions")
TEMPLATES_DIR = os.path.join(_HERE, "templates")

# ── App factory ───────────────────────────────────────────────────────────────

def create_app() -> Flask:
    app = Flask(__name__, template_folder=TEMPLATES_DIR)

    # Secret key for signed cookies (random per run — fine for local use).
    app.secret_key = os.urandom(24)

    port = int(os.environ.get("FLASK_PORT", 5000))
    app.config["FLASK_PORT"] = port
    app.config["SESSIONS_DIR"] = SESSIONS_DIR

    # ── In-memory session store ───────────────────────────────────────────────
    # Holds at most one active session at a time (single-psychologist use case).
    # Structure:
    #   {
    #     "current_session_id": str | None,
    #     "sessions": { session_id: { ...session data... } },
    #   }
    app.config["SESSION_STORE"] = {
        "current_session_id": None,
        "sessions": {},
    }

    # ── Blueprints ────────────────────────────────────────────────────────────
    app.register_blueprint(session_bp)
    app.register_blueprint(api_bp)

    # ── Static game files ─────────────────────────────────────────────────────
    # Serve every file under games/ at the URL /games/<path>.
    # Game entry pages (gameN/index.html) are guarded: the patient must have a
    # valid session cookie and must not skip ahead or replay a finished game.
    # All other assets (CSS, JS, images) are served freely.

    _GAME_ORDER = ["game1", "game2", "game3", "game4"]
    _GAME_IDS   = {"game1": "g1", "game2": "g2", "game3": "g3", "game4": "g4"}
    _PREREQ     = {"game1": None, "game2": "g1", "game3": "g2", "game4": "g3"}

    @app.route("/games/<path:filepath>")
    def serve_games(filepath):
        from flask import request, redirect

        parts = filepath.split("/")
        is_entry = (
            len(parts) == 2
            and parts[0] in _GAME_ORDER
            and parts[1] == "index.html"
        )

        if is_entry:
            game_name = parts[0]
            game_id   = _GAME_IDS[game_name]
            prereq    = _PREREQ[game_name]

            store      = app.config["SESSION_STORE"]
            current_id = store.get("current_session_id")
            cookie_id  = request.cookies.get("adhd_session_id")

            # Reject if no active session or cookie doesn't match.
            if not current_id or cookie_id != current_id:
                return redirect("/play")

            completed = store["sessions"][current_id].get("games_completed", [])

            # Reject if prerequisite game not yet finished.
            if prereq and prereq not in completed:
                return redirect("/play")

            # Reject if this game is already done — send to the next one.
            if game_id in completed:
                return redirect("/play")

        return send_from_directory(GAMES_DIR, filepath)

    # ── Logging ───────────────────────────────────────────────────────────────
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s  %(levelname)-8s  %(message)s",
        datefmt="%H:%M:%S",
    )

    return app


# ── Entry point ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import socket

    def _lan_ip():
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            s.close()
            return ip
        except Exception:
            return "127.0.0.1"

    port = int(os.environ.get("FLASK_PORT", 5000))
    lan_ip = _lan_ip()

    print()
    print("=" * 56)
    print("  ADHD Screening — Game Server")
    print("=" * 56)
    print(f"  Psychologist (intake):  http://localhost:{port}")
    print(f"  Patient URL (share):    http://{lan_ip}:{port}/play")
    print("=" * 56)
    print()

    app = create_app()
    app.run(host="0.0.0.0", port=port, debug=False)
