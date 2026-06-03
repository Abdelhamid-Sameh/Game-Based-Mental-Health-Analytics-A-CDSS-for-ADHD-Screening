"""
Panel 3 — Per-Game Feature Panel.

Draws one horizontal number line per feature showing:
  - Normal range band  (mean ± 1 SD, light blue)
  - Mean marker        (blue tick)
  - Patient value      (coloured dot + value label)
  - ADHD direction     ("ADHD ↑" / "ADHD ↓" on the right)

Dot colour
----------
  Red    Patient deviates in the ADHD-associated direction.
  Green  Patient deviates opposite to ADHD-associated direction.
  Grey   Patient is within the normal range.

ADHD direction source
---------------------
  Directions are empirically derived from Spearman correlation between each
  feature and the continuous ASRS score across the training dataset (N=49).
  Positive ρ → higher value is ADHD-associated (+1).
  Negative ρ → lower value is ADHD-associated (-1).
  Note: N=49 is small — treat directions as preliminary until more data is collected.
"""

import html
import math
from typing import Optional

import streamlit as st

# ── Human-readable labels ─────────────────────────────────────────────────────

FEATURE_LABELS = {
    "g1_hit_rate":                    "Hit rate",
    "g1_omission_error_rate":         "Omission error rate",
    "g1_commission_error_rate":       "Commission error rate",
    "g1_mean_rt":                     "Mean reaction time (ms)",
    "g1_rt_std":                      "RT variability SD (ms)",
    "g1_d_prime":                     "d-prime (signal detection)",
    "g1_double_hit_mole_rate":        "Double-hit mole rate",
    "g1_double_hit_rabbit_rate":      "Double-hit rabbit rate",
    "g1_fast_commission_rate":        "Fast commission rate",
    "g1_vigilance_decrement":         "Vigilance decrement",
    "g2_wm_easy":                     "WM accuracy — easy (R1)",
    "g2_wm_medium":                   "WM accuracy — medium (R2)",
    "g2_wm_hard":                     "WM accuracy — hard (R3)",
    "g2_accuracy_post_switch":        "Accuracy post rule-switch (R4)",
    "g2_switch_cost":                 "Switch cost (R3 − R4)",
    "g2_first_pair_accuracy":         "First-pair accuracy",
    "g2_mean_time_per_pair":          "Mean time per pair (ms)",
    "g2_perseveration_rate":          "Perseveration rate (R4)",
    "g2_round4_vs_round13_time_ratio":"R4 vs R1-3 time ratio",
    "g2_wm_accuracy_slope":           "WM accuracy slope (R1→R3)",
    "g3_rt_interference_cost_ms":     "RT interference cost (ms)",
    "g3_error_interference_cost":     "Error interference cost",
    "g3_mean_congruent_rt_ms":        "Mean congruent RT (ms)",
    "g3_congruent_accuracy":          "Congruent accuracy",
    "g3_mean_incongruent_rt_ms":      "Mean incongruent RT (ms)",
    "g3_incongruent_accuracy":        "Incongruent accuracy",
    "g3_rt_variability_incongruent":  "RT variability incongruent (ms)",
    "g3_vigilance_decrement":         "Vigilance decrement (ms)",
    "g4_forward_span_max":            "Forward span max",
    "g4_backward_span_max":           "Backward span max",
    "g4_span_ratio":                  "Span ratio (backward / forward)",
    "g4_dsb_perseveration_count":     "DSB perseveration count",
    "g4_total_raw_score":             "Total raw score",
}

# ── ADHD direction coding ─────────────────────────────────────────────────────
# Derived from Spearman ρ with continuous ASRS score (N=49 training set).
# +1  positive ρ  → higher value is ADHD-associated
# -1  negative ρ  → lower value is ADHD-associated

