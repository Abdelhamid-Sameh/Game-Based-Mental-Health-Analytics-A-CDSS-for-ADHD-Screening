"""
dashboard.py — Phase 3 local Streamlit analysis dashboard (Component B).

Usage
-----
    streamlit run dashboard/dashboard.py

Panels (single-page, sidebar scrolls to anchor)
------
1. Session Setup          — URL sharing for psychiatrist and patient
2. Patient Summary        — patient metadata card
3. Clinical Insight       — plain-language synthesis (SHAP + normal-range)
4. Aggregate Risk Score   — arc gauge + disclaimer
5. Per-Game Feature Panel — interactive plotly number lines
6. SHAP Waterfall         — local feature attribution
7. Global Importance      — model-level SHAP bar chart
"""

import os
import sys
import json
import socket
import glob

import streamlit as st
import streamlit.components.v1 as components

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from predict import predict
from panels import session_summary, risk_score, feature_panel, shap_waterfall, clinical_summary, shap_global

if getattr(sys, "frozen", False):
    _WRITABLE_ROOT = os.path.dirname(sys.executable)
    _SESSIONS_DIR  = os.path.join(_WRITABLE_ROOT, "sessions")
    _MODELS_DIR    = os.path.join(sys._MEIPASS, "models")
else:
    _SESSIONS_DIR = os.path.join(_HERE, "sessions")
    _MODELS_DIR   = os.path.join(_HERE, "..", "models")


def _get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def _list_session_files() -> list:
    return sorted(glob.glob(os.path.join(_SESSIONS_DIR, "*.json")), reverse=True)


# ── Page config ───────────────────────────────────────────────────────────────

import PIL.Image as _PILImage

def _load_page_icon():
    ico_candidates = [
        os.path.join(_HERE, "..", "brain.ico"),          # dev
        os.path.join(sys._MEIPASS, "brain.ico") if getattr(sys, "frozen", False) else "",
    ]
    for p in ico_candidates:
        if p and os.path.exists(p):
            return _PILImage.open(p)
    return "🧠"

st.set_page_config(
    page_title="ADHD-CDSS",
    page_icon=_load_page_icon(),
    layout="wide",
    menu_items={},
)

