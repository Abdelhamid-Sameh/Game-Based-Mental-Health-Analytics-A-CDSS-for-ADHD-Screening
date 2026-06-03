"""
predict.py — standalone inference module for the Phase 3 Streamlit dashboard.

Interface
---------
    result = predict(feature_dict, models_dir="<path>")

    result = {
        "probability":    float,        # ADHD risk probability 0–1
        "shap_values":    list[float],  # one SHAP value per feature (model order)
        "expected_value": float,        # SHAP base rate in log-odds
        "feature_names":  list[str],    # feature names in model order (36 features)
    }

Notes
-----
- feature_dict must be a flat dict keyed by feature name.
- Features not present in feature_dict are imputed with the column mean
  from normal_ranges.pkl (means computed from ASRS-negative training
  participants), as specified in CONTEXT.md.
- The 36 features include game features + covariates (age, gender,
  platform_desktop).  pss10_score and asrs_score/asrs_label are NEVER
  passed in and NEVER used as model inputs.
- SHAP values are computed using shap.LinearExplainer with the training-data
  mean (scaler.mean_) as the background.  LinearExplainer is exact for
  logistic regression — no approximation is involved.
"""

import os
import numpy as np
import joblib
import shap

# Default models directory: one level up from this file, then into models/
_DEFAULT_MODELS_DIR = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "models"
)


def predict(feature_dict: dict, models_dir: str = _DEFAULT_MODELS_DIR) -> dict:
    """
    Run the aggregate logistic regression model on a single participant's
    feature vector.

    Parameters
    ----------
    feature_dict : dict
        Flat dict of {feature_name: value}.  Values may be None / float('nan')
        for games the participant did not complete; these are imputed.
    models_dir : str
        Path to the directory containing model.pkl, scaler.pkl,
        feature_names.pkl, and normal_ranges.pkl.

    Returns
    -------
    dict with keys: probability, shap_values, expected_value, feature_names.

    Raises
    ------
    ValueError  if a required model file is missing.
    """
    models_dir = os.path.abspath(models_dir)

    # ── Load artefacts ────────────────────────────────────────────────────────
    def _load(filename):
        path = os.path.join(models_dir, filename)
        if not os.path.exists(path):
            raise ValueError(f"Model file not found: {path}")
        return joblib.load(path)

    model = _load("model.pkl")
    # sklearn ≥ 1.7 removed the `multi_class` parameter from LogisticRegression.
    # If this model was saved with sklearn ≥ 1.7 and loaded on an older version,
    # predict_proba will fail.  Adding the attribute as a fallback fixes that.
    if not hasattr(model, "multi_class"):
        model.multi_class = "auto"
    scaler = _load("scaler.pkl")
    feature_names: list = _load("feature_names.pkl")
    normal_ranges: dict = _load("normal_ranges.pkl")

    # ── Build raw feature vector (model order) ────────────────────────────────
    # Impute missing features with the normal-range mean (ASRS-negative mean).
    # Falls back to scaler.mean_ if the feature is absent from normal_ranges.
    scaler_means = dict(zip(feature_names, scaler.mean_))

    x_raw = []
    for feat in feature_names:
        val = feature_dict.get(feat)
        if val is None or (isinstance(val, float) and np.isnan(val)):
            if feat in normal_ranges:
                val = normal_ranges[feat]["mean"]
            else:
                val = scaler_means.get(feat, 0.0)
        x_raw.append(float(val))

    X = np.array(x_raw, dtype=float).reshape(1, -1)

    # ── Scale ─────────────────────────────────────────────────────────────────
    X_scaled = scaler.transform(X)

    # ── Predict ───────────────────────────────────────────────────────────────
    probability = float(model.predict_proba(X_scaled)[0, 1])

    # ── SHAP (LinearExplainer, exact for logistic regression) ─────────────────
    # Background = training-data mean in scaled space (all zeros after
    # StandardScaler, which is what scaler.transform(scaler.mean_) returns).
    background = np.zeros((1, len(feature_names)), dtype=float)
    explainer = shap.LinearExplainer(
        model,
        shap.maskers.Independent(background),
    )
    shap_result = explainer(X_scaled)
    shap_values = shap_result.values[0].tolist()
    expected_value = float(explainer.expected_value)

    return {
        "probability": probability,
        "shap_values": shap_values,
        "expected_value": expected_value,
        "feature_names": feature_names,
    }