FEATURE_DIRECTIONS = {
    "g1_hit_rate":                    1,   # ρ > 0
    "g1_omission_error_rate":        -1,   # ρ < 0
    "g1_commission_error_rate":       1,   # ρ > 0
    "g1_mean_rt":                    -1,   # ρ < 0
    "g1_rt_std":                     -1,   # ρ < 0
    "g1_d_prime":                     1,   # ρ > 0
    "g1_double_hit_mole_rate":        1,   # ρ > 0
    "g1_double_hit_rabbit_rate":      1,   # ρ > 0
    "g1_fast_commission_rate":        1,   # ρ > 0
    "g1_vigilance_decrement":         1,   # ρ > 0
    "g2_wm_easy":                    -1,   # ρ < 0
    "g2_wm_medium":                   1,   # ρ > 0
    "g2_wm_hard":                    -1,   # ρ < 0
    "g2_accuracy_post_switch":        1,   # ρ > 0
    "g2_switch_cost":                -1,   # ρ < 0
    "g2_first_pair_accuracy":        -1,   # ρ < 0
    "g2_mean_time_per_pair":         -1,   # ρ < 0
    "g2_perseveration_rate":         -1,   # ρ < 0
    "g2_round4_vs_round13_time_ratio":-1,  # ρ < 0
    "g2_wm_accuracy_slope":           1,   # ρ > 0
    "g3_rt_interference_cost_ms":     1,   # ρ > 0
    "g3_error_interference_cost":     1,   # ρ > 0
    "g3_mean_congruent_rt_ms":       -1,   # ρ < 0
    "g3_congruent_accuracy":          1,   # ρ > 0
    "g3_mean_incongruent_rt_ms":     -1,   # ρ < 0
    "g3_incongruent_accuracy":       -1,   # ρ < 0
    "g3_rt_variability_incongruent": -1,   # ρ < 0
    "g3_vigilance_decrement":         1,   # ρ > 0
    "g4_forward_span_max":            1,   # ρ > 0
    "g4_backward_span_max":          -1,   # ρ < 0
    "g4_span_ratio":                 -1,   # ρ < 0
    "g4_dsb_perseveration_count":     1,   # ρ > 0
    "g4_total_raw_score":             1,   # ρ > 0
}

# ── Valid value bounds per feature ───────────────────────────────────────────
# Used to clamp the normal-range band and axis display so impossible values
# (e.g. hit_rate > 1) are never shown.  None means unbounded in that direction.
FEATURE_BOUNDS: dict[str, tuple] = {
    # proportions / rates — [0, 1]
    "g1_hit_rate":                   (0.0, 1.0),
    "g1_omission_error_rate":        (0.0, 1.0),
    "g1_commission_error_rate":      (0.0, 1.0),
    "g1_double_hit_mole_rate":       (0.0, 1.0),
    "g1_double_hit_rabbit_rate":     (0.0, 1.0),
    "g1_fast_commission_rate":       (0.0, 1.0),
    "g2_wm_easy":                    (0.0, 1.0),
    "g2_wm_medium":                  (0.0, 1.0),
    "g2_wm_hard":                    (0.0, 1.0),
    "g2_accuracy_post_switch":       (0.0, 1.0),
    "g2_first_pair_accuracy":        (0.0, 1.0),
    "g2_perseveration_rate":         (0.0, 1.0),
    "g3_congruent_accuracy":         (0.0, 1.0),
    "g3_incongruent_accuracy":       (0.0, 1.0),
    # non-negative durations / counts
    "g1_mean_rt":                    (0.0, None),
    "g1_rt_std":                     (0.0, None),
    "g2_mean_time_per_pair":         (0.0, None),
    "g3_mean_congruent_rt_ms":       (0.0, None),
    "g3_mean_incongruent_rt_ms":     (0.0, None),
    "g3_rt_variability_incongruent": (0.0, None),
    "g4_forward_span_max":           (2.0, 9.0),
    "g4_backward_span_max":          (2.0, 8.0),
    "g4_span_ratio":                 (0.0, None),
    "g4_dsb_perseveration_count":    (0.0, None),
    "g4_total_raw_score":            (0.0, None),
}

