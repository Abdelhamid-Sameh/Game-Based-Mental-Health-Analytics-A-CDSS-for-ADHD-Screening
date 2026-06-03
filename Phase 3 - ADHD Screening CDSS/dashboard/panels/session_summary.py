"""
Panel 1 — Session Summary.

Displays patient metadata with an avatar card, game completion badges,
and a clean chip grid for key fields.
Deliberately excludes: pss10_score, asrs_score, asrs_label.
"""

import streamlit as st
from datetime import datetime


_GENDER_LABELS   = {0: "Male", 1: "Female", 2: "Other / prefer not to say"}
_PLATFORM_LABELS = {1: "Desktop / laptop", 0: "Mobile / tablet"}
_GAME_LABELS = {
    "g1": "G1 — Whack-a-Mole",
    "g2": "G2 — Memory Match",
    "g3": "G3 — Stroop",
    "g4": "G4 — Digit Span",
}


def _initials(name: str) -> str:
    parts = (name or "").split()
    if len(parts) >= 2:
        return (parts[0][0] + parts[-1][0]).upper()
    return (name[:2] if name else "??").upper()


def render(session: dict) -> None:
    st.subheader("Patient Summary")

    sid           = session.get("session_id", "—")
    submitted_raw = session.get("submitted_at", "")
    patient_name  = session.get("patient_name", "—") or "—"
    age           = session.get("age", "—")
    gender_code   = session.get("gender")
    platform_code = session.get("platform_desktop")
    games_done    = session.get("games_completed", [])

    try:
        dt        = datetime.fromisoformat(submitted_raw)
        submitted = dt.strftime("%d %b %Y  ·  %H:%M UTC")
    except Exception:
        submitted = submitted_raw or "—"

    gender_label   = _GENDER_LABELS.get(gender_code, "—")
    platform_label = _PLATFORM_LABELS.get(platform_code, "Unknown")
    initials       = _initials(patient_name)
    sid_short      = sid[:24] + "…" if len(str(sid)) > 24 else sid

    # ── Game completion badges ────────────────────────────────────────────────
    badge_html = ""
    for gid in ["g1", "g2", "g3", "g4"]:
        done  = gid in games_done
        label = _GAME_LABELS.get(gid, gid.upper())
        bg    = "#f0fff4" if done else "#f7fafc"
        border= "#68d391" if done else "#e2e8f0"
        color = "#276749" if done else "#a0aec0"
        check = "✓ " if done else ""
        badge_html += (
            f"<div style='background:{bg};border:1px solid {border};"
            f"border-radius:6px;padding:3px 10px;font-size:11px;"
            f"font-weight:700;color:{color};white-space:nowrap;'>"
            f"{check}{label}</div>"
        )

    # ── Main patient card ─────────────────────────────────────────────────────
    st.markdown(
        f"""
<div style="display:flex;align-items:flex-start;gap:20px;
            background:#ffffff;border:1px solid #dce3ed;
            border-radius:14px;padding:20px 24px;">

  <!-- Avatar -->
  <div style="width:60px;height:60px;border-radius:14px;
              background:#3182ce;display:flex;align-items:center;
              justify-content:center;flex-shrink:0;">
    <span style="font-size:22px;font-weight:700;color:#fff;">{initials}</span>
  </div>

  <!-- Name + meta -->
  <div style="flex:1;min-width:0;">
    <div style="font-size:20px;font-weight:700;color:#1a202c;margin-bottom:3px;">
      {patient_name}
    </div>
    <div style="font-size:13px;color:#718096;margin-bottom:12px;">
      {age} yrs &nbsp;·&nbsp; {gender_label} &nbsp;·&nbsp; {platform_label}
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;">
      {badge_html}
    </div>
  </div>

  <!-- Session meta -->
  <div style="text-align:right;flex-shrink:0;">
    <div style="font-size:10px;font-weight:800;text-transform:uppercase;
                letter-spacing:.08em;color:#718096;margin-bottom:3px;">Session</div>
    <div style="font-size:11px;font-family:'DM Mono',monospace;
                color:#718096;word-break:break-all;">{sid_short}</div>
    <div style="font-size:11px;color:#718096;margin-top:6px;">{submitted}</div>
  </div>

</div>
        """,
        unsafe_allow_html=True,
    )

    st.markdown("<div style='height:.5rem'></div>", unsafe_allow_html=True)

    # ── Chip grid ─────────────────────────────────────────────────────────────
    def _chip(label: str, value: str) -> str:
        return (
            f"<div style='background:#f7fafc;border:1px solid #e2e8f0;"
            f"border-radius:10px;padding:10px 14px;'>"
            f"<div style='font-size:10px;font-weight:800;text-transform:uppercase;"
            f"letter-spacing:.08em;color:#718096;margin-bottom:3px;'>{label}</div>"
            f"<div style='font-size:14px;font-weight:600;color:#1a202c;'>{value}</div>"
            f"</div>"
        )

    games_str = f"{len(games_done)} / 4"
    chips_html = (
        "<div style='display:grid;grid-template-columns:repeat(4,1fr);gap:10px;'>"
        + _chip("Age",        str(age) if age is not None else "—")
        + _chip("Gender",     gender_label)
        + _chip("Platform",   platform_label)
        + _chip("Games done", games_str)
        + "</div>"
    )
    st.markdown(chips_html, unsafe_allow_html=True)
