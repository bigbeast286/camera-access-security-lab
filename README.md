# Camera Access Security Lab

An educational cybersecurity lab that shows **when and how a website can use your camera** — the honest
way. It asks your browser for camera access only when you click, only through the official browser
permission dialog, shows clearly while the camera is active, and stops every track when you press Stop,
hide the tab or close it. Nothing is recorded, uploaded or stored on the server.

- **Stack:** Python 3 + Flask, plain HTML/CSS/JS (Browser MediaDevices API), SQLite.
- **No external CDNs/fonts/images** — works fully offline and under a strict CSP.

## Features

| Page | What it does |
| --- | --- |
| `/` Dashboard | **Camera Access** button (official prompt), **Start** / **Stop Camera**, live preview with "CAMERA ACTIVE" badge + timer, permission status card, stream facts, **Take Screenshot** (local canvas → browser Downloads, never uploaded), timestamped SQLite **activity log**, **camera privacy checklist** (localStorage). |
| `/security` Security guide | How malicious sites misuse camera permissions: 8 attack patterns (social engineering, one-time consent + silent reuse, fake "camera off" UI, permission bundling, capture & exfiltration, malicious extensions, lookalike domains/fake prompts, stalkerware apps), real vs fake prompt debrief, incident response steps, and exercises to test the lab. |
| `/simulator` Phishing simulator | A **safe mock** malicious "verify you are human" page. It never calls `getUserMedia()` and never touches the real camera. Hunt 6 red flags, then choose Allow / Block and read the debrief. |

## Run locally (Windows)

```bat
run.bat
```

First run creates `.venv` and installs Flask (about 20–40 seconds, once). Then the browser opens
**http://127.0.0.1:5055** automatically when the server is ready. Keep the console window open.

Manual start:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe app.py
```

## Test on your phone

- **Same Wi-Fi (LAN mode):** run `run-lan.bat`, open the printed `http://<pc-ip>:5055/simulator` URL on
  the phone. The simulator works over HTTP on any phone. The real camera dashboard needs HTTPS (Android
  Chrome flag or a tunnel) — see [`README-phone.md`](README-phone.md).
- **Public HTTPS URL:** once deployed (see below), open the site on any phone — camera features work
  because HTTPS is a secure context.

## Make it public

The app is deployment-ready for any Python host that gives an HTTPS URL (Render, Railway, Fly.io,
PythonAnywhere, a VPS). Files: `serve.py` (Waitress WSGI server), `Procfile`, `render.yaml`,
`requirements.txt`.

Step-by-step instructions: [`README-deploy.md`](README-deploy.md).

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | — | Set automatically by hosts like Render; makes the app bind `0.0.0.0` and use that port. |
| `CASL_HOST` | `127.0.0.1` (or `0.0.0.0` if `PORT` is set) | Interface to bind. `run-lan.bat` sets `0.0.0.0` for phone testing. |
| `CASL_PORT` | `5055` (or `PORT`) | Port to listen on. |
| `CASL_PUBLIC` | off | `1` = public demo mode: shared activity log, "Clear log" disabled (server returns 403). |
| `CASL_DB` | `lab.db` next to `app.py` | SQLite database path. |

## Security model

- The server **never receives** camera frames, audio, video or screenshots. Screenshots are drawn on a
  local `<canvas>` and downloaded by the browser.
- Only short plain-text log entries reach the backend: allow-listed event codes + up to 160 sanitized
  characters, stored in SQLite (`lab.db`, newest 500 rows). Request bodies are capped at 4 KB (413);
  unknown events are rejected (400); cross-origin writes are rejected (403).
- Hardened response headers: strict CSP (`script-src 'self'`), `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()`, and HSTS on HTTPS.
- Camera is requested as `{ video: …, audio: false }`; microphone is never requested. All tracks are
  stopped on Stop, tab hide (optional auto-stop, on by default), page close / reload (`pagehide`).
- It deliberately refuses to implement covert/"hidden after one click" camera access — that is spyware,
  not a security lab.

## Tests

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -c "import app; c=app.app.test_client(); print([c.get(p).status_code for p in ['/', '/security', '/simulator', '/api/health']])"
```