# ── Feature explanations (shown in the info popover) ─────────────────────────
FEATURE_EXPLANATIONS = {
    # G1 — Whack-a-Mole CPT
    "g1_hit_rate": (
        "Proportion of moles that were tapped before they disappeared. "
        "Higher = more targets caught. Mean reflects typical non-ADHD performance."
    ),
    "g1_omission_error_rate": (
        "Proportion of moles missed entirely (not tapped). "
        "Omission errors reflect inattention — failure to detect a target."
    ),
    "g1_commission_error_rate": (
        "Proportion of rabbits (distractors) that were tapped. "
        "Commission errors reflect impulsivity — responding to a non-target."
    ),
    "g1_mean_rt": (
        "Average time (ms) from a mole appearing to the first tap on it. "
        "Captures overall processing and motor speed."
    ),
    "g1_rt_std": (
        "Standard deviation of reaction times across all mole taps. "
        "High variability is a hallmark of ADHD — inconsistent attention."
    ),
    "g1_d_prime": (
        "Signal detection measure of how well the patient distinguishes moles from rabbits. "
        "Higher d-prime = better discrimination. Near 0 = chance performance."
    ),
    "g1_double_hit_mole_rate": (
        "Proportion of moles tapped more than once within the same appearance window. "
        "Reflects impulsive, repetitive responding."
    ),
    "g1_double_hit_rabbit_rate": (
        "Proportion of rabbit appearances where the patient tapped multiple times. "
        "Combined with commission errors, indicates impulsive control failure."
    ),
    "g1_fast_commission_rate": (
        "Proportion of commission errors with reaction time under 200 ms. "
        "Very fast errors suggest reflexive, pre-attentive responding rather than deliberate choice."
    ),
    "g1_vigilance_decrement": (
        "Change in hit rate from the first half to the second half of the 5-minute game "
        "(second half − first half). A positive value means performance improved over time; "
        "negative means it declined. ADHD is often associated with steeper decline."
    ),
    # G2 — Memory Card Matching
    "g2_wm_easy": (
        "Accuracy on the easy working-memory round (small grid, simple matching rule). "
        "Baseline measure of short-term memory capacity."
    ),
    "g2_wm_medium": (
        "Accuracy on the medium-difficulty round (larger grid). "
        "Tests working memory under moderate load."
    ),
    "g2_wm_hard": (
        "Accuracy on the hardest round (largest grid, highest memory demand). "
        "Reflects the ceiling of working memory capacity."
    ),
    "g2_accuracy_post_switch": (
        "Accuracy on Round 4, which introduces a rule change (sum-to-21). "
        "Measures cognitive flexibility — adapting to new rules under load."
    ),
    "g2_switch_cost": (
        "Difference in accuracy between Round 3 (pre-switch) and Round 4 (post-switch). "
        "Positive = accuracy dropped after the rule change. High cost signals poor flexibility."
    ),
    "g2_first_pair_accuracy": (
        "Accuracy on the very first pair attempted in each round. "
        "Reflects initial encoding and attention at trial onset."
    ),
    "g2_mean_time_per_pair": (
        "Average time (ms) spent selecting each card pair. "
        "Reflects deliberation speed; very fast times may indicate impulsive guessing."
    ),
    "g2_perseveration_rate": (
        "Proportion of Round 4 errors where the patient repeated a previously incorrect pair. "
        "High perseveration suggests difficulty inhibiting a learned-but-now-wrong response."
    ),
    "g2_round4_vs_round13_time_ratio": (
        "Ratio of mean time per pair in Round 4 vs. Rounds 1–3. "
        "Values > 1 mean the patient slowed down after the rule switch (cautious); "
        "values < 1 mean they sped up (impulsive or inattentive to the change)."
    ),
    "g2_wm_accuracy_slope": (
        "Linear slope of accuracy across Rounds 1→3 as difficulty increases. "
        "Negative slope = performance drops as load increases (limited capacity). "
        "Positive slope = unusual improvement (possible warm-up effect)."
    ),
    # G3 — Stroop Colour-Word
    "g3_rt_interference_cost_ms": (
        "Difference in mean reaction time between incongruent and congruent trials (ms). "
        "The classic Stroop effect: larger cost = more difficulty inhibiting the word reading response."
    ),
    "g3_error_interference_cost": (
        "Difference in error rate between incongruent and congruent trials. "
        "Quantifies how much the incongruent condition increases mistake rate."
    ),
    "g3_mean_congruent_rt_ms": (
        "Average reaction time on congruent trials (word and ink colour match). "
        "Baseline processing speed with no conflict."
    ),
    "g3_congruent_accuracy": (
        "Proportion of correct responses on congruent (easy) trials. "
        "Should be near ceiling for most participants."
    ),
    "g3_mean_incongruent_rt_ms": (
        "Average reaction time on incongruent trials (word and ink colour conflict). "
        "Higher values indicate more time needed to resolve the conflict."
    ),
    "g3_incongruent_accuracy": (
        "Proportion of correct responses on incongruent (hard) trials. "
        "Lower values reflect weaker inhibitory control."
    ),
    "g3_rt_variability_incongruent": (
        "Standard deviation of reaction times on incongruent trials. "
        "High variability on conflict trials suggests inconsistent inhibitory control."
    ),
    "g3_vigilance_decrement": (
        "Change in congruent RT from the first half to the second half of the task (ms). "
        "Positive = slowing over time (fatigue/declining attention); negative = speeding up."
    ),
    # G4 — Digit Span
    "g4_forward_span_max": (
        "Longest digit sequence correctly recalled in the same order as presented. "
        "Standard measure of verbal short-term memory (typical adult range: 6–8)."
    ),
    "g4_backward_span_max": (
        "Longest digit sequence correctly recalled in reverse order. "
        "Requires active mental manipulation — a working memory measure "
        "(typical adult range: 4–6, always lower than forward span)."
    ),
    "g4_span_ratio": (
        "Backward span max divided by forward span max. "
        "Values closer to 1 mean backward performance nearly matches forward; "
        "lower ratios indicate more difficulty with mental manipulation."
    ),
    "g4_dsb_perseveration_count": (
        "Number of backward-span responses where the patient entered the digits in "
        "forward order instead of reversed. "
        "Indicates failure to inhibit the more automatic forward-recall strategy."
    ),
    "g4_total_raw_score": (
        "Sum of all correctly recalled sequences across both forward and backward phases. "
        "Overall digit span performance score."
    ),
}

