"""
api.py — Flask blueprint for the game feature collection API.

Routes
------
POST /api/features/g1   Receive game1_log, compute G1 features, store in session.
POST /api/features/g2   Receive game2_log, compute G2 features, store in session.
POST /api/features/g3   Receive pre-computed G3 features dict, store in session.
POST /api/features/g4   Receive pre-computed G4 features dict, store in session
                        and save the final session JSON to disk.

All endpoints return JSON:  {"ok": true}  on success,
                            {"ok": false, "error": "..."}  on failure.
"""

import json
import os
import re
from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request

# G1 and G2 features are now computed in JavaScript (g1-features.js / g2-features.js)
# using the same logic as the Phase 1 results.html — no Python extraction needed.

bp = Blueprint("api", __name__, url_prefix="/api")


# ── Helper: look up the current active session ────────────────────────────────

def _get_active_session():
    """Return (session_id, session_dict) or (None, None) if nothing is active."""
    store = current_app.config["SESSION_STORE"]
    sid = store.get("current_session_id")
    if not sid:
        return None, None
    sess = store["sessions"].get(sid)
    return sid, sess


# ── Helper: detect platform from User-Agent string ───────────────────────────

def _platform_desktop(user_agent: str) -> int:
    """
    Return 1 if the User-Agent suggests a desktop browser, 0 otherwise.
    Matches the covariate definition used during Phase 2 training.
    """
    ua = user_agent.lower()
    mobile_patterns = r"(android|iphone|ipad|mobile|tablet)"
    return 0 if re.search(mobile_patterns, ua) else 1


# ── Helper: save session JSON to disk ────────────────────────────────────────

def _safe_name(raw: str) -> str:
    """
    Convert a patient name to a filesystem-safe slug.
    Keeps letters, digits, spaces (→ underscores), and hyphens.
    Example: "Ahmed Hassan"  →  "ahmed_hassan"
    """
    slug = re.sub(r"[^\w\s-]", "", raw, flags=re.UNICODE)
    slug = slug.strip().lower()
    slug = re.sub(r"[\s_]+", "_", slug)
    return slug or "unknown"


def _save_session_json(session_id: str, session_data: dict):
    sessions_dir = current_app.config["SESSIONS_DIR"]
    os.makedirs(sessions_dir, exist_ok=True)

    name_slug = _safe_name(session_data.get("patient_name", ""))
    age = session_data.get("age", "na")
    filename = f"{name_slug}_{age}_{session_id}.json"

    path = os.path.join(sessions_dir, filename)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(session_data, fh, indent=2, ensure_ascii=False)
    current_app.logger.info("Session saved: %s", path)


# ── G1 endpoint ───────────────────────────────────────────────────────────────

@bp.route("/features/g1", methods=["POST"])
def features_g1():
    """
    Accepts:  {"game1_features": {...pre-computed feature dict...}}
    Features are computed in JavaScript by games/js/g1-features.js using
    the same logic as the Phase 1 results.html — stored directly here.
    Also records platform_desktop from the request User-Agent (since the
    patient's device sends this request, it reflects the actual platform).
    """
    sid, sess = _get_active_session()
    if sess is None:
        return jsonify(ok=False, error="No active session"), 400

    body = request.get_json(silent=True) or {}
    g1_features = body.get("game1_features", {})

    sess["features"].update(g1_features)
    if "g1" not in sess["games_completed"]:
        sess["games_completed"].append("g1")

    # Record platform from the patient's User-Agent.
    ua = request.headers.get("User-Agent", "")
    sess["platform_desktop"] = _platform_desktop(ua)

    return jsonify(ok=True)


# ── G2 endpoint ───────────────────────────────────────────────────────────────

@bp.route("/features/g2", methods=["POST"])
def features_g2():
    """
    Accepts:  {"game2_features": {...pre-computed feature dict...}}
    Features are computed in JavaScript by games/js/g2-features.js using
    the same logic as the Phase 1 results.html — stored directly here.
    """
    sid, sess = _get_active_session()
    if sess is None:
        return jsonify(ok=False, error="No active session"), 400

    body = request.get_json(silent=True) or {}
    g2_features = body.get("game2_features", {})

    sess["features"].update(g2_features)
    if "g2" not in sess["games_completed"]:
        sess["games_completed"].append("g2")

    return jsonify(ok=True)


# ── G3 endpoint ───────────────────────────────────────────────────────────────

@bp.route("/features/g3", methods=["POST"])
def features_g3():
    """
    Accepts:  {"game3_features": {...computed dict...}, "game3_log": [...], "game3_meta": {...}}
    Game 3 computes its own features in JavaScript (feature-calculator.js).
    We store the pre-computed feature dict directly.
    The log and meta are accepted but not stored (raw data not needed for analysis).
    """
    sid, sess = _get_active_session()
    if sess is None:
        return jsonify(ok=False, error="No active session"), 400

    body = request.get_json(silent=True) or {}
    g3_features = body.get("game3_features", {})

    # Strip the quality_checks sub-dict if the game included it — it is not
    # a model feature and the model expects a flat feature row.
    g3_features.pop("g3_quality_checks", None)

    sess["features"].update(g3_features)
    if "g3" not in sess["games_completed"]:
        sess["games_completed"].append("g3")

    return jsonify(ok=True)


# ── G4 endpoint ───────────────────────────────────────────────────────────────

@bp.route("/features/g4", methods=["POST"])
def features_g4():
    """
    Accepts:  {"game4_features": {...computed dict...}, "game4_log": {...}}
    Game 4 computes its own features in JavaScript (game4.js calculateFeatures).
    After storing G4 features we assemble the full 36-feature row, add the
    covariates, and save the session JSON to disk.
    """
    sid, sess = _get_active_session()
    if sess is None:
        return jsonify(ok=False, error="No active session"), 400

    body = request.get_json(silent=True) or {}
    g4_features = body.get("game4_features", {})

    sess["features"].update(g4_features)
    if "g4" not in sess["games_completed"]:
        sess["games_completed"].append("g4")

    # ── Assemble the final flat feature row ───────────────────────────────────
    # Add covariates that belong in the model input.
    feature_row = dict(sess["features"])
    feature_row["age"] = sess.get("age")
    feature_row["gender"] = sess.get("gender")
    feature_row["platform_desktop"] = sess.get("platform_desktop", 0)

    # Build the JSON payload that the Streamlit dashboard will load.
    payload = {
        "session_id": sess["session_id"],
        "submitted_at": sess["submitted_at"],
        "patient_name": sess.get("patient_name", ""),
        "age": sess.get("age"),
        "gender": sess.get("gender"),
        "platform_desktop": sess.get("platform_desktop", 0),
        "features": feature_row,
        "games_completed": sess["games_completed"],
    }

    try:
        _save_session_json(sess["session_id"], payload)
    except Exception as exc:
        current_app.logger.exception("Failed to save session JSON")
        return jsonify(ok=False, error=str(exc)), 500

    return jsonify(ok=True)
