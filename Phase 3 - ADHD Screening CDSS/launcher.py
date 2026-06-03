"""
launcher.py — Single-entry-point launcher for the ADHD Screening CDSS.

Startup sequence:
  1. Show tkinter splash on the main thread.
  2. Flask + Streamlit start in background threads.
  3. Streamlit's signal-handler setup is patched to be a no-op (only works on
     main thread; we don't need it — closing the window kills the process).
  4. Once Streamlit port is ready, open browser and close splash.
  5. Main thread loops forever keeping tkinter alive (splash is gone by then,
     but we need a live main thread so the daemon threads keep running).
"""

import os
import sys
import time
import socket
import threading
import webbrowser

# ── Redirect stdout/stderr to a log file when running without a console ───────
if getattr(sys, "frozen", False):
    _LOG_PATH = os.path.join(os.path.dirname(sys.executable), "adhd_cdss.log")
    _log_file = open(_LOG_PATH, "w", buffering=1, encoding="utf-8")
    sys.stdout = _log_file
    sys.stderr = _log_file

# ── Resolve paths ─────────────────────────────────────────────────────────────
if getattr(sys, "frozen", False):
    BASE_DIR = sys._MEIPASS
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))

DASHBOARD_DIR    = os.path.join(BASE_DIR, "dashboard")
DASHBOARD_SCRIPT = os.path.join(DASHBOARD_DIR, "dashboard.py")

FLASK_PORT     = int(os.environ.get("FLASK_PORT", 5000))
STREAMLIT_PORT = int(os.environ.get("STREAMLIT_PORT", 8501))

for _p in [DASHBOARD_DIR, os.path.join(DASHBOARD_DIR, "server")]:
    if _p not in sys.path:
        sys.path.insert(0, _p)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def _wait_for_port(port: int, timeout: float = 120.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=1):
                return True
        except OSError:
            time.sleep(0.5)
    return False


# ── Splash screen ─────────────────────────────────────────────────────────────

class SplashScreen:
    def __init__(self):
        import tkinter as tk
        self._tk = tk
        self.root = tk.Tk()
        self.root.title("ADHD-CDSS")
        self.root.resizable(False, False)
        self.root.overrideredirect(True)

        W, H = 420, 240
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()
        self.root.geometry(f"{W}x{H}+{(sw-W)//2}+{(sh-H)//2}")
        self.root.configure(bg="#0f172a")

        tk.Label(self.root, text="🧠", font=("Segoe UI Emoji", 42),
                 bg="#0f172a", fg="#ffffff").pack(pady=(32, 4))
        tk.Label(self.root, text="ADHD-CDSS", font=("Segoe UI", 20, "bold"),
                 bg="#0f172a", fg="#ffffff").pack()
        tk.Label(self.root, text="Clinician Decision Support",
                 font=("Segoe UI", 11), bg="#0f172a", fg="#94a3b8").pack(pady=(2, 20))

        self._status_var = tk.StringVar(value="Starting services…")
        tk.Label(self.root, textvariable=self._status_var,
                 font=("Segoe UI", 10), bg="#0f172a", fg="#60a5fa").pack()

        self._dots_var = tk.StringVar(value="")
        tk.Label(self.root, textvariable=self._dots_var,
                 font=("Segoe UI", 10), bg="#0f172a", fg="#334155").pack(pady=(2, 0))

        self._animate()

    def _animate(self):
        d = self._dots_var.get()
        self._dots_var.set("." if len(d) >= 5 else d + ".")
        self.root.after(400, self._animate)

    def set_status(self, text: str):
        try:
            self._status_var.set(text)
        except Exception:
            pass

    def close(self):
        try:
            self.root.withdraw()   # hide immediately
            self.root.destroy()
        except Exception:
            pass


# ── Flask ─────────────────────────────────────────────────────────────────────

def _run_flask():
    os.environ["FLASK_PORT"] = str(FLASK_PORT)
    from server.app import create_app
    app = create_app()
    app.run(host="0.0.0.0", port=FLASK_PORT, debug=False, use_reloader=False)


# ── importlib.metadata patch ──────────────────────────────────────────────────

