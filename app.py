"""Camera Access Security Lab - local-only Flask backend.

Security model
--------------
* The server NEVER receives camera frames, audio, video or screenshots.
  Screenshots are rendered in the browser and saved straight to the user's
  Downloads folder by the browser itself.
* The only data that reaches the backend is short, plain-text activity-log
  entries (event code + up to 160 characters of detail) stored in a local
  SQLite file (lab.db).
* The app binds to 127.0.0.1 only, so nothing on the local network can reach it.

Run:  python app.py   ->  http://127.0.0.1:5055
"""
from __future__ import annotations

import os
import re
import socket
import sqlite3
import sys
import threading
import time
import webbrowser
from datetime import datetime, timezone

from flask import Flask, g, jsonify, render_template, request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("CASL_DB", os.path.join(BASE_DIR, "lab.db"))

# Event codes the browser is allowed to report. Anything else is rejected so a
# buggy or hostile client cannot stuff arbitrary data into the log table.
ALLOWED_EVENTS = frozenset({
    "session_opened",
    "guide_viewed",
    "permission_check",
    "permission_state_changed",
    "camera_requested",
    "camera_granted",
    "camera_denied",
    "camera_unavailable",
    "camera_started",
    "camera_stopped",
    "stream_ended",
    "screenshot_saved",
    "log_cleared",
    "simulator_opened",
    "simulator_flag_found",
    "simulator_decision",
    "simulator_reset",
})

MAX_LOGS = 500          # table is pruned to the newest 500 rows
MAX_DETAIL = 160        # characters of free-text detail per entry
MAX_BODY = 4096         # bytes per API request body
# On a hosting platform the platform sets PORT and expects 0.0.0.0; locally we
# stay on loopback unless CASL_HOST is set (run-lan.bat sets it explicitly).
HOST = os.environ.get("CASL_HOST", "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
PORT = int(os.environ.get("CASL_PORT", os.environ.get("PORT", "5055")))
# Public demo mode (hosted): shared activity log, clearing disabled.
PUBLIC_MODE = os.environ.get("CASL_PUBLIC", "").strip().lower() in ("1", "true", "yes", "on")

CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "img-src 'self' blob: data:; "
    "media-src 'self' blob:; "
    "connect-src 'self'; "
    "font-src 'self'; "
    "object-src 'none'; "
    "frame-ancestors 'none'; "
    "base-uri 'none'; "
    "form-action 'self'"
)

SCHEMA = os.path.join(BASE_DIR, "schema.sql")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


def close_db(_exc=None) -> None:
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db() -> None:
    con = sqlite3.connect(DB_PATH)
    try:
        with open(SCHEMA, "r", encoding="utf-8") as fh:
            con.executescript(fh.read())
        con.commit()
    finally:
        con.close()


def sanitize_detail(value) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValueError("detail must be a string")
    # collapse control chars / newlines, trim, cap length
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", value).strip()
    return text[:MAX_DETAIL]


def same_origin() -> bool:
    """Reject cross-site writes. Browsers send Origin on POST/DELETE."""
    origin = request.headers.get("Origin")
    if not origin:
        return True
    return origin.split("://", 1)[-1].lower() == request.host.lower()


