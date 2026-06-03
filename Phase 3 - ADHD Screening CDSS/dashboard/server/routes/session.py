"""
session.py — Flask blueprint for the psychologist intake form.

Routes
------
GET  /          Intake form (or redirect to game1 if a session is active).
POST /session/start   Create a new session from intake form data, redirect to /waiting.
GET  /waiting         "Waiting for patient" page — shows the patient URL.
GET  /session-complete  End-of-games page shown on the patient's device.
"""

import os
import json
import socket
from datetime import datetime, timezone

from flask import (
    Blueprint,
    current_app,
    make_response,
    redirect,
    render_template,
    request,
    url_for,
)

bp = Blueprint("session", __name__)


def _get_lan_ip() -> str:
    """Return the machine's primary LAN IP (the address used to reach the
    internet, which is also the address reachable by other LAN devices)."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


# ── Intake form (psychologist only) ──────────────────────────────────────────

@bp.route("/")
def index():
    """Psychologist intake form — always shown at the root URL."""
    port = current_app.config.get("FLASK_PORT", 5000)
    lan_ip = _get_lan_ip()
    return render_template("intake.html", lan_ip=lan_ip, port=port)


# ── Helpers ──────────────────────────────────────────────────────────────────

_GAME_ORDER = ["game1", "game2", "game3", "game4"]
_GAME_IDS   = {"game1": "g1", "game2": "g2", "game3": "g3", "game4": "g4"}


def _next_game(games_completed: list):
    """Return the folder name of the first incomplete game, or None if all done."""
    for g in _GAME_ORDER:
        if _GAME_IDS[g] not in games_completed:
            return g
    return None


# ── Patient entry point ───────────────────────────────────────────────────────

@bp.route("/play")
def play():
    """
    Canonical patient entry point — always redirects to the correct next game.
    Share http://<LAN-IP>:<port>/play with the patient.

    - No active session  →  "please wait" page (auto-refreshes every 5 s)
    - Session active, games remaining  →  redirect to next incomplete game
    - All games done  →  redirect to /session-complete
    """
    store = current_app.config["SESSION_STORE"]
    current_id = store.get("current_session_id")

    if not current_id or current_id not in store["sessions"]:
        return render_template("patient_waiting.html")

    sess = store["sessions"][current_id]
    completed = sess.get("games_completed", [])
    next_game = _next_game(completed)

    if next_game is None:
        return redirect("/session-complete")

    resp = make_response(redirect(f"/games/{next_game}/index.html"))
    resp.set_cookie("adhd_session_id", current_id, samesite="Lax", httponly=True)
    return resp


# ── Create session ───────────────────────────────────────────────────────────

@bp.route("/session/start", methods=["POST"])
def start_session():
    """
    Accept the intake form, create a session record, redirect to /waiting.

    Form fields
    -----------
    patient_name : str  — used in the saved filename and displayed in the dashboard
    age          : integer
    gender       : "0" (male) | "1" (female) | "2" (other/prefer not to say)
    """
    store = current_app.config["SESSION_STORE"]

    # Build session record.
    now = datetime.now(timezone.utc)
    session_id = now.strftime("%Y%m%d_%H%M%S")

    patient_name = request.form.get("patient_name", "").strip() or "unknown"
    age_raw = request.form.get("age", "").strip()
    gender_raw = request.form.get("gender", "0").strip()

    try:
        age = int(age_raw)
    except ValueError:
        age = None

    try:
        gender = int(gender_raw)
    except ValueError:
        gender = 0

    session_data = {
        "session_id": session_id,
        "submitted_at": now.isoformat(),
        "patient_name": patient_name,
        "age": age,
        "gender": gender,
        "platform_desktop": None,      # filled by /api/features/g1 from UA
        "features": {},
        "games_completed": [],
    }

    store["sessions"][session_id] = session_data
    store["current_session_id"] = session_id

    resp = make_response(redirect(url_for("session.waiting")))
    resp.set_cookie(
        "adhd_session_id",
        session_id,
        samesite="Lax",
        httponly=True,
    )
    return resp


# ── Waiting page ─────────────────────────────────────────────────────────────

@bp.route("/waiting")
def waiting():
    """
    Shown to the psychologist after intake submission.
    Displays the patient URL (http://<LAN-IP>:<port>) prominently so the
    psychologist can share it with the patient.
    """
    port = current_app.config.get("FLASK_PORT", 5000)
    lan_ip = _get_lan_ip()
    patient_url = f"http://{lan_ip}:{port}/play"
    return render_template("waiting.html", patient_url=patient_url, lan_ip=lan_ip, port=port)


# ── Session complete ─────────────────────────────────────────────────────────

@bp.route("/session-complete")
def session_complete():
    """
    Shown on the patient's device after all 4 games are finished.
    The session JSON has already been saved by the /api/features/g4 endpoint.
    Guard: if not all games are done, redirect back to /play (prevents the
    patient from navigating here early, which would clear the active session).
    """
    store = current_app.config["SESSION_STORE"]
    current_id = store.get("current_session_id")

    if current_id and current_id in store["sessions"]:
        completed = store["sessions"][current_id].get("games_completed", [])
        if _next_game(completed) is not None:
            return redirect("/play")

    # All games done — clear the session and show the completion screen.
    store["current_session_id"] = None
    return render_template("session_complete.html", session_id=current_id or "")