def _patch_importlib_metadata():
    import importlib.metadata as _meta

    _VERSIONS = {
        "streamlit":  "1.50.0",
        "click":      "8.1.8",
        "packaging":  "24.2",
        "pillow":     "10.4.0",
        "protobuf":   "4.25.8",
        "pyarrow":    "16.1.0",
        "requests":   "2.32.3",
        "rich":       "13.9.4",
        "tenacity":   "9.1.2",
        "toml":       "0.10.2",
        "tornado":    "6.4.2",
        "watchdog":   "6.0.0",
    }
    _orig = _meta.version

    def _patched(pkg):
        name = pkg.lower().replace("-", "_")
        if name in _VERSIONS:
            return _VERSIONS[name]
        try:
            return _orig(pkg)
        except _meta.PackageNotFoundError:
            return "0.0.0"

    _meta.version = _patched


# ── Streamlit signal-handler patch ────────────────────────────────────────────

def _patch_streamlit_signals():
    """
    Streamlit tries to install signal handlers in _set_up_signal_handler(),
    which raises ValueError when called from a non-main thread.
    We patch the function to a no-op before importing streamlit.
    Graceful shutdown isn't needed — closing the window kills the process.
    """
    import streamlit.web.bootstrap as _bootstrap
    _bootstrap._set_up_signal_handler = lambda server: None


# ── Streamlit thread ──────────────────────────────────────────────────────────

def _run_streamlit():
    _patch_importlib_metadata()
    _patch_streamlit_signals()
    sys.argv = [
        "streamlit", "run", DASHBOARD_SCRIPT,
        "--server.port",              str(STREAMLIT_PORT),
        "--server.headless",          "true",
        "--server.address",           "127.0.0.1",
        "--browser.gatherUsageStats", "false",
        "--global.developmentMode",   "false",
    ]
    from streamlit.web import cli as stcli
    stcli.main()


# ── System tray icon ─────────────────────────────────────────────────────────

def _run_tray_icon():
    import pystray
    from PIL import Image as _Image

    # Load brain.ico, fall back to a plain coloured square.
    ico_path = os.path.join(BASE_DIR, "brain.ico")
    if os.path.exists(ico_path):
        icon_img = _Image.open(ico_path).convert("RGBA").resize((64, 64))
    else:
        icon_img = _Image.new("RGBA", (64, 64), (30, 58, 138, 255))

    def _open_dashboard(icon, item):
        webbrowser.open(f"http://127.0.0.1:{STREAMLIT_PORT}")

    def _quit(icon, item):
        icon.stop()
        os._exit(0)

    menu = pystray.Menu(
        pystray.MenuItem("Open Dashboard", _open_dashboard, default=True),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("Quit ADHD-CDSS", _quit),
    )

    tray = pystray.Icon("ADHD-CDSS", icon_img, "ADHD-CDSS", menu)
    tray.run()   # blocks main thread; double-click triggers default action


# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    splash = SplashScreen()

    def _startup():
        # Start Flask.
        threading.Thread(target=_run_flask, daemon=True, name="Flask").start()
        if not _wait_for_port(FLASK_PORT, timeout=60):
            splash.set_status("ERROR: Flask failed to start.")
            return

        splash.set_status("Flask ready — loading dashboard…")

        # Start Streamlit.
        threading.Thread(target=_run_streamlit, daemon=True, name="Streamlit").start()

        # Wait for Streamlit, then open browser and dismiss splash.
        if _wait_for_port(STREAMLIT_PORT, timeout=120):
            lan_ip = _get_lan_ip()
            print(f"Dashboard: http://127.0.0.1:{STREAMLIT_PORT}")
            print(f"Intake:    http://localhost:{FLASK_PORT}")
            print(f"Patient:   http://{lan_ip}:{FLASK_PORT}/play")
            webbrowser.open(f"http://127.0.0.1:{STREAMLIT_PORT}")
            # Close splash from the main thread via after().
            splash.root.after(0, splash.close)
        else:
            splash.set_status("ERROR: Dashboard failed to start.")

    threading.Thread(target=_startup, daemon=True, name="Startup").start()

    # Run tkinter mainloop — keeps splash alive and handles after() callbacks.
    # Once splash.close() is called it destroys the window but the mainloop
    # call below will raise TclError when the window is gone; we catch it and
    # just keep the main thread alive so daemon threads continue running.
    try:
        splash.root.mainloop()
    except Exception:
        pass

    # Show a system-tray icon so the user can quit cleanly.
    _run_tray_icon()


if __name__ == "__main__":
    main()
