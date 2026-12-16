# Testing the lab on your phone

Yes — your phone can load the lab over the same Wi-Fi, with one important catch: **a phone browser only
allows the real camera on HTTPS pages**, not on `http://192.168.x.x`. The simulator page never uses the
camera, so it works on the phone over plain HTTP right away. The camera dashboard needs one extra step.

## Step 1 — Start phone test mode on the PC

1. Make sure the phone and the PC are on the **same Wi-Fi** (prefer a private/home network, not public Wi-Fi).
2. Double-click **`run-lan.bat`** in `camera-access-security-lab\`.
3. If Windows Defender Firewall asks, tick **Private networks** and click **Allow access**.
4. The black console window prints your phone URL, e.g.:
   ```
   Phone / other device URL:  http://192.168.1.23:5055
   ```
   (You can also find the IPv4 address with `ipconfig` in Command Prompt.)
5. Keep that window open while testing. Press `Ctrl+C` in it when you are done — the LAN sharing stops
   immediately.

## Step 2 — Open on the phone

### A. Phishing simulator (works on any phone, no extra setup)

Open in Safari / Chrome on the phone:

```
http://<PC-IP>:5055/simulator
```

This is the recommended phone test. The simulator is plain HTML/CSS/JS and never calls the camera, so
HTTP is fine. Everything works: red-flag hunt, debrief, decisions, activity log.

### B. Real camera dashboard (phone camera features)

Browsers only allow `navigator.mediaDevices.getUserMedia()` on a **secure context** (HTTPS, or `localhost`
/ `127.0.0.1`). On `http://192.168.x.x:5055` the phone browser blocks camera access — the lab will show
"Camera API unavailable / Insecure context". You have two options:

**Option 1 — Android Chrome flag (easiest, local only)**

1. On the phone open Chrome and go to `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.
2. Set it to **Enabled** and enter the exact origin, e.g. `http://192.168.1.23:5055`.
3. Tap **Relaunch**.
4. Open `http://192.168.1.23:5055/`, press **Camera Access**, and allow the official browser prompt.
5. After testing, go back to the flag and **Reset all** / disable it.

**Option 2 — HTTPS tunnel (works on iPhone and Android)**

Use a temporary HTTPS tunnel (Cloudflare Tunnel, ngrok, etc.) pointing at `http://127.0.0.1:5055` and open
the HTTPS URL it gives you on the phone. Caveats: run the PC in normal mode (`run.bat`, not `run-lan.bat`),
and the lab becomes reachable from the internet through the tunnel while it runs — there is no login on
this lab, so stop the tunnel the moment you finish testing. Never use a tunnel on a shared/untrusted network.

**Option 3 — test camera on the PC only**

Use the phone only for the simulator (`/simulator`) and test the real camera dashboard on the PC at
`http://127.0.0.1:5055`. This is the simplest and safest split.

## Notes

- **LAN mode scope:** `run-lan.bat` binds Flask to `0.0.0.0` so other devices on your Wi-Fi can reach it.
  `run.bat` stays loopback-only (`127.0.0.1`) as the default. Only use LAN mode on a trusted private network.
- **Activity log:** phone actions are stored in the same local `lab.db` and appear in the dashboard log.
- **No camera frames reach the server** in either mode. Screenshots are downloaded by the phone browser to
  the phone's Downloads folder and never uploaded.
- **Firewall blocked?** Run PowerShell as Administrator once:
  ```powershell
  New-NetFirewallRule -DisplayName "Camera Lab LAN 5055" -Direction Inbound -Protocol TCP -LocalPort 5055 -Action Allow -Profile Private
  ```
  (Only do this on a trusted network; delete it later with `Remove-NetFirewallRule -DisplayName "Camera Lab LAN 5055"`.)