_COVARIATES = {"age", "gender", "platform_desktop"}

_GAME_SECTIONS = [
    ("G1 — Whack-a-Mole CPT",      [k for k in FEATURE_LABELS if k.startswith("g1_")]),
    ("G2 — Memory Card Matching",  [k for k in FEATURE_LABELS if k.startswith("g2_")]),
    ("G3 — Stroop Colour-Word",    [k for k in FEATURE_LABELS if k.startswith("g3_")]),
    ("G4 — Digit Span F/B",        [k for k in FEATURE_LABELS if k.startswith("g4_")]),
]

# ── Helpers ───────────────────────────────────────────────────────────────────

def _patient_color(feat: str, val: float, mean: float, std: float) -> str:
    direction = FEATURE_DIRECTIONS.get(feat, 0)
    if direction == 0:
        return "#d69e2e"
    if std == 0:
        return "#718096"
    if val > mean + std:
        patient_dir = 1
    elif val < mean - std:
        patient_dir = -1
    else:
        return "#718096"
    return "#e53e3e" if patient_dir == direction else "#38a169"


def _axis_limits(mean: float, std: float, bounds: tuple) -> tuple[float, float]:
    if std > 0 and math.isfinite(std):
        span = std * 2.5
    else:
        span = max(abs(mean) * 0.2, 1.0)

    blo, bhi = bounds
    if blo is not None and bhi is not None:
        min_span = (bhi - blo) * 0.1
        if min_span > 0:
            span = max(span, min_span)

    lo = mean - span
    hi = mean + span

    if blo is not None:
        lo = max(lo, blo)
    if bhi is not None:
        hi = min(hi, bhi)

    if hi <= lo:
        pad = 1.0 if lo == 0 else abs(lo) * 0.1
        hi = lo + pad

    return lo, hi


def _pct(value: float, lo: float, hi: float) -> float:
    if hi <= lo:
        return 50.0
    return max(0.0, min(100.0, (value - lo) / (hi - lo) * 100.0))


