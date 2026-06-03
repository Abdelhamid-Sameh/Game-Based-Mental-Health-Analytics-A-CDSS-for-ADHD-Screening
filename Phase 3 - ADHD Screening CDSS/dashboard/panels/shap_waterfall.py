"""
Panel 4 — SHAP Waterfall Plot.

shap.plots.waterfall() creates its own internal figure regardless of any
plt.subplots() call, so we must call plt.gcf() after shap renders to get
the correct figure object for st.pyplot().
"""

import streamlit as st
import matplotlib.pyplot as plt
import numpy as np
import shap
import io


def render(
    shap_values: list,
    expected_value: float,
    feature_values: list,
    feature_names: list,
    max_display: int = 12,
) -> None:
    st.subheader("Feature Attribution (SHAP Waterfall)")

    # ── Explanation box ───────────────────────────────────────────────────────
    st.markdown(
        """
<div style="background:#ebf8ff;border:1.5px solid #bee3f8;border-radius:12px;
            padding:20px 24px;margin-bottom:1rem;font-size:18px;
            color:#2c5282;line-height:1.75;">
  <div style="font-size:20px;font-weight:700;color:#1a202c;margin-bottom:10px;">
    How to read this chart
  </div>
  The model starts from a <strong>base rate</strong> — the average probability across all
  training participants — and adjusts up or down for each feature.
  Read the chart <strong>bottom to top</strong>: bars stack from the base rate to the
  final prediction.<br><br>
  <span style="color:#c53030;font-weight:600;">● Red bars (→ right)</span>
  — this feature <em>increased</em> the predicted probability (pushes toward ADHD).<br>
  <span style="color:#3182ce;font-weight:600;">● Blue bars (← left)</span>
  — this feature <em>decreased</em> the predicted probability (pushes away from ADHD).<br><br>
  <strong>Bar length</strong> = strength of influence.
  <strong>f(x)</strong> = final score in log-odds (see Risk Score panel for probability).
  <strong>E[f(x)]</strong> = base rate in log-odds (can be negative when base rate &lt; 50%).
</div>
        """,
        unsafe_allow_html=True,
    )

    exp = shap.Explanation(
        values=np.array(shap_values, dtype=float),
        base_values=float(expected_value),
        data=np.array(feature_values, dtype=float),
        feature_names=list(feature_names),
    )

    # shap.plots.waterfall draws to its own internal figure — grab it with gcf().
    with plt.rc_context({
        "font.size": 12,
        "axes.labelsize": 12,
        "xtick.labelsize": 11,
        "ytick.labelsize": 11,
    }):
        plt.figure()
        shap.plots.waterfall(exp, max_display=max_display, show=False)
        fig = plt.gcf()
        fig.set_size_inches(15, max(8.0, min(max_display, len(feature_names)) * 0.9 + 3.0))
        fig.tight_layout(pad=1.0)

        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=220, bbox_inches="tight")
        buf.seek(0)
        st.image(buf, width=1500)
        plt.close(fig)

    base_pct = 1 / (1 + np.exp(-expected_value)) * 100
    st.caption(
        f"Base rate E[f(x)]: {expected_value:.4f} log-odds ≈ {base_pct:.1f}% prior probability. "
        "Only the features with the largest influence are shown; the rest are summarised as a single combined bar."
    )

    st.markdown("<div style='height:.75rem'></div>", unsafe_allow_html=True)

    with st.expander("⚠️ Model limitations & XAI caveats"):
        st.markdown(
            """
**This tool is a proof-of-concept.  Read before interpreting results.**

| Limitation | Detail |
|---|---|
| **Small training set** | The model was trained on N=49 participants. All outputs — probabilities, SHAP values, feature importances, and Spearman-based directions — are preliminary and should not be generalised without a larger, representative dataset. |
| **Model performance (N=49, cross-validation)** | LOOCV: Accuracy 40.8% · Sensitivity 47.8% · Specificity 34.6% · AUC 0.351. Stratified 5-Fold: Accuracy 38.8% · Sensitivity 43.5% · Specificity 34.6% · AUC 0.380. Performance is below chance on some metrics — the model reflects weak signal at this sample size and should not be used to rule in or rule out ADHD. |
| **Class imbalance** | The training set may not reflect the real-world prevalence of ADHD. Predicted probabilities are relative to the training distribution, not population base rates. |
| **SHAP ≠ causation** | SHAP values quantify each feature's contribution to *this model's prediction*, not clinical causation. A high-SHAP feature is not necessarily a causal marker of ADHD. |
| **Log-odds units** | The waterfall chart and base rate (E[f(x)]) are in log-odds, not probability. Convert with σ(x) = 1 / (1 + e^−x). The Risk Score panel shows the converted probability. |
| **Missing-game imputation** | If a patient did not complete all four games, missing features are imputed with training-set means. Imputed sessions produce less reliable predictions. |
| **Spearman directions are preliminary** | ADHD-associated directions shown in the Feature Analysis panel are derived from Spearman ρ with ASRS score on N=49. Some directions may reverse with more data. |
| **Not a diagnostic tool** | Output must be interpreted by a qualified clinician alongside a full clinical assessment. It is not a substitute for DSM-5 / ICD-11 diagnostic criteria. |
            """,
            unsafe_allow_html=False,
        )
