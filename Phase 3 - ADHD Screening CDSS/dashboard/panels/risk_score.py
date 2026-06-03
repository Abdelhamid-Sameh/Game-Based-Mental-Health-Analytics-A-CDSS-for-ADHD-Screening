"""
Panel 2 — Aggregate Risk Score.

Displays the logistic regression output probability as an SVG arc gauge,
a plain-language label, and a mandatory clinical disclaimer.

The model output is NEVER presented as a hard diagnosis or hard binary label.
"""

import math
import streamlit as st


def _arc_gauge_html(probability: float) -> str:
    """Return a self-contained SVG arc gauge as an HTML string."""
    pct     = probability * 100
    R       = 80
    cx, cy  = 100, 105
    start   = 210          # degrees
    sweep   = 300          # total arc span
    filled  = (pct / 100) * sweep

    def to_rad(d):
        return (d - 90) * math.pi / 180

    def pt(deg):
        a = to_rad(deg)
        return cx + R * math.cos(a), cy + R * math.sin(a)

    sx, sy   = pt(start)
    ex, ey   = pt(start + sweep)
    fx, fy   = pt(start + filled)

    la_track  = 1 if sweep  > 180 else 0
    la_filled = 1 if filled > 180 else 0

    if pct >= 70:
        color, label, label_color, bg, border = (
            "#c53030", "Elevated concern", "#c53030", "#fff5f5", "#fc8181")
    elif pct >= 50:
        color, label, label_color, bg, border = (
            "#b7791f", "Moderate concern", "#b7791f", "#fffff0", "#f6e05e")
    else:
        color, label, label_color, bg, border = (
            "#276749", "Low concern",      "#276749", "#f0fff4", "#68d391")

    filled_path = (
        f'<path d="M {fx:.2f} {fy:.2f} A {R} {R} 0 {la_filled} 0 {sx:.2f} {sy:.2f}"'
        f' fill="none" stroke="{color}" stroke-width="14" stroke-linecap="round"/>'
        if filled > 1 else ""
    )

    # tick markers at 0 %, 50 %, 100 %
    ticks_svg = ""
    for v, txt in [(0, "0"), (50, "50"), (100, "100")]:
        tx, ty = pt(start + (v / 100) * sweep)
        ticks_svg += (
            f'<circle cx="{tx:.1f}" cy="{ty:.1f}" r="3" fill="#cbd5e0"/>'
        )

    label0x, label0y = pt(start)
    label100x, label100y = pt(start + sweep)

    return f"""
<div style="display:flex;flex-direction:column;align-items:center;gap:12px;">
  <svg width="200" height="175" viewBox="0 0 200 185"
       style="overflow:visible;">
    <!-- track -->
    <path d="M {sx:.2f} {sy:.2f} A {R} {R} 0 {la_track} 1 {ex:.2f} {ey:.2f}"
          fill="none" stroke="#e2e8f0" stroke-width="14" stroke-linecap="round"/>
    <!-- filled arc -->
    {filled_path}
    {ticks_svg}
    <!-- axis labels -->
    <text x="{label0x-4:.1f}" y="{label0y+16:.1f}" text-anchor="middle"
          font-size="9" fill="#718096" font-family="ui-sans-serif,sans-serif">0</text>
    <text x="{cx}" y="{cy - R - 12}"  text-anchor="middle"
          font-size="9" fill="#718096" font-family="ui-sans-serif,sans-serif">50</text>
    <text x="{label100x+4:.1f}" y="{label100y+16:.1f}" text-anchor="middle"
          font-size="9" fill="#718096" font-family="ui-sans-serif,sans-serif">100</text>
    <!-- centre percentage -->
    <text x="{cx}" y="{cy+8}" text-anchor="middle"
          font-size="34" font-weight="700" fill="#1a202c"
          font-family="ui-sans-serif,sans-serif">{pct:.1f}%</text>
    <text x="{cx}" y="{cy+26}" text-anchor="middle"
          font-size="11" fill="#718096"
          font-family="ui-sans-serif,sans-serif">probability</text>
  </svg>

  <!-- label badge -->
  <div style="background:{bg};border:2px solid {border};border-radius:10px;
              padding:8px 24px;text-align:center;">
    <div style="font-size:15px;font-weight:700;color:{label_color};">{label}</div>
    <div style="font-size:12px;color:#718096;margin-top:2px;">
      Model probability:&nbsp;
      <span style="font-family:'DM Mono',monospace;font-weight:600;">
        {pct:.1f}%
      </span>
    </div>
  </div>
</div>
"""


def render(probability: float) -> None:
    st.subheader("Aggregate Risk Score")

    pct = probability * 100

    col_gauge, col_detail = st.columns([1, 1.8], gap="large")

    with col_gauge:
        st.markdown(_arc_gauge_html(probability), unsafe_allow_html=True)

    with col_detail:
        # Threshold legend
        st.markdown(
            """
<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">
  <div style="font-size:14px;font-weight:800;text-transform:uppercase;
              letter-spacing:.08em;color:#4a5568;margin-bottom:4px;">
    Score thresholds
  </div>
  <div style="display:flex;gap:12px;">
    <div style="flex:1;background:#f0fff4;border:1.5px solid #68d391;border-radius:10px;
                padding:12px 14px;">
      <div style="font-size:17px;font-weight:700;color:#276749;">Low</div>
      <div style="font-size:14px;color:#4a5568;margin-top:2px;">&lt; 50%</div>
    </div>
    <div style="flex:1;background:#fffff0;border:1.5px solid #f6e05e;border-radius:10px;
                padding:12px 14px;">
      <div style="font-size:17px;font-weight:700;color:#b7791f;">Moderate</div>
      <div style="font-size:14px;color:#4a5568;margin-top:2px;">50 – 70%</div>
    </div>
    <div style="flex:1;background:#fff5f5;border:1.5px solid #fc8181;border-radius:10px;
                padding:12px 14px;">
      <div style="font-size:17px;font-weight:700;color:#c53030;">Elevated</div>
      <div style="font-size:14px;color:#4a5568;margin-top:2px;">&gt; 70%</div>
    </div>
  </div>
</div>
            """,
            unsafe_allow_html=True,
        )

        # Screening label
        if pct >= 70:
            label, lc = "Elevated screening indicator", "#c53030"
        elif pct >= 50:
            label, lc = "Moderate screening indicator", "#b7791f"
        else:
            label, lc = "Low screening indicator", "#276749"

        st.markdown(
            f"<p style='font-size:1.1rem;font-weight:700;color:{lc};"
            f"margin-bottom:.25rem'>{label}</p>",
            unsafe_allow_html=True,
        )

        # Disclaimer
        st.info(
            "⚕️  **This is a screening aid, not a diagnosis. "
            "Clinical judgement is required.**  "
            "This proof-of-concept system uses a statistical learning model trained "
            "on a small pilot dataset (N ≤ 50). Results must be interpreted by a "
            "qualified clinician and must not be used as a standalone diagnostic tool."
        )