def _fmt(v: Optional[float]) -> str:
    if v is None or not math.isfinite(v):
        return "n/a"
    return f"{v:.3g}"


def _render_feature_rows(feat_keys: list, features: dict, normal_ranges: dict) -> Optional[str]:
    rows = []
    keys = [k for k in feat_keys if normal_ranges.get(k) is not None]
    if not keys:
        return None

    for feat in keys:
        label     = FEATURE_LABELS.get(feat, feat)
        direction = FEATURE_DIRECTIONS.get(feat, 0)
        nr        = normal_ranges[feat]
        val       = features.get(feat)
        mean      = float(nr["mean"])
        std       = float(nr.get("std") or 0.0)
        blo, bhi  = FEATURE_BOUNDS.get(feat, (None, None))

        band_lo = max(mean - std, blo) if blo is not None else mean - std
        band_hi = min(mean + std, bhi) if bhi is not None else mean + std

        axis_lo, axis_hi = _axis_limits(mean, std, (blo, bhi))
        band_lo_pct = _pct(band_lo, axis_lo, axis_hi)
        band_hi_pct = _pct(band_hi, axis_lo, axis_hi)
        band_w_pct  = max(1.0, band_hi_pct - band_lo_pct)
        mean_pct    = _pct(mean, axis_lo, axis_hi)

        if direction == 1:
            dir_text, dir_class = "ADHD ↑", ""
            dir_detail = "ADHD ↑ (higher values)"
        elif direction == -1:
            dir_text, dir_class = "ADHD ↓", ""
            dir_detail = "ADHD ↓ (lower values)"
        else:
            dir_text, dir_class = "ADHD ?", "neutral"
            dir_detail = "direction ambiguous"

        expl_text = FEATURE_EXPLANATIONS.get(feat, "No description available.")
        patient_text = _fmt(float(val)) if val is not None else "n/a"

        tooltip_html = (
            f"<div style='font-weight:700;margin-bottom:6px;'>{html.escape(label)}</div>"
            f"<div style='margin-bottom:6px;'>Patient: <strong>{html.escape(patient_text)}</strong></div>"
            f"<div style='color:#4a5568;margin-bottom:6px;'>"
            f"Normal range: {band_lo:.3g} – {band_hi:.3g}<br>"
            f"Mean ± SD: {mean:.3g} ± {std:.3g}<br>"
            f"ADHD direction: {html.escape(dir_detail)}"
            f"</div>"
            f"<div style='color:#4a5568;'>{html.escape(expl_text)}</div>"
        )

        dot_html = ""
        if val is not None:
            fval = float(val)
            patient_pct = _pct(fval, axis_lo, axis_hi)
            dot_color = _patient_color(feat, fval, mean, std)
            dot_html = (
                f"<div class='cdss-feat-dot' "
                f"style='left:calc({patient_pct:.1f}% - 7px);background:{dot_color};'></div>"
            )

        rows.append(
            "<div class='cdss-feat-row'>"
            f"<div class='cdss-feat-tooltip'>{tooltip_html}</div>"
            "<div class='cdss-feat-label'>"
            f"<span>{html.escape(label)}</span>"
            "<span class='cdss-feat-badges'>"
            f"<span class='cdss-dir {dir_class}'>{dir_text}</span>"
            f"<span class='cdss-feat-value'>Patient: {html.escape(patient_text)}</span>"
            "</span>"
            "</div>"
            "<div class='cdss-feat-line'>"
            f"<div class='cdss-feat-range' style='left:{band_lo_pct:.1f}%;width:{band_w_pct:.1f}%;'></div>"
            f"<div class='cdss-feat-mean' style='left:{mean_pct:.1f}%'></div>"
            f"<div class='cdss-feat-mean-label' style='left:{mean_pct:.1f}%'>{mean:.3g}</div>"
            f"{dot_html}"
            "</div>"
            "<div class='cdss-feat-scale'>"
            f"<span>{axis_lo:.3g}</span>"
            f"<span>{axis_hi:.3g}</span>"
            "</div>"
            "</div>"
        )

    return "".join(rows)


