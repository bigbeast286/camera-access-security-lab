/* Camera Access Security Lab - shared helpers: activity log client, toast, init.
 * Only plain-text log entries are ever sent to the local Flask server.
 */
(function () {
  "use strict";

  const LOG_ENDPOINT = "/api/logs";
  let logChain = Promise.resolve();
  let refreshTimer = 0;
  let toastTimer = 0;

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  /* ---------------------------------------------------------------- toast */
  function toast(message, kind) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = message;
    el.className = "toast" + (kind ? " toast--" + kind : "");
    el.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.hidden = true;
    }, 3200);
  }

  /* ---------------------------------------------------------------- time */
  function formatTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso || "\u2014";
    try {
      return new Intl.DateTimeFormat(undefined, {
        day: "2-digit", month: "short",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        hour12: false
      }).format(d);
    } catch (err) {
      return d.toLocaleString();
    }
  }

  /* ---------------------------------------------------------------- log ui */
  function eventKind(ev) {
    if (ev === "camera_granted" || ev === "camera_started") return "good";
    if (ev === "camera_denied" || ev === "camera_unavailable" || ev === "stream_ended") return "bad";
    if (ev === "screenshot_saved") return "gold";
    if (ev === "camera_requested" || ev === "permission_check" || ev === "permission_state_changed") return "info";
    if (ev === "camera_stopped" || ev === "log_cleared" || ev === "simulator_reset") return "muted";
    if (ev === "simulator_decision") return "gold";
    if (ev === "simulator_flag_found" || ev === "simulator_opened") return "info";
    return "neutral";
  }

  function buildRow(entry) {
    const tr = document.createElement("tr");
    tr.dataset.event = entry.event;

    const tdId = document.createElement("td");
    tdId.className = "col-id mono";
    tdId.textContent = String(entry.id);

    const tdTs = document.createElement("td");
    tdTs.className = "col-ts mono";
    const time = document.createElement("time");
    time.dateTime = entry.ts;
    time.title = entry.ts;                       // raw UTC timestamp on hover
    time.textContent = formatTime(entry.ts);
    tdTs.appendChild(time);

    const tdEv = document.createElement("td");
    tdEv.className = "col-ev";
    const pill = document.createElement("span");
    pill.className = "ev ev--" + eventKind(entry.event);
    pill.textContent = entry.event;
    tdEv.appendChild(pill);

    const tdDetail = document.createElement("td");
    tdDetail.className = "col-detail";
    tdDetail.textContent = entry.detail || "\u2014";

    tr.append(tdId, tdTs, tdEv, tdDetail);
    return tr;
  }

  function renderLogs(logs) {
    const body = $("#logBody");
    if (!body) return;
    body.textContent = "";
    const countEl = $("#logCount");
    if (countEl) countEl.textContent = String(logs.length);
    if (!logs.length) {
      const tr = document.createElement("tr");
      tr.className = "log-empty";
      const td = document.createElement("td");
      td.colSpan = 4;
      td.textContent = "No activity recorded yet.";
      tr.appendChild(td);
      body.appendChild(tr);
      return;
    }
    const frag = document.createDocumentFragment();
    logs.forEach(function (entry) { frag.appendChild(buildRow(entry)); });
    body.appendChild(frag);
    const wrap = body.closest(".log-wrap");
    if (wrap) wrap.scrollTop = wrap.scrollHeight;
  }

  function refreshLogs() {
    const body = $("#logBody");
    if (!body) return Promise.resolve(null);
    return fetch(LOG_ENDPOINT, { credentials: "same-origin", cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderLogs(Array.isArray(data.logs) ? data.logs : []);
        return data;
      })
      .catch(function (err) {
        const tr = document.createElement("tr");
        tr.className = "log-empty";
        const td = document.createElement("td");
        td.colSpan = 4;
        td.textContent = "Could not load the activity log (" + err.message + "). Is the local server still running?";
        tr.appendChild(td);
        body.textContent = "";
        body.appendChild(tr);
        return null;
      });
  }

  function scheduleRefresh(delay) {
    if (!$("#logBody")) return;
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(refreshLogs, typeof delay === "number" ? delay : 70);
  }

  /* ---------------------------------------------------------------- log api */
  function postLog(event, detail) {
    const payload = JSON.stringify({ event: event, detail: detail || "" });
    return fetch(LOG_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: payload
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
          return data;
        });
      })
      .catch(function (err) {
        // Never break the camera UI because logging failed.
        console.warn("[CASL] log failed:", err.message);
        return null;
      });
  }

  /* Sequential queue so entries keep the order they happened in. */
  function log(event, detail) {
    logChain = logChain.then(function () {
      return postLog(event, detail).then(function (result) {
        if (result) scheduleRefresh(40);
        return result;
      });
    });
    return logChain;
  }

  /* ---------------------------------------------------------------- init */
  function init() {
    const page = document.body ? document.body.dataset.page : "";
    const body = $("#logBody");

    if (body) {
      const btnRefresh = $("#btnRefreshLogs");
      const btnClear = $("#btnClearLogs");
      if (btnRefresh) {
        btnRefresh.addEventListener("click", function () {
          refreshLogs().then(function (data) {
            if (data) toast("Activity log refreshed.");
          });
        });
      }
      if (btnClear) {
        btnClear.addEventListener("click", function () {
          if (!window.confirm("Clear the local activity log? The clear action itself is recorded.")) return;
          fetch(LOG_ENDPOINT, { method: "DELETE", credentials: "same-origin" })
            .then(function (res) {
              if (!res.ok) throw new Error("HTTP " + res.status);
              return refreshLogs();
            })
            .then(function () { toast("Activity log cleared."); })
            .catch(function (err) { toast("Could not clear log: " + err.message, "err"); });
        });
      }
      refreshLogs();
    }

    if (page === "dashboard") {
      log("session_opened", "Dashboard loaded. Camera is idle \u2014 nothing requested yet.");
    } else if (page === "security") {
      log("guide_viewed", "Security guide opened.");
    } else if (page === "simulator") {
      log("simulator_opened", "Phishing permission-prompt simulator opened. No real camera access.");
    }

    window.addEventListener("focus", function () {
      if ($("#logBody")) scheduleRefresh(250);
    });
  }

  window.CASL = {
    log: log,
    refreshLogs: refreshLogs,
    scheduleRefresh: scheduleRefresh,
    toast: toast,
    formatTime: formatTime,
    eventKind: eventKind
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
