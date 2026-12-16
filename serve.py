"""Production entry point for public hosting (Waitress WSGI server).

Local development:  python app.py       (Flask dev server)
Phone LAN testing:  run-lan.bat        (Flask dev server on 0.0.0.0)
Public / hosted:    python serve.py    (Waitress, reads PORT env var)
"""
from __future__ import annotations

import os

from waitress import serve

from app import app

if __name__ == "__main__":
    host = os.environ.get("CASL_HOST", "0.0.0.0")
    port = int(os.environ.get("CASL_PORT", os.environ.get("PORT", "5055")))
    print(f"Camera Access Security Lab (waitress) -> http://{host}:{port}")
    serve(app, host=host, port=port, threads=8)