# ── Public render function ────────────────────────────────────────────────────

def render(features: dict, normal_ranges: dict, games_completed: list) -> None:
    st.subheader("Per-Game Feature Analysis")
    st.caption(
        "Each row shows the normal range (mean ± 1 SD from non-ADHD training participants). "
        "The coloured dot is the patient's value — **hover for details and feature explanations**. "
        "**ADHD directions are empirically derived** from Spearman correlation with ASRS score "
        "(N=49 training set — treat as preliminary).  "
        "🔴 Red = deviation in the ADHD-associated direction  |  "
        "🟢 Green = deviation opposite to ADHD  |  "
        "⚫ Grey = within normal range."
    )

    st.markdown(
        """
<style>
.cdss-features { display:flex; flex-direction:column; gap:12px; margin-top:10px; }
.cdss-feat-row {
    position: relative;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 10px 12px;
}
.cdss-feat-label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: .95rem;
    font-weight: 700;
    color: #1a202c;
    margin-bottom: 6px;
}
.cdss-feat-badges { display: inline-flex; align-items: center; gap: 8px; }
.cdss-feat-value {
    font-size: .82rem;
    font-weight: 600;
    color: #4a5568;
    background: #f7fafc;
    border: 1px solid #e2e8f0;
    border-radius: 999px;
    padding: 2px 8px;
}
.cdss-feat-line {
    position: relative;
    height: 10px;
    background: #edf2f7;
    border-radius: 999px;
}
.cdss-feat-range {
    position: absolute;
    top: 0;
    height: 10px;
    background: rgba(190,227,248,0.90);
    border: 1px solid rgba(43,108,176,0.25);
    border-radius: 999px;
}
.cdss-feat-mean {
    position: absolute;
    top: -6px;
    width: 2px;
    height: 22px;
    background: #2b6cb0;
}
.cdss-feat-mean-label {
    position: absolute;
    top: 14px;
    transform: translateX(-50%);
    font-size: .72rem;
    color: #2b6cb0;
    font-weight: 700;
    background: #ebf8ff;
    border: 1px solid #bee3f8;
    padding: 1px 6px;
    border-radius: 999px;
}
.cdss-feat-dot {
    position: absolute;
    top: -5px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid #ffffff;
    box-shadow: 0 0 0 1px rgba(0,0,0,0.08);
}
.cdss-feat-scale {
    margin-top: 6px;
    display: flex;
    justify-content: space-between;
    font-size: .75rem;
    color: #718096;
    font-family: monospace;
}
.cdss-feat-tooltip {
    position: absolute;
    left: 12px;
    top: 100%;
    margin-top: 6px;
    width: min(360px, 92%);
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 10px 12px;
    box-shadow: 0 8px 20px rgba(0,0,0,0.12);
    opacity: 0;
    transform: translateY(-4px);
    transition: opacity .15s ease, transform .15s ease;
    pointer-events: none;
    z-index: 10;
    font-size: .85rem;
    color: #1a202c;
}
.cdss-feat-row:hover .cdss-feat-tooltip { opacity: 1; transform: translateY(0); }
.cdss-dir {
    font-size: .75rem;
    font-weight: 700;
    color: #c53030;
    background: #fff5f5;
    border: 1px solid #fed7d7;
    border-radius: 999px;
    padding: 2px 8px;
}
.cdss-dir.neutral {
    color: #718096;
    background: #f7fafc;
    border-color: #e2e8f0;
}
</style>
        """,
        unsafe_allow_html=True,
    )

    for section_title, feat_keys in _GAME_SECTIONS:
        game_id   = feat_keys[0][:2]
        completed = game_id in games_completed

        badge = "  ✅" if completed else "  ⬜ (not completed)"
        with st.expander(f"{section_title}{badge}", expanded=completed):
            if not completed:
                st.info("This game was not completed — features unavailable.")
                continue

            html_rows = _render_feature_rows(feat_keys, features, normal_ranges)
            if html_rows is None:
                st.info("Normal range data not available for this game.")
            else:
                st.markdown(f"<div class='cdss-features'>{html_rows}</div>", unsafe_allow_html=True)
