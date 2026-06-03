"""
Clinical Insight Summary — plain-language synthesis of SHAP attribution
and normal-range comparison. Placed after session summary.
"""

import numpy as np
import streamlit as st

from .feature_panel import FEATURE_LABELS, FEATURE_DIRECTIONS

_GAME_TAG = {
    "g1": ("Game 1", "#3182ce", "#ebf8ff"),   # CPT — blue
    "g2": ("Game 2", "#38a169", "#f0fff4"),   # WM — green
    "g3": ("Game 3", "#b7791f", "#fffff0"),   # Stroop — amber
    "g4": ("Game 4", "#805ad5", "#faf5ff"),   # Digit span — purple
}

def _game_badge(feat: str) -> str:
    for prefix, (name, color, bg) in _GAME_TAG.items():
        if feat.startswith(prefix + "_"):
            return (
                f"<span style='font-size:11px;font-weight:700;color:{color};"
                f"background:{bg};border:1px solid {color}44;border-radius:4px;"
                f"padding:1px 6px;margin-left:6px;vertical-align:middle;'>{name}</span>"
            )
    return (
        "<span style='font-size:11px;font-weight:700;color:#718096;"
        "background:#f7fafc;border:1px solid #cbd5e044;border-radius:4px;"
        "padding:1px 6px;margin-left:6px;vertical-align:middle;'>Demographics</span>"
    )


