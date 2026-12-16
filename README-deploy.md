# Deploying Camera Access Security Lab publicly

The lab is ready to host as a normal Python web service with HTTPS. HTTPS is important: it gives the
site a secure context, so the real camera dashboard works on phones too (not only the simulator).

- **GitHub repository:** <https://github.com/bigbeast286/camera-access-security-lab>
- **One-click Render Blueprint:** <https://render.com/deploy?repo=https://github.com/bigbeast286/camera-access-security-lab>
  (sign in with GitHub → **Apply** → wait for the HTTPS URL)

## Recommended: Render (free tier, HTTPS included)

### 1. Push the project to GitHub

Create an empty **public** repository on GitHub named `camera-access-security-lab` (no README, no
.gitignore — this folder already has them). Then from `camera-access-security-lab/`:

```powershell
git init
git add -A
git commit -m "Camera Access Security Lab: consent-based camera lab + security guide + phishing simulator"
git branch -M main
git remote add origin https://github.com/<your-username>/camera-access-security-lab.git
git push -u origin main
```

`.gitignore` keeps `.venv/`, `lab.db`, `__pycache__/` and log files out of the repository.

### 2. Create the Render service

**Option A — Blueprint (uses `render.yaml`):**

1. Sign in at <https://render.com> with GitHub.
2. **New + → Blueprint**, pick the `camera-access-security-lab` repo, click **Apply**.
3. Render reads `render.yaml`: Python runtime, `pip install -r requirements.txt`,
   `python serve.py`, free plan, `CASL_PUBLIC=1`, Python 3.13.7.

**Option B — Manual Web Service:**

1. **New + → Web Service**, connect the repo.
2. Runtime: **Python**; Build command: `pip install -r requirements.txt`; Start command: `python serve.py`.
3. Environment variables:
   - `CASL_PUBLIC` = `1`
   - `PYTHON_VERSION` = `3.13.7`
4. Instance type: Free. Create the service.

Render gives you a URL like `https://camera-access-security-lab.onrender.com` (HTTPS automatically).
The free tier sleeps after idle time; the first visit may take ~30–60 seconds to wake up.

### 3. Verify after deploy

Open these in a browser:

- `https://<your-app>.onrender.com/` → dashboard loads; camera prompt appears only after clicking **Camera Access**.
- `https://<your-app>.onrender.com/simulator` → phishing simulator works; no camera indicator.
- `https://<your-app>.onrender.com/api/health` → JSON with `"media_endpoints": 0`.
- Clearing the log is disabled on the public demo (`DELETE /api/logs` → 403).

## What public mode changes

- `CASL_PUBLIC=1` hides the **Clear log** button and rejects `DELETE /api/logs`.
- The activity log is **shared by all visitors** (newest 500 entries, plain text, no media). It may
  contain the short event details visitors generate; do not treat it as private. Don't log anything
  sensitive in it.
- The sidebar/footer label switches from "Local instance" to "Public demo".
- Waitress (production WSGI server) replaces the Flask development server.
- SQLite lives on the instance's ephemeral filesystem — logs reset when the instance restarts. For a
  demo that is fine; for persistence attach a disk or move to Postgres later.

## Privacy & safety on a public URL

- Camera frames, microphone audio, video and screenshots **never reach the server** — there is no
  upload/recording endpoint, and the browser preview stays in the visitor's tab.
- The server only stores the allow-listed text log entries and nothing else.
- The site has no accounts, no cookies and no analytics.
- Keep the consent-first design: never add hidden/auto camera activation.

## Alternatives

- **Railway / Fly.io / PythonAnywhere:** same start command `python serve.py`; set `CASL_PUBLIC=1` and
  make sure the platform's `PORT` is available (Railway sets it). HTTPS is provided.
- **VPS:** `python serve.py` behind Nginx/Caddy with a TLS certificate.
- **GitHub Pages:** not suitable — it only serves static files; the Flask backend and SQLite log would
  not work.
- **Quick tunnel for a short demo** (e.g. Cloudflare Tunnel / ngrok pointing at `http://127.0.0.1:5055`):
  works over HTTPS for phones, but the URL is temporary and the site is publicly reachable with no
  auth — stop the tunnel as soon as the demo ends.

## Local production-mode check

```powershell
set CASL_PUBLIC=1
.venv\Scripts\python.exe serve.py
# open http://127.0.0.1:5055 with the public-demo labels, clear log hidden
```