st.markdown("""
<style>
/* ── Hide Streamlit chrome ───────────────────────────────────────────────── */
#MainMenu { visibility: hidden; }
header[data-testid="stHeader"] { display: none !important; }
[data-testid="stToolbar"] { display: none !important; }
[data-testid="stDecoration"] { display: none !important; }
.stDeployButton { display: none !important; }
footer { visibility: hidden; }

/* ── Base & background ───────────────────────────────────────────────────── */
.stApp { background-color: #f0f4f8; }
.block-container { padding-top: 1.5rem !important; max-width: 1100px; }

/* ── Typography ─────────────────────────────────────────────────────────── */
html, body { font-size: 18px; }

[data-testid="stMarkdownContainer"] p,
[data-testid="stMarkdownContainer"] li {
    font-size: 1.05rem !important;
    line-height: 1.75 !important;
    color: #2d3748;
}
[data-testid="stCaptionContainer"] p {
    font-size: 1rem !important;
    color: #4a5568 !important;
    line-height: 1.65 !important;
}
[data-testid="stText"] { font-size: 1.05rem !important; }

/* ── Headers ─────────────────────────────────────────────────────────────── */
h1 {
    font-size: 2rem !important;
    font-weight: 800 !important;
    color: #1a202c !important;
    letter-spacing: -.02em;
}
h2 { font-size: 1.55rem !important; font-weight: 700 !important; color: #1a202c !important; }
h3 {
    font-size: 1.25rem !important;
    font-weight: 700 !important;
    color: #1a202c !important;
    border-left: 4px solid #3182ce;
    padding-left: .75rem !important;
    margin-bottom: .9rem !important;
}

/* ── Panel cards ─────────────────────────────────────────────────────────── */
[data-testid="stVerticalBlockBorderWrapper"] {
    background: #ffffff !important;
    border: 1px solid #dce3ed !important;
    border-radius: 16px !important;
    padding: 1.5rem 1.75rem !important;
    box-shadow: 0 2px 10px rgba(0,0,0,.06) !important;
    margin-bottom: .25rem;
}

/* ── Sidebar ─────────────────────────────────────────────────────────────── */
[data-testid="stSidebar"] {
    background: #1a202c !important;
    border-right: none !important;
}
[data-testid="stSidebar"] > div:first-child {
    background: #1a202c !important;
    padding-top: 0 !important;
}

/* All sidebar text — force white */
[data-testid="stSidebar"],
[data-testid="stSidebar"] *,
[data-testid="stSidebar"] p,
[data-testid="stSidebar"] span,
[data-testid="stSidebar"] div,
[data-testid="stSidebar"] label {
    color: #ffffff !important;
}

/* Nav buttons — active (primary) */
[data-testid="stSidebar"] .stButton > button[kind="primaryFormSubmit"],
[data-testid="stSidebar"] .stButton > button[kind="primary"] {
    background: rgba(59,130,246,0.25) !important;
    border: 1px solid rgba(59,130,246,0.4) !important;
    color: #ffffff !important;
    font-weight: 700 !important;
    font-size: 14px !important;
    padding: 9px 12px !important;
    text-align: left !important;
    border-radius: 8px !important;
    width: 100% !important;
    justify-content: flex-start !important;
}
/* Nav buttons — inactive (secondary) */
[data-testid="stSidebar"] .stButton > button[kind="secondaryFormSubmit"],
[data-testid="stSidebar"] .stButton > button[kind="secondary"] {
    background: transparent !important;
    border: none !important;
    color: #cbd5e0 !important;
    font-size: 14px !important;
    font-weight: 500 !important;
    padding: 9px 12px !important;
    text-align: left !important;
    border-radius: 8px !important;
    width: 100% !important;
    justify-content: flex-start !important;
}
[data-testid="stSidebar"] .stButton > button[kind="secondaryFormSubmit"]:hover,
[data-testid="stSidebar"] .stButton > button[kind="secondary"]:hover {
    background: rgba(255,255,255,.10) !important;
    color: #ffffff !important;
}
[data-testid="stSidebar"] hr { border-color: rgba(255,255,255,.15) !important; }
[data-testid="stSidebar"] [data-testid="stCaptionContainer"] p {
    color: #ffffff !important;
    font-size: .9rem !important;
}

/* ── Dividers ────────────────────────────────────────────────────────────── */
hr { border-color: #dce3ed !important; margin: 1.5rem 0 !important; }

/* ── Expanders ───────────────────────────────────────────────────────────── */
[data-testid="stExpander"] {
    border: 1px solid #dce3ed !important;
    border-radius: 10px !important;
    background: #ffffff !important;
    margin-bottom: .5rem !important;
}
[data-testid="stExpander"] summary p { font-size: 1.05rem !important; font-weight: 600 !important; }

/* ── Tabs ────────────────────────────────────────────────────────────────── */
[data-testid="stTabs"] [data-baseweb="tab"] {
    font-size: 1rem !important;
    font-weight: 600 !important;
    padding: .5rem 1.25rem !important;
}

/* ── Buttons ─────────────────────────────────────────────────────────────── */
.stButton > button {
    border-radius: 8px !important;
    font-size: 1rem !important;
    font-weight: 600 !important;
    padding: .4rem 1.1rem !important;
}

/* ── Code blocks ─────────────────────────────────────────────────────────── */
[data-testid="stCode"] code,
[data-testid="stCode"] pre {
    font-size: 1rem !important;
    border-radius: 8px !important;
}

/* ── Alert boxes ─────────────────────────────────────────────────────────── */
[data-testid="stAlert"] p { font-size: 1rem !important; }

/* ── Labels ──────────────────────────────────────────────────────────────── */
[data-testid="stSelectbox"] label,
[data-testid="stFileUploader"] label { font-size: 1.05rem !important; font-weight: 600 !important; }

/* ── Section anchors ─────────────────────────────────────────────────────── */
.section-anchor {
    display: block;
    position: relative;
    top: -80px;
    visibility: hidden;
    pointer-events: none;
}
</style>
""", unsafe_allow_html=True)


# ── Sidebar navigation ────────────────────────────────────────────────────────

NAV_ITEMS = [
    ("🔧", "Session Setup",        "section-setup"),
    ("📂", "Load Session",         "section-load"),
    ("👤", "Patient Summary",      "section-summary"),
    ("🧠", "Clinical Insight",     "section-clinical"),
    ("📊", "Risk Score",           "section-risk"),
    ("📈", "Feature Analysis",     "section-features"),
    ("🌊", "SHAP Waterfall",       "section-shap"),
    ("📉", "Global Importance",    "section-shap-global"),
]