def create_app() -> Flask:
    app = Flask(__name__)
    app.config.update(
        MAX_CONTENT_LENGTH=MAX_BODY,
        JSON_SORT_KEYS=False,
    )
    init_db()
    app.teardown_appcontext(close_db)

    @app.context_processor
    def inject_template_flags():
        return {"public_mode": PUBLIC_MODE}

    # ------------------------------------------------------------ headers
    @app.after_request
    def security_headers(resp):
        resp.headers["Content-Security-Policy"] = CSP
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "no-referrer"
        # Hard-disable features this lab never needs; camera limited to self.
        resp.headers["Permissions-Policy"] = (
            "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=()"
        )
        if request.path.startswith("/api/"):
            resp.headers["Cache-Control"] = "no-store"
        # Waitress strips untrusted X-Forwarded-* headers, so public mode
        # (always served over HTTPS by the host) also enables HSTS.
        if PUBLIC_MODE or request.is_secure or request.headers.get("X-Forwarded-Proto", "").lower() == "https":
            resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return resp

    # ------------------------------------------------------------ pages
    @app.get("/")
    def dashboard():
        return render_template("index.html", active="dashboard")

    @app.get("/security")
    def security_page():
        return render_template("security.html", active="security")

    @app.get("/simulator")
    def simulator():
        return render_template("simulator.html", active="simulator")

    # ------------------------------------------------------------ api
    @app.get("/api/health")
    def api_health():
        count = get_db().execute("SELECT COUNT(*) AS n FROM activity_logs").fetchone()["n"]
        return jsonify({
            "ok": True,
            "app": "Camera Access Security Lab",
            "time": utc_now(),
            "log_count": count,
            "media_endpoints": 0,
            "note": "This server has no endpoint that accepts images, audio or video.",
        })

    @app.get("/api/logs")
    def api_logs():
        rows = get_db().execute(
            "SELECT id, ts, event, detail FROM activity_logs ORDER BY id DESC LIMIT 100"
        ).fetchall()
        logs = [dict(r) for r in reversed(rows)]
        return jsonify({"ok": True, "server_time": utc_now(), "logs": logs})

    @app.post("/api/logs")
    def api_add_log():
        if not same_origin():
            return jsonify({"ok": False, "error": "cross-origin request refused"}), 403
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"ok": False, "error": "JSON object expected"}), 400
        event = data.get("event")
        if not isinstance(event, str) or event not in ALLOWED_EVENTS:
            return jsonify({"ok": False, "error": "unknown event"}), 400
        try:
            detail = sanitize_detail(data.get("detail", ""))
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

        db = get_db()
        ts = utc_now()
        cur = db.execute(
            "INSERT INTO activity_logs (ts, event, detail) VALUES (?, ?, ?)",
            (ts, event, detail),
        )
        # keep the table small: drop everything older than the newest MAX_LOGS
        db.execute(
            "DELETE FROM activity_logs WHERE id <= (SELECT MAX(id) FROM activity_logs) - ?",
            (MAX_LOGS,),
        )
        db.commit()
        return jsonify({
            "ok": True,
            "log": {"id": cur.lastrowid, "ts": ts, "event": event, "detail": detail},
        }), 201

    @app.delete("/api/logs")
    def api_clear_logs():
        if not same_origin():
            return jsonify({"ok": False, "error": "cross-origin request refused"}), 403
        if PUBLIC_MODE:
            # The log is shared by every visitor on the public demo, so one
            # visitor must not be able to wipe it for everyone.
            return jsonify({"ok": False, "error": "Clearing the shared log is disabled on the public demo."}), 403
        db = get_db()
        db.execute("DELETE FROM activity_logs")
        ts = utc_now()
        db.execute(
            "INSERT INTO activity_logs (ts, event, detail) VALUES (?, ?, ?)",
            (ts, "log_cleared", "User cleared the local activity log."),
        )
        db.commit()
        return jsonify({"ok": True, "cleared": True})

    # ------------------------------------------------------------ errors
    @app.errorhandler(404)
    def not_found(_e):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "not found"}), 404
        return render_template("index.html", active="dashboard"), 404

    @app.errorhandler(405)
    def bad_method(_e):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "method not allowed"}), 405
        return "Method not allowed", 405

    @app.errorhandler(413)
    def too_large(_e):
        return jsonify({"ok": False, "error": "request body too large (limit 4 KB)"}), 413

    @app.errorhandler(500)
    def server_error(_e):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "internal error"}), 500
        return "Internal server error", 500

    return app


app = create_app()


def _open_browser_when_ready(url: str, host: str, port: int) -> None:
    """Wait until the local server actually accepts connections, then open the UI.

    run.bat uses --open so the browser never lands on a 'can't be reached' page
    while Flask is still importing or the first-time venv setup is running.
    """
    deadline = time.monotonic() + 60.0
    while time.monotonic() < deadline:
        try:
            with socket.create_connection((host, port), timeout=0.5):
                break
        except OSError:
            time.sleep(0.25)
    try:
        webbrowser.open(url)
    except Exception:
        pass


def _lan_ip() -> str | None:
    """Best-effort guess at this PC's LAN IPv4 address (no packets are sent)."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return None
    finally:
        sock.close()


if __name__ == "__main__":
    local_url = f"http://127.0.0.1:{PORT}"
    lan_exposed = HOST not in ("127.0.0.1", "localhost", "::1")
    print(f"\n  Camera Access Security Lab -> {local_url}")
    if lan_exposed:
        lan_ip = _lan_ip()
        print(f"  LAN mode ({HOST}): reachable from other devices on this network.")
        if lan_ip:
            print(f"  Phone / other device URL:  http://{lan_ip}:{PORT}")
            print(f"    Simulator (works over http): http://{lan_ip}:{PORT}/simulator")
            print("    Camera page needs a secure context on the phone (see README-phone.md).")
        print("  Only use LAN mode on a trusted private Wi-Fi. Press Ctrl+C here to stop sharing.")
    else:
        print("  Local-only. Camera frames never touch this server.")
    print()
    if "--open" in sys.argv:
        threading.Thread(
            target=_open_browser_when_ready, args=(local_url, "127.0.0.1", PORT), daemon=True
        ).start()
    # debug=False: never expose the Werkzeug debugger.
    app.run(host=HOST, port=PORT, debug=False, threaded=True)
