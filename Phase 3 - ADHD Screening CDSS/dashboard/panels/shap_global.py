"""
Panel — Global SHAP Summary (Model-Level Feature Importance).

Renders a horizontal bar chart of mean |SHAP| values pre-computed from the
training set.  This is the *global* explanation complement to the per-patient
waterfall (local explanation).

Data source: dashboard/resources/shap_global_bar.json
  {
    "features": [...],          # feature name strings
    "mean_abs_shap": [...]       # mean |SHAP| across all training participants
  }
"""

import os
import json

import streamlit as st
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np
import io

from panels.feature_panel import FEATURE_LABELS

_RESOURCES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "resources")
_GLOBAL_SHAP_PATH = os.path.join(_RESOURCES_DIR, "shap_global_bar.json")

_GAME_COLORS = {
    "g1": "#3182ce",   # blue
    "g2": "#38a169",   # green
    "g3": "#d69e2e",   # amber
    "g4": "#805ad5",   # purple
    "":   "#718096",   # grey (age, gender)
}


def _game_color(feat: str) -> str:
    for prefix, color in _GAME_COLORS.items():
        if prefix and feat.startswith(prefix):
            return color
    return _GAME_COLORS[""]


def render() -> None:
    with st.container(border=True):
        _render_inner()


def _render_inner() -> None:
    st.subheader("Global Feature Importance (Model-Level SHAP)")

    # ── Explanation box ───────────────────────────────────────────────────────
    st.markdown(
        """
<div style="background:#f0fff4;border:1.5px solid #9ae6b4;border-radius:12px;
            padding:16px 20px;margin-bottom:1rem;font-size:15px;
            color:#22543d;line-height:1.7;">
  <div style="font-size:16px;font-weight:700;color:#1a202c;margin-bottom:8px;">
    Local vs. Global explanation
  </div>
  The <strong>SHAP Waterfall</strong> panel shows a <em>local</em> explanation —
  how each feature pushed <em>this specific patient's</em> prediction up or down.<br><br>
  This chart shows the <em>global</em> explanation — the <strong>average influence</strong>
  each feature had across <strong>all training participants</strong> (N=49).
  Longer bars = features the model relies on most, on average.<br><br>
  <strong>Bar colour</strong> indicates which cognitive game produced the feature:
  blue&nbsp;=&nbsp;Game&nbsp;1 (CPT), green&nbsp;=&nbsp;Game&nbsp;2 (WM / rule-switch),
  amber&nbsp;=&nbsp;Game&nbsp;3 (Stroop), purple&nbsp;=&nbsp;Game&nbsp;4 (digit&nbsp;span),
  grey&nbsp;=&nbsp;demographics.
</div>
        """,
        unsafe_allow_html=True,
    )

    # ── Load data ─────────────────────────────────────────────────────────────
    try:
        with open(_GLOBAL_SHAP_PATH, encoding="utf-8") as fh:
            data = json.load(fh)
    except FileNotFoundError:
        st.warning(
            "Global SHAP file not found. "
            f"Expected: `{os.path.relpath(_GLOBAL_SHAP_PATH)}`"
        )
        return
    except Exception as e:
        st.error(f"Could not load global SHAP data: {e}")
        return

    features = data["features"]
    values   = np.array(data["mean_abs_shap"], dtype=float)

    # Sort descending
    order    = np.argsort(values)[::-1]
    feats_s  = [features[i] for i in order]
    vals_s   = values[order]
    labels_s = [FEATURE_LABELS.get(f, f) for f in feats_s]
    colors_s = [_game_color(f) for f in feats_s]

    # ── Draw chart ────────────────────────────────────────────────────────────
    n = len(feats_s)
    fig_h = max(8.0, n * 0.42 + 2.0)
    fig, ax = plt.subplots(figsize=(12, fig_h))

    y_pos = np.arange(n)
    ax.barh(y_pos, vals_s, color=colors_s, edgecolor="none", height=0.65)

    ax.set_yticks(y_pos)
    ax.set_yticklabels(labels_s, fontsize=11)
    ax.invert_yaxis()
    ax.set_xlabel("Mean |SHAP value| (log-odds)", fontsize=12)
    ax.set_title(
        "Global Feature Importance — mean |SHAP| across training set (N=49)",
        fontsize=13, fontweight="bold", pad=12,
    )
    ax.spines[["top", "right"]].set_visible(False)
    ax.tick_params(axis="x", labelsize=11)
    ax.xaxis.grid(True, linestyle="--", linewidth=0.5, alpha=0.5)
    ax.set_axisbelow(True)

    # Legend
    legend_items = [
        mpatches.Patch(color="#3182ce", label="Game 1 — CPT (sustained attention)"),
        mpatches.Patch(color="#38a169", label="Game 2 — WM / rule-switch"),
        mpatches.Patch(color="#d69e2e", label="Game 3 — Stroop (inhibition)"),
        mpatches.Patch(color="#805ad5", label="Game 4 — Digit span (working memory)"),
        mpatches.Patch(color="#718096", label="Demographics (age, gender)"),
    ]
    ax.legend(
        handles=legend_items, loc="lower right",
        fontsize=10, framealpha=0.85, edgecolor="#dce3ed",
    )

    fig.tight_layout(pad=1.2)

    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=200, bbox_inches="tight")
    buf.seek(0)
    st.image(buf, width=1050)
    plt.close(fig)

    st.caption(
        "Precomputed from the N=49 training set. "
        "Mean |SHAP| measures average absolute influence in log-odds units — "
        "it reflects how much a feature shifts predictions, not its clinical significance. "
        "Treat as preliminary until more data is collected."
    )