# Active-nav highlight via scroll-spy. Injected through components.html so the
# <script> actually executes (st.markdown strips/sandboxes scripts). The script
# runs inside a 0-height iframe and reaches the parent document via window.parent.
_NAV_JS = """
<script>
(function() {
  const doc = window.parent.document;
  const win = window.parent;
  const ANCHORS = [
    "section-setup","section-load","section-summary","section-clinical",
    "section-risk","section-features","section-shap","section-shap-global"
  ];
  let lastActive = null;
  function activate(id) {
    if (id === lastActive) return;
    lastActive = id;
    doc.querySelectorAll("a.cdss-nav-link").forEach(a => {
      const match = a.getAttribute("data-anchor") === id;
      a.classList.toggle("active", match);
      a.style.background = match ? "rgba(59,130,246,0.35)" : "transparent";
      a.style.border     = match ? "1px solid rgba(59,130,246,0.60)" : "1px solid transparent";
      a.style.boxShadow  = match ? "inset 4px 0 0 #93c5fd" : "none";
      a.style.fontWeight = match ? "700" : "500";
      a.dataset.active   = match ? "1" : "0";
    });
  }
  function pickActive() {
    // Use viewport top: whichever section has its top closest to (but not past) 180px
    // is "the section the user is currently looking at".
    let active = ANCHORS[0];
    let bestTop = -Infinity;
    for (const id of ANCHORS) {
      const el = doc.getElementById(id);
      if (!el) continue;
      const top = el.getBoundingClientRect().top;
      if (top <= 180 && top > bestTop) { bestTop = top; active = id; }
    }
    return active;
  }
  function ready() {
    return doc.querySelector("a.cdss-nav-link")
        && ANCHORS.some(id => doc.getElementById(id));
  }
  function start() {
    activate(pickActive());
    // Fallback poll — fires regardless of which element is actually scrolling.
    // Cheap (one rAF + a few getBoundingClientRect calls) and bullet-proof
    // against Streamlit DOM changes / unknown scroll containers.
    setInterval(() => activate(pickActive()), 200);
    // Also wire any scroll/resize event we can grab, for snappy updates.
    const onScroll = () => win.requestAnimationFrame(() => activate(pickActive()));
    win.addEventListener("scroll", onScroll, { passive: true, capture: true });
    win.addEventListener("resize", onScroll);
    doc.addEventListener("scroll", onScroll, { passive: true, capture: true });
    doc.querySelectorAll("a.cdss-nav-link").forEach(a => {
      a.addEventListener("click", () => {
        const anchor = a.getAttribute("data-anchor");
        if (anchor) setTimeout(() => activate(anchor), 50);
      });
    });
  }
  let tries = 0;
  const poll = setInterval(() => {
    if (ready()) { clearInterval(poll); start(); }
    else if (tries++ > 80) { clearInterval(poll); }
  }, 200);
})();
</script>
"""
components.html(_NAV_JS, height=0)

with st.sidebar:
    st.markdown(
        "<div style='padding:20px 4px 16px;'>"
        "<div style='display:flex;align-items:center;gap:10px;margin-bottom:5px;'>"
        "<span style='font-size:28px;line-height:1;'>🧠</span>"
        "<div style='font-size:22px;font-weight:800;letter-spacing:-.01em;color:#ffffff;'>"
        "ADHD CDSS</div>"
        "</div>"
        "<div style='font-size:14px;color:#94a3b8;padding-left:2px;'>"
        "Clinician Decision Support</div>"
        "</div>",
        unsafe_allow_html=True,
    )
    st.divider()

    for idx, (icon, label, anchor_id) in enumerate(NAV_ITEMS):
        is_first = idx == 0
        active_class = " active" if is_first else ""
        bg     = "rgba(59,130,246,0.35)" if is_first else "transparent"
        border = "1px solid rgba(59,130,246,0.60)" if is_first else "1px solid transparent"
        shadow = "inset 4px 0 0 #93c5fd" if is_first else "none"
        weight = "700" if is_first else "500"
        st.markdown(
            f"""
<a id="nav-{anchor_id}" href="#{anchor_id}" class="cdss-nav-link{active_class}"
   data-anchor="{anchor_id}" data-active="{'1' if is_first else '0'}"
   style="display:block;width:100%;padding:10px 14px;margin-bottom:3px;
          border-radius:8px;font-size:16px;font-weight:{weight};color:#ffffff;
          background:{bg};border:{border};box-shadow:{shadow};
          text-decoration:none;transition: background 0.15s;"
   onmouseover="if(this.dataset.active!=='1')this.style.background='rgba(255,255,255,.10)'"
   onmouseout="if(this.dataset.active!=='1')this.style.background='transparent'">
  {icon}&nbsp;&nbsp;{label}
</a>
            """,
            unsafe_allow_html=True,
        )

    st.divider()
    st.markdown(
        "<p style='font-size:12px;color:#ffffff;line-height:1.6;margin:0;padding:0 4px;'>"
        "Proof of concept<br>Not for clinical use without<br>qualified supervision."
        "</p>",
        unsafe_allow_html=True,
    )