def render(
    features: dict,
    normal_ranges: dict,
    shap_vals: list,
    feat_names: list,
    feat_values: list,
    probability: float,
    games_completed: list,
) -> None:

    shap_arr   = np.array(shap_vals, dtype=float)
    sorted_idx = np.argsort(np.abs(shap_arr))[::-1]

    top_toward = [
        (feat_names[i], feat_values[i], shap_arr[i])
        for i in sorted_idx if shap_arr[i] > 0
    ][:4]
    top_away = [
        (feat_names[i], feat_values[i], shap_arr[i])
        for i in sorted_idx if shap_arr[i] < 0
    ][:4]

    adhd_deviations = []
    for feat, direction in FEATURE_DIRECTIONS.items():
        val = features.get(feat)
        nr  = normal_ranges.get(feat)
        if val is None or nr is None:
            continue
        mean = float(nr["mean"])
        std  = float(nr.get("std") or 0)
        if std == 0:
            continue
        z = (float(val) - mean) / std
        if z * direction > 0:
            adhd_deviations.append((feat, float(val), mean, std, abs(z)))

    adhd_deviations.sort(key=lambda x: x[4], reverse=True)
    top_deviations = adhd_deviations[:5]

    prob_pct = round(probability * 100, 1)
    if prob_pct >= 70:
        level_text, level_color, level_bg, level_border = (
            "Elevated concern", "#c53030", "#fff5f5", "#fc8181")
    elif prob_pct >= 50:
        level_text, level_color, level_bg, level_border = (
            "Moderate concern", "#b7791f", "#fffff0", "#f6e05e")
    else:
        level_text, level_color, level_bg, level_border = (
            "Low concern", "#276749", "#f0fff4", "#68d391")

    st.subheader("Clinical Insight Summary")

    # ── Overall result banner ─────────────────────────────────────────────────
    st.markdown(
        f"""
<div style="background:{level_bg};border:2px solid {level_border};
            border-radius:14px;padding:18px 22px;margin-bottom:1.2rem;
            display:flex;align-items:center;gap:18px;">
  <div style="flex-shrink:0;min-width:72px;height:54px;border-radius:12px;
              padding:0 10px;background:{level_color};display:flex;align-items:center;
              justify-content:center;">
    <span style="font-size:18px;font-weight:800;color:#fff;white-space:nowrap;">
      {prob_pct:.1f}%
    </span>
  </div>
  <div>
        <div style="font-size:12px;font-weight:800;text-transform:uppercase;
                letter-spacing:.09em;color:{level_color};margin-bottom:4px;">
      Model Assessment — {level_text}
    </div>
        <div style="font-size:17px;font-weight:700;color:#1a202c;margin-bottom:4px;">
      {prob_pct:.1f}% probability of ADHD-consistent performance
    </div>
        <div style="font-size:15px;color:#4a5568;line-height:1.6;">
      Based on behavioural data from
      <strong>{len(games_completed)}</strong> completed game(s).
      Sections below explain which features drove this result.
    </div>
  </div>
</div>
        """,
        unsafe_allow_html=True,
    )

    # ── SHAP driver cards ─────────────────────────────────────────────────────
    col_a, col_b = st.columns(2, gap="large")

    def _shap_card(feat: str, val: float, sv: float, direction: str) -> str:
        label     = FEATURE_LABELS.get(feat, feat)
        val_fmt   = f"{val:.3g}"
        sv_fmt    = f"+{sv:.3f}" if sv > 0 else f"{sv:.3f}"
        if direction == "toward":
            bg, border, bar_c, text_c = "#fff5f5", "#fed7d7", "#fc8181", "#c53030"
        else:
            bg, border, bar_c, text_c = "#f0fff4", "#c6f6d5", "#68d391", "#276749"
        badge = _game_badge(feat)
        return (
            f"<div style='background:{bg};border:1.5px solid {border};"
            f"border-radius:10px;padding:12px 14px;margin-bottom:8px;"
            f"display:flex;align-items:center;gap:12px;'>"
            f"<div style='width:4px;align-self:stretch;border-radius:2px;"
            f"background:{bar_c};flex-shrink:0;'></div>"
            f"<div style='flex:1;'>"
            f"<div style='font-size:14px;font-weight:600;color:#1a202c;"
            f"margin-bottom:2px;'>{label}{badge}</div>"
            f"<div style='font-size:12px;color:#718096;'>"
            f"Patient value: <strong>{val_fmt}</strong></div>"
            f"</div>"
            f"<div style='font-size:14px;font-weight:700;color:{text_c};"
            f"font-family:monospace;flex-shrink:0;'>{sv_fmt}</div>"
            f"</div>"
        )

    with col_a:
        st.markdown(
            "<div style='font-size:14px;font-weight:700;color:#c53030;"
            "margin-bottom:10px;display:flex;align-items:center;gap:6px;'>"
            "<span style='display:inline-block;width:8px;height:8px;border-radius:50%;"
            "background:#c53030;'></span> Factors pushing toward ADHD</div>",
            unsafe_allow_html=True,
        )
        if top_toward:
            for feat, val, sv in top_toward:
                st.markdown(_shap_card(feat, val, sv, "toward"), unsafe_allow_html=True)
        else:
            st.caption("No strong factors driving toward ADHD.")

    with col_b:
        st.markdown(
            "<div style='font-size:14px;font-weight:700;color:#276749;"
            "margin-bottom:10px;display:flex;align-items:center;gap:6px;'>"
            "<span style='display:inline-block;width:8px;height:8px;border-radius:50%;"
            "background:#276749;'></span> Factors pulling away from ADHD</div>",
            unsafe_allow_html=True,
        )
        if top_away:
            for feat, val, sv in top_away:
                st.markdown(_shap_card(feat, val, sv, "away"), unsafe_allow_html=True)
        else:
            st.caption("No strong factors pulling away from ADHD.")

    # ── Notable deviations table ──────────────────────────────────────────────
    st.markdown(
        "<div style='font-size:17px;font-weight:700;color:#2b6cb0;"
        "margin-top:1.2rem;margin-bottom:.5rem;'>"
        "Most notable deviations from non-ADHD norms</div>"
        "<div style='font-size:16px;color:#4a5568;margin-bottom:14px;line-height:1.7;'>"
        "Features where this patient deviates most from the non-ADHD training population "
        "in the ADHD-associated direction. Distance is in standard deviations (SD): "
        "1 SD is typical variation, 2 SD is notably unusual, 3+ SD is very atypical."
        "</div>",
        unsafe_allow_html=True,
    )

    if top_deviations:
        rows_html = ""
        for i, (feat, val, mean, std, z) in enumerate(top_deviations):
            label     = FEATURE_LABELS.get(feat, feat)
            direction = FEATURE_DIRECTIONS.get(feat, 0)
            dir_word  = "above" if direction == 1 else "below"
            badge     = _game_badge(feat)
            if z >= 2.5:
                sev_label, sev_color, sev_bg = "Very high", "#c53030", "#fff5f5"
            elif z >= 1.5:
                sev_label, sev_color, sev_bg = "High",      "#b7791f", "#fffff0"
            else:
                sev_label, sev_color, sev_bg = "Moderate",  "#744210", "#fefcbf"
            row_bg = "#f9fbfd" if i % 2 == 0 else "#ffffff"
            rows_html += (
                f"<tr style='background:{row_bg};'>"
                f"<td style='padding:10px 12px;font-size:14px;"
                f"font-weight:600;color:#1a202c;'>{label}{badge}</td>"
                f"<td style='padding:10px 12px;font-size:14px;text-align:center;"
                f"font-family:monospace;font-weight:700;color:#c53030;'>{val:.3g}</td>"
                f"<td style='padding:10px 12px;font-size:13px;text-align:center;"
                f"font-family:monospace;color:#4a5568;'>{mean:.3g} ± {std:.3g}</td>"
                f"<td style='padding:10px 12px;font-size:13px;"
                f"text-align:center;color:#4a5568;'>{z:.1f} SD {dir_word}</td>"
                f"<td style='padding:10px 12px;text-align:center;'>"
                f"<span style='background:{sev_bg};color:{sev_color};border-radius:6px;"
                f"padding:3px 10px;font-size:12px;font-weight:700;'>{sev_label}</span>"
                f"</td></tr>"
            )
        st.markdown(
            f"""
<div style="overflow-x:auto;">
<table style="width:100%;border-collapse:collapse;
              border:1px solid #dce3ed;border-radius:12px;overflow:hidden;">
  <thead>
    <tr style="background:#ebf8ff;border-bottom:2px solid #dce3ed;">
    <th style="padding:8px 12px;text-align:left;font-size:11px;font-weight:800;
                 text-transform:uppercase;letter-spacing:.06em;color:#2b6cb0;">Feature</th>
    <th style="padding:8px 12px;text-align:center;font-size:11px;font-weight:800;
                 text-transform:uppercase;letter-spacing:.06em;color:#2b6cb0;">Patient</th>
    <th style="padding:8px 12px;text-align:center;font-size:11px;font-weight:800;
                 text-transform:uppercase;letter-spacing:.06em;color:#2b6cb0;">Non-ADHD mean ± SD</th>
    <th style="padding:8px 12px;text-align:center;font-size:11px;font-weight:800;
                 text-transform:uppercase;letter-spacing:.06em;color:#2b6cb0;">Distance</th>
    <th style="padding:8px 12px;text-align:center;font-size:11px;font-weight:800;
                 text-transform:uppercase;letter-spacing:.06em;color:#2b6cb0;">Severity</th>
    </tr>
  </thead>
  <tbody>{rows_html}</tbody>
</table>
</div>
            """,
            unsafe_allow_html=True,
        )
    else:
        st.caption("No notable deviations from non-ADHD norms detected.")

    st.markdown(
        "<div style='font-size:16px;color:#4a5568;line-height:1.7;margin-top:1rem;'>"
        "SHAP values are in log-odds units and show each feature's individual contribution "
        "to the model's prediction relative to the base rate. "
        "Distance from norm is the z-score relative to non-ADHD training participants. "
        "This summary is auto-generated — interpret alongside the full feature analysis below."
        "</div>",
        unsafe_allow_html=True,
    )
