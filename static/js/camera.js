/* Camera Access Security Lab - dashboard camera controller.
 *
 * Ground rules implemented here:
 *  - getUserMedia() is only ever called from an explicit button click.
 *  - Audio is never requested ({ video: ..., audio: false }).
 *  - The preview is shown only while a live stream exists, together with a
 *    visible "CAMERA ACTIVE" badge, an elapsed timer and the tab title change.
 *  - Stop Camera, hiding the tab (optional), page close / reload all stop every
 *    MediaStreamTrack. Screenshots are drawn on a local canvas and downloaded
 *    by the browser only - nothing is uploaded and nothing is recorded.
 */
(function () {
  "use strict";

  const AUTOSTOP_KEY = "casl_autostop";
  const DEFAULT_TITLE = "Dashboard \u00b7 Camera Access Security Lab";

  const state = {
    stream: null,
    track: null,
    requesting: false,
    startedAt: 0,
    timerId: 0,
    permStatus: null,
    lastPermState: "unknown",
    snapshotUrl: null
  };

  const els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function log(event, detail) {
    if (window.CASL && window.CASL.log) window.CASL.log(event, detail);
  }

  function toast(msg, kind) {
    if (window.CASL && window.CASL.toast) window.CASL.toast(msg, kind);
  }

  /* ------------------------------------------------------------ ui helpers */
  function setBadge(mode) {
    // mode: "off" | "requesting" | "live"
    if (!els.badge) return;
    els.badge.className = "badge badge--" + (mode === "live" ? "live" : mode === "requesting" ? "requesting" : "off");
    els.badge.dataset.state = mode;
    els.badgeText.textContent = mode === "live" ? "CAMERA ACTIVE" : mode === "requesting" ? "WAITING FOR PERMISSION" : "CAMERA OFF";
  }

  function updatePermissionUI(stateName) {
    const map = {
      granted: {
        value: "Granted",
        note: "The browser remembers this choice for this site. The camera still only starts when you click."
      },
      denied: {
        value: "Blocked",
        note: "Camera is blocked for this site. Reset it from the padlock / site-controls icon in the address bar."
      },
      prompt: {
        value: "Not decided",
        note: "Your browser will show its official permission dialog on the next request."
      },
      unknown: {
        value: "Ask on request",
        note: "This browser doesn't expose the camera permission state to pages. The official dialog decides on each request."
      }
    };
    const info = map[stateName] || map.unknown;
    if (els.permBox) els.permBox.dataset.state = stateName;
    if (els.permValue) els.permValue.textContent = info.value;
    if (els.permNote) els.permNote.textContent = info.note;
  }

  function showError(title, text) {
    if (!els.errorBox) return;
    els.errorTitle.textContent = title;
    els.errorText.textContent = text;
    els.errorBox.hidden = false;
  }

  function clearError() {
    if (els.errorBox) els.errorBox.hidden = true;
  }

  function formatElapsed(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return m + ":" + s;
  }

  function clockTime(d) {
    try {
      return d.toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch (err) {
      return d.toISOString().slice(11, 19);
    }
  }

  function updateFacts() {
    const active = !!state.stream;
    if (els.streamState) els.streamState.textContent = active ? "Live (video only)" : "Stopped";
    if (els.audioState) els.audioState.textContent = "Never requested";
    if (els.trackCount) els.trackCount.textContent = active ? String(state.stream.getVideoTracks().length) : "0";

    if (!active) {
      if (els.resolutionInfo) els.resolutionInfo.textContent = "\u2014";
      if (els.frameRateInfo) els.frameRateInfo.textContent = "\u2014";
      if (els.activeSince) els.activeSince.textContent = "\u2014";
      return;
    }

    const settings = (state.track && state.track.getSettings) ? state.track.getSettings() : {};
    const w = settings.width || els.video.videoWidth || null;
    const h = settings.height || els.video.videoHeight || null;
    const fps = settings.frameRate ? Math.round(settings.frameRate) : null;
    if (els.resolutionInfo) els.resolutionInfo.textContent = w && h ? w + " \u00d7 " + h : "Detecting\u2026";
    if (els.frameRateInfo) els.frameRateInfo.textContent = fps ? fps + " fps" : "Detecting\u2026";
    if (els.activeSince) els.activeSince.textContent = state.startedAt ? clockTime(new Date(state.startedAt)) : "\u2014";
  }

  function updateUI() {
    const active = !!state.stream;
    if (els.btnAccess) els.btnAccess.disabled = active || state.requesting;
    if (els.btnStart) els.btnStart.disabled = active || state.requesting;
    if (els.btnStop) els.btnStop.disabled = !active;
    if (els.btnShot) els.btnShot.disabled = !active;

    if (els.stage) els.stage.classList.toggle("is-live", active);
    if (els.video) els.video.hidden = !active;
    if (els.placeholder) els.placeholder.hidden = active;
    if (els.liveUi) els.liveUi.hidden = !active;

    if (els.helper) {
      if (state.requesting) {
        els.helper.textContent = "Waiting for your decision in the browser's permission prompt\u2026";
      } else if (active) {
        els.helper.textContent = "Streaming locally. Press Stop Camera \u2014 or hide / close this tab \u2014 to end every track.";
      } else if (state.lastPermState === "denied") {
        els.helper.textContent = "Camera is blocked for this site. Use the padlock / site-controls icon in the address bar to reset it, then try again.";
      } else if (state.lastPermState === "granted") {
        els.helper.textContent = "Camera is stopped. The browser remembers your permission, but nothing starts until you click a button.";
      } else {
        els.helper.textContent = "Camera is idle. Nothing has been requested from your browser yet.";
      }
    }
    updateFacts();
  }

  /* ------------------------------------------------------------ timer/title */
  function renderTimer() {
    if (!state.startedAt || !els.activeTimer) return;
    els.activeTimer.textContent = formatElapsed(Date.now() - state.startedAt);
  }

  function startTimer() {
    stopTimer();
    state.timerId = window.setInterval(renderTimer, 250);
    renderTimer();
    document.title = "\u25cf CAMERA ACTIVE \u2014 Camera Access Security Lab";
  }

  function stopTimer() {
    if (state.timerId) window.clearInterval(state.timerId);
    state.timerId = 0;
    if (els.activeTimer) els.activeTimer.textContent = "00:00";
    document.title = DEFAULT_TITLE;
  }

  /* ------------------------------------------------------------ snapshot */
  function clearSnapshot() {
    if (state.snapshotUrl) {
      try { URL.revokeObjectURL(state.snapshotUrl); } catch (err) { /* ignore */ }
      state.snapshotUrl = null;
    }
    if (els.shotImg) els.shotImg.removeAttribute("src");
    if (els.shotPreview) els.shotPreview.hidden = true;
  }

  function takeScreenshot() {
    if (!state.stream || !els.video) {
      toast("Start the camera before taking a screenshot.", "warn");
      return;
    }
    const w = els.video.videoWidth, h = els.video.videoHeight;
    if (!w || !h) {
      toast("The preview has no frame yet \u2014 try again in a second.", "warn");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      toast("Canvas is not available in this browser.", "err");
      return;
    }
    ctx.drawImage(els.video, 0, 0, w, h);

    canvas.toBlob(function (blob) {
      if (!blob) {
        toast("Screenshot failed: the browser returned an empty image.", "err");
        return;
      }
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const a = document.createElement("a");
      a.href = url;
      a.download = "camera-snapshot-" + stamp + ".png";
      document.body.appendChild(a);
      a.click();
      a.remove();

      if (state.snapshotUrl) {
        try { URL.revokeObjectURL(state.snapshotUrl); } catch (err) { /* ignore */ }
      }
      state.snapshotUrl = url;
      if (els.shotImg) els.shotImg.src = url;
      if (els.shotPreview) els.shotPreview.hidden = false;

      const kb = Math.max(1, Math.round(blob.size / 1024));
      log("screenshot_saved", "Local PNG snapshot " + w + "\u00d7" + h + " (~" + kb + " KB) downloaded by the browser. Never uploaded.");
      toast("Screenshot saved to your Downloads folder (local only).", "ok");
    }, "image/png");
  }

  /* ------------------------------------------------------------ permission */
  async function queryPermission() {
    if (!navigator.permissions || !navigator.permissions.query) return "unknown";
    try {
      const status = await navigator.permissions.query({ name: "camera" });
      if (!state.permStatus) {
        state.permStatus = status;
        status.addEventListener("change", function () {
          const st = status.state;
          state.lastPermState = st;
          updatePermissionUI(st);
          updateUI();
          log("permission_state_changed", "Browser reports camera permission is now: " + st + ".");
        });
      }
      return status.state;
    } catch (err) {
      // Some browsers do not allow querying "camera" - fall back to unknown.
      return "unknown";
    }
  }

  /* ------------------------------------------------------------ errors */
  function describeError(err) {
    const name = (err && err.name) || "Error";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return {
        event: "camera_denied",
        detail: "getUserMedia rejected: permission blocked or the prompt was dismissed.",
        title: "Permission not granted",
        text: "The browser blocked or dismissed the request. If you clicked Block by mistake, open the padlock / site-controls icon in the address bar, set Camera to Allow, then press Camera Access again."
      };
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return {
        event: "camera_unavailable",
        detail: "getUserMedia rejected: no camera device reported by Windows or the browser.",
        title: "No camera found",
        text: "Windows does not report a webcam to the browser. Check that the camera is connected, enabled in Device Manager, and allowed under Settings \u2192 Privacy & security \u2192 Camera."
      };
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return {
        event: "camera_unavailable",
        detail: "getUserMedia rejected: camera is busy or blocked by OS privacy settings.",
        title: "Camera is busy",
        text: "Another app is probably using the webcam, or Windows privacy settings block desktop apps from the camera. Close apps like Teams, Zoom or Camera and try again."
      };
    }
    if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
      return {
        event: "camera_unavailable",
        detail: "getUserMedia rejected: requested resolution/facing constraints not supported.",
        title: "Camera could not match the requested quality",
        text: "The webcam does not support the requested resolution. Try Start Camera again."
      };
    }
    if (name === "SecurityError") {
      return {
        event: "camera_unavailable",
        detail: "getUserMedia rejected: page is not a secure context.",
        title: "Insecure context",
        text: "Browsers only allow camera access on HTTPS or on http://127.0.0.1 / http://localhost. Open the lab at http://127.0.0.1:5055."
      };
    }
    if (name === "AbortError") {
      return {
        event: "camera_unavailable",
        detail: "getUserMedia aborted by the browser or camera hardware.",
        title: "Camera hardware error",
        text: "The browser could not start the camera device. Reconnect the webcam or restart the browser."
      };
    }
    return {
      event: "camera_unavailable",
      detail: "getUserMedia rejected: " + name + (err && err.message ? " \u2014 " + err.message : ""),
      title: "Camera could not start",
      text: "The browser reported: " + name + (err && err.message ? " \u2014 " + err.message : "")
    };
  }

  /* ------------------------------------------------------------ request */
  async function requestCamera(source) {
    if (state.requesting || state.stream) return;
    clearError();

    if (!window.isSecureContext || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      const insecure = !window.isSecureContext;
      setBadge("off");
      showError(
        insecure ? "Insecure context" : "Camera API unavailable",
        insecure
          ? "Camera access needs HTTPS or http://127.0.0.1. Open the lab at http://127.0.0.1:5055 (not via a LAN IP or file://)."
          : "This browser does not expose navigator.mediaDevices.getUserMedia. Use a recent Chrome, Edge or Firefox."
      );
      log("camera_unavailable", insecure ? "Blocked before request: page is not a secure context." : "Blocked before request: MediaDevices API missing.");
      updateUI();
      return;
    }

    state.requesting = true;
    setBadge("requesting");
    updateUI();
    const permBefore = state.lastPermState;
    log("camera_requested", "Triggered by \u201c" + source + "\u201d. Video only (audio:false). Browser permission before request: " + permBefore + ".");

    let stream = null;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
      } catch (firstErr) {
        if (firstErr && firstErr.name === "OverconstrainedError") {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw firstErr;
        }
      }
    } catch (err) {
      state.requesting = false;
      setBadge("off");
      const info = describeError(err);
      showError(info.title, info.text);
      log(info.event, info.detail + (err && err.name ? " [" + err.name + "]" : ""));
      const st = await queryPermission();
      state.lastPermState = st;
      updatePermissionUI(st);
      updateUI();
      return;
    }

    state.requesting = false;

    // Defensive: the request never asks for audio, but make sure anyway.
    stream.getAudioTracks().forEach(function (t) { t.stop(); });
    const videoTracks = stream.getVideoTracks();
    if (!videoTracks.length) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      setBadge("off");
      showError("No video track", "The browser approved the request but returned no video track.");
      log("camera_unavailable", "Stream had no video tracks; stopped immediately.");
      updateUI();
      return;
    }

    state.stream = stream;
    state.track = videoTracks[0];
    state.startedAt = Date.now();

    els.video.srcObject = stream;
    els.video.muted = true;
    try {
      await els.video.play();
    } catch (err) {
      /* Muted + playsinline normally autoplays; the stream is still live. */
    }

    // If the device disappears or the browser ends the track on its own.
    state.track.addEventListener("ended", function () {
      if (state.stream === stream) {
        stopCamera("stream ended by browser or device", { external: true });
      }
    });

    state.lastPermState = "granted";
    updatePermissionUI("granted");
    setBadge("live");
    startTimer();
    updateUI();
    clearError();

    const s = state.track.getSettings ? state.track.getSettings() : {};
    const w = s.width || els.video.videoWidth || "?";
    const h = s.height || els.video.videoHeight || "?";
    const fps = s.frameRate ? Math.round(s.frameRate) : null;
    const label = String(state.track.label || "camera").slice(0, 60);

    log("camera_granted", "getUserMedia approved. 1 video track, audio never requested." +
      (permBefore === "granted" ? " (This origin already had permission from an earlier visit.)" : ""));
    log("camera_started", "Live preview started via \u201c" + source + "\u201d \u2014 " + w + "\u00d7" + h +
      (fps ? " @ " + fps + " fps" : "") + ". Device: " + label + ".");
    toast("Camera is live \u2014 preview only, nothing is recorded or uploaded.", "ok");
  }

  /* ------------------------------------------------------------ stop */
  function stopCamera(reason, opts) {
    opts = opts || {};
    const stream = state.stream;
    if (!stream) return;

    const elapsed = state.startedAt ? Math.round((Date.now() - state.startedAt) / 1000) : 0;
    state.stream = null;
    state.track = null;
    state.startedAt = 0;

    stream.getTracks().forEach(function (t) {
      try { t.stop(); } catch (err) { /* ignore */ }
    });
    if (els.video) {
      try { els.video.pause(); } catch (err) { /* ignore */ }
      els.video.srcObject = null;
    }

    stopTimer();
    clearSnapshot();
    setBadge("off");
    clearError();
    state.requesting = false;
    updateUI();

    if (opts.external) {
      log("stream_ended", "Camera track ended outside this page (" + reason + "). Preview cleared; active for " + elapsed + "s.");
      toast("The camera stream ended unexpectedly. Preview cleared.", "warn");
    } else {
      log("camera_stopped", "All tracks stopped (" + reason + "). Active for " + elapsed + "s.");
      if (!opts.silent) toast("Camera stopped \u2014 all tracks ended.", "ok");
    }
  }

  /* ------------------------------------------------------------ page lifecycle */
  function emergencyStopOnUnload() {
    const stream = state.stream;
    if (!stream) return;
    const elapsed = state.startedAt ? Math.round((Date.now() - state.startedAt) / 1000) : 0;
    state.stream = null;
    state.track = null;
    state.startedAt = 0;
    stream.getTracks().forEach(function (t) {
      try { t.stop(); } catch (err) { /* ignore */ }
    });
    stopTimer();
    const payload = JSON.stringify({
      event: "camera_stopped",
      detail: "All tracks stopped (page closed or reloaded). Active for " + elapsed + "s."
    });
    let sent = false;
    try {
      if (navigator.sendBeacon) {
        sent = navigator.sendBeacon("/api/logs", new Blob([payload], { type: "application/json" }));
      }
    } catch (err) { sent = false; }
    if (!sent) log("camera_stopped", "All tracks stopped (page closed or reloaded). Active for " + elapsed + "s.");
  }

  /* ------------------------------------------------------------ init */
  function init() {
    els.video = $("preview");
    if (!els.video) return;            // not the dashboard page

    els.stage = $("stage");
    els.placeholder = $("placeholder");
    els.liveUi = $("liveUi");
    els.activeTimer = $("activeTimer");
    els.badge = $("cameraBadge");
    els.badgeText = $("cameraBadgeText");
    els.btnAccess = $("btnAccess");
    els.btnStart = $("btnStart");
    els.btnStop = $("btnStop");
    els.btnShot = $("btnShot");
    els.helper = $("helperText");
    els.errorBox = $("errorBox");
    els.errorTitle = $("errorTitle");
    els.errorText = $("errorText");
    els.permBox = $("permBox");
    els.permValue = $("permValue");
    els.permNote = $("permNote");
    els.streamState = $("streamState");
    els.resolutionInfo = $("resolutionInfo");
    els.frameRateInfo = $("frameRateInfo");
    els.trackCount = $("trackCount");
    els.audioState = $("audioState");
    els.activeSince = $("activeSince");
    els.autoStop = $("autoStopToggle");
    els.btnPermCheck = $("btnPermCheck");
    els.shotPreview = $("shotPreview");
    els.shotImg = $("shotImg");

    // Auto-stop preference (default on).
    let autoStop = true;
    try {
      const saved = window.localStorage.getItem(AUTOSTOP_KEY);
      if (saved === "0") autoStop = false;
    } catch (err) { /* storage can be blocked */ }
    if (els.autoStop) {
      els.autoStop.checked = autoStop;
      els.autoStop.addEventListener("change", function () {
        try { window.localStorage.setItem(AUTOSTOP_KEY, els.autoStop.checked ? "1" : "0"); } catch (err) { /* ignore */ }
        if (els.autoStop.checked && document.hidden && state.stream) {
          stopCamera("tab hidden \u2014 auto-stop");
        }
        toast(els.autoStop.checked ? "Auto-stop when tab is hidden: ON" : "Auto-stop when tab is hidden: OFF");
      });
    }

    els.btnAccess.addEventListener("click", function () { requestCamera("Camera Access button"); });
    els.btnStart.addEventListener("click", function () { requestCamera("Start Camera button"); });
    els.btnStop.addEventListener("click", function () { stopCamera("Stop button"); });
    els.btnShot.addEventListener("click", takeScreenshot);

    if (els.btnPermCheck) {
      els.btnPermCheck.addEventListener("click", function () {
        queryPermission().then(function (st) {
          state.lastPermState = st;
          updatePermissionUI(st);
          updateUI();
          log("permission_check", "User re-checked permission status. Browser reports: " + st + ".");
          toast("Permission status: " + (st === "granted" ? "Granted" : st === "denied" ? "Blocked" : st === "prompt" ? "Not decided" : "Unknown") + ".");
        });
      });
    }

    els.video.addEventListener("loadedmetadata", function () {
      if (state.stream) updateFacts();
    });

    // Stop when the tab goes to the background (optional, recommended default).
    document.addEventListener("visibilitychange", function () {
      if (document.hidden && state.stream && (!els.autoStop || els.autoStop.checked)) {
        stopCamera("tab hidden \u2014 auto-stop", { silent: true });
        toast("Camera stopped automatically because the tab was hidden.", "ok");
      }
    });

    // Stop on close / reload / navigation away. pagehide is the reliable hook.
    window.addEventListener("pagehide", emergencyStopOnUnload);

    // If the user comes back via back/forward cache, make sure no stale UI remains.
    window.addEventListener("pageshow", function (ev) {
      if (ev.persisted) {
        setBadge("off");
        updateUI();
      }
    });

    setBadge("off");
    updateUI();

    queryPermission().then(function (st) {
      state.lastPermState = st;
      updatePermissionUI(st);
      updateUI();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