# ── Page header ───────────────────────────────────────────────────────────────

st.markdown(
    "<h1 style='text-align:center;margin-bottom:.1rem;'>🧠 ADHD Screening</h1>"
    "<p style='text-align:center;color:#718096;font-size:1rem;margin-bottom:1.5rem;'>"
    "Clinician Decision Support Dashboard &nbsp;·&nbsp; "
    "Proof-of-concept — not for clinical use without qualified supervision."
    "</p>",
    unsafe_allow_html=True,
)

# ── Setup URL info ────────────────────────────────────────────────────────────

lan_ip      = _get_lan_ip()
flask_port  = int(os.environ.get("FLASK_PORT", 5000))
patient_url = f"http://{lan_ip}:{flask_port}/play"
intake_url  = f"http://localhost:{flask_port}"


# ── Section 1: Session Setup ──────────────────────────────────────────────────

st.markdown('<span id="section-setup" class="section-anchor"></span>', unsafe_allow_html=True)
with st.container(border=True):
    st.markdown("<h3 style='margin-top:0'>🔧 Session Setup</h3>", unsafe_allow_html=True)

    col_intake, col_patient = st.columns(2, gap="large")

    with col_intake:
        st.markdown(
            f"""
<div style="background:#fffbeb;border:1.5px solid #f6d860;border-radius:12px;
            padding:1rem 1.25rem;">
  <div style="font-size:.85rem;font-weight:800;text-transform:uppercase;
              letter-spacing:.09em;color:#92600a;margin-bottom:.5rem;">
    ⚠️ Step 1 — Psychiatrist
  </div>
  <div style="font-size:1rem;color:#78350f;line-height:1.6;margin-bottom:.75rem;">
    Open the intake form in <strong>your browser</strong> and fill in patient details
    before starting the games.
  </div>
  <a href="{intake_url}" target="_blank" rel="noopener noreferrer"
     style="display:inline-flex;align-items:center;gap:6px;
            background:rgba(255,255,255,.7);border:1px solid #f6d860;
            border-radius:8px;padding:7px 12px;
            font-size:.95rem;font-family:monospace;
            color:#92600a;font-weight:600;text-decoration:none;">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="2.5">
      <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6
               M15 3h6v6M10 14L21 3"/>
    </svg>
    {intake_url}
  </a>
</div>
            """,
            unsafe_allow_html=True,
        )

    with col_patient:
        st.markdown(
            """
<div style="font-size:.85rem;font-weight:800;text-transform:uppercase;
            letter-spacing:.09em;color:#2b6cb0;margin-bottom:.4rem;">
  📱 Step 2 — Share with Patient
</div>
<div style="font-size:1rem;color:#2d3748;line-height:1.6;margin-bottom:.5rem;">
  Give the patient this URL. Both devices must be on the <strong>same Wi-Fi</strong>.
  Click the copy icon on the right of the code block below.
</div>
            """,
            unsafe_allow_html=True,
        )
        st.code(patient_url, language=None)

st.markdown("<div style='height:.75rem'></div>", unsafe_allow_html=True)


# ── Section 2: Load Patient Session (persisted in session_state) ──────────────

st.markdown('<span id="section-load" class="section-anchor"></span>', unsafe_allow_html=True)
with st.container(border=True):
    st.markdown("<h3 style='margin-top:0'>📂 Load Patient Session</h3>", unsafe_allow_html=True)

    tab_upload, tab_pick = st.tabs(["📤  Upload session file", "📂  Pick from saved sessions"])

    with tab_upload:
        st.markdown("<div style='height:.5rem'></div>", unsafe_allow_html=True)
        uploaded = st.file_uploader(
            "Select a session JSON file saved by the game server",
            type=["json"],
        )
        if uploaded is not None:
            try:
                st.session_state["session_data"] = json.load(uploaded)
                st.session_state["session_label"] = uploaded.name
            except Exception as e:
                st.error(f"Could not parse file: {e}")

    with tab_pick:
        st.markdown("<div style='height:.5rem'></div>", unsafe_allow_html=True)
        session_files = _list_session_files()
        st.markdown(
            "<div style='font-size:.9rem;font-weight:600;color:#4a5568;'>Saved sessions</div>",
            unsafe_allow_html=True,
        )
        col_sel, col_btn, col_load = st.columns([4, 1, 1], gap="small", vertical_alignment="bottom")

        with col_sel:
            if session_files:
                display_names = [os.path.basename(f) for f in session_files]
                chosen_idx = st.selectbox(
                    "Saved sessions",
                    options=range(len(display_names)),
                    format_func=lambda i: display_names[i],
                    label_visibility="collapsed",
                )
            else:
                st.info(
                    f"No sessions found in `{os.path.relpath(_SESSIONS_DIR)}`. "
                    "Complete a game session first."
                )
                chosen_idx = None

        with col_btn:
            st.button("↻ Refresh", key="refresh_list")

        with col_load:
            if session_files and st.button("Load →", type="primary"):
                try:
                    with open(session_files[chosen_idx], encoding="utf-8") as fh:
                        st.session_state["session_data"] = json.load(fh)
                    st.session_state["session_label"] = display_names[chosen_idx]
                except Exception as e:
                    st.error(f"Could not load: {e}")

# ── Gate — stop here if no session loaded ─────────────────────────────────────

session_data  = st.session_state.get("session_data")
source_label  = st.session_state.get("session_label", "")

if session_data is None:
    st.markdown(
        "<p style='text-align:center;color:#718096;padding:2rem 0;font-size:1.1rem;'>"
        "Select or upload a patient session file above to begin analysis."
        "</p>",
        unsafe_allow_html=True,
    )
    st.stop()

st.success(f"✅ Loaded: **{source_label}**")
st.divider()

# ── Run prediction (cached on session_data identity) ─────────────────────────

features: dict        = session_data.get("features", {})
games_completed: list = session_data.get("games_completed", [])

with st.spinner("Running model…"):
    try:
        result = predict(features, models_dir=_MODELS_DIR)
    except Exception as e:
        st.error(f"Prediction failed: {e}")
        st.stop()

probability: float  = result["probability"]
shap_vals: list     = result["shap_values"]
expected_val: float = result["expected_value"]
feat_names: list    = result["feature_names"]

try:
    import joblib
    normal_ranges: dict = joblib.load(os.path.join(_MODELS_DIR, "normal_ranges.pkl"))
except Exception:
    normal_ranges = {}

import joblib as _jl
import numpy as np
_scaler = _jl.load(os.path.join(_MODELS_DIR, "scaler.pkl"))
_means  = dict(zip(feat_names, _scaler.mean_))
feat_values_ordered = []
for fn in feat_names:
    v = features.get(fn)
    if v is None or (isinstance(v, float) and np.isnan(v)):
        nr = normal_ranges.get(fn)
        v  = nr["mean"] if nr else _means.get(fn, 0.0)
    feat_values_ordered.append(float(v))


# ── Section 3: Patient Summary ────────────────────────────────────────────────

st.markdown('<span id="section-summary" class="section-anchor"></span>', unsafe_allow_html=True)
with st.container(border=True):
    session_summary.render(session_data)

st.markdown("<div style='height:.75rem'></div>", unsafe_allow_html=True)


# ── Section 4: Clinical Insight ───────────────────────────────────────────────

st.markdown('<span id="section-clinical" class="section-anchor"></span>', unsafe_allow_html=True)
with st.container(border=True):
    clinical_summary.render(
        features, normal_ranges,
        shap_vals, feat_names, feat_values_ordered,
        probability, games_completed,
    )

st.markdown("<div style='height:.75rem'></div>", unsafe_allow_html=True)


# ── Section 5: Risk Score ─────────────────────────────────────────────────────

st.markdown('<span id="section-risk" class="section-anchor"></span>', unsafe_allow_html=True)
with st.container(border=True):
    risk_score.render(probability)

st.markdown("<div style='height:.75rem'></div>", unsafe_allow_html=True)


# ── Section 6: Feature Analysis ───────────────────────────────────────────────

st.markdown('<span id="section-features" class="section-anchor"></span>', unsafe_allow_html=True)
with st.container(border=True):
    feature_panel.render(features, normal_ranges, games_completed)

st.markdown("<div style='height:.75rem'></div>", unsafe_allow_html=True)


# ── Section 7: SHAP Waterfall ─────────────────────────────────────────────────

st.markdown('<span id="section-shap" class="section-anchor"></span>', unsafe_allow_html=True)
with st.spinner("Rendering SHAP waterfall…"):
    shap_waterfall.render(shap_vals, expected_val, feat_values_ordered, feat_names)

st.markdown("<div style='height:.75rem'></div>", unsafe_allow_html=True)


# ── Section 8: Global Importance ─────────────────────────────────────────────

st.markdown('<span id="section-shap-global" class="section-anchor"></span>', unsafe_allow_html=True)
shap_global.render()
