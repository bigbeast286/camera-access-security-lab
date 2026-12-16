/* Camera Access Security Lab - phishing permission-prompt simulator (SAFE).
 *
 * This script deliberately NEVER touches:
 *   navigator.mediaDevices.getUserMedia, navigator.mediaDevices.enumerateDevices,
 *   navigator.permissions.query({name:"camera"}), <video>, MediaRecorder, WebRTC.
 * It only toggles CSS classes, text and the local plain-text activity log.
 */
(function () {
  "use strict";

  var FLAGS = {
    lookalike_domain: {
      title: "Lookalike, insecure address",
      why: "The address bar is drawn by the page, not the browser. The URL uses plain http:// (no encryption), a long hyphenated name and an odd .xyz domain meant to look official."
    },
    fake_allow: {
      title: "Fake in-page \u201cbrowser dialog\u201d",
      why: "That permission box is HTML inside the page. Real browser permission dialogs are drawn by the browser outside the page and can never be styled or imitated by a site."
    },
    urgency: {
      title: "Countdown & threat",
      why: "A ticking timer and \u201caccount will be suspended\u201d threat exist to rush you into clicking Allow. Real browser prompts never expire or threaten you."
    },
    face_scan: {
      title: "Face scan for a trivial task",
      why: "Proving you are human never needs a face scan. Biometric requests on random pages are a classic social-engineering lure \u2014 and a privacy risk."
    },
    bundling: {
      title: "Permission bundling",
      why: "The fine print asks for camera, microphone, location and notifications together. One task should never need all four \u2014 approve capabilities one at a time."
    },
    trust_claim: {
      title: "Unprovable trust claim",
      why: "\u201cYour video is never stored \u2014 100% secure\u201d means nothing without a privacy policy, company details or working contact links. It is reassurance, not a guarantee."
    }
  };

  var TOTAL = Object.keys(FLAGS).length;
  var found = {};
  var decided = false;
  var debriefShown = false;

  function $(id) { return document.getElementById(id); }
  function log(ev, detail) {
    if (window.CASL && window.CASL.log) window.CASL.log(ev, detail);
  }
  function toast(msg, kind) {
    if (window.CASL && window.CASL.toast) window.CASL.toast(msg, kind);
  }

  function sliceLogDetail(text) {
    return String(text).replace(/\s+/g, " ").trim().slice(0, 160);
  }

  /* ------------------------------------------------------------- ui state */
  function foundCount() {
    return Object.keys(found).length;
  }

  function paintFlagList() {
    var list = $("flagList");
    if (!list) return;
    Array.prototype.forEach.call(list.children, function (li) {
      var key = li.dataset.flag;
      var on = !!found[key];
      li.classList.toggle("is-found", on);
      var why = li.querySelector(".flag-why");
      if (why) {
        why.hidden = !on;
        why.textContent = on ? FLAGS[key].why : "";
      }
    });

    var n = foundCount();
    var pct = Math.round((n / TOTAL) * 100);
    if ($("flagCount")) $("flagCount").textContent = n + " / " + TOTAL;
    if ($("flagBar")) $("flagBar").style.width = pct + "%";
    var prog = $("flagProgress");
    if (prog) prog.setAttribute("aria-valuenow", String(n));

    if (n === TOTAL) showDebrief();
  }

  function markFound(key, opts) {
    opts = opts || {};
    if (!FLAGS[key] || found[key]) return false;
    found[key] = true;

    // highlight every element on the mock page carrying this flag
    Array.prototype.forEach.call(document.querySelectorAll("#mockSite [data-flag='" + key + "']"), function (el) {
      el.classList.add("is-flagged");
    });

    paintFlagList();
    if (opts.silentLog !== true) {
      log("simulator_flag_found", "Red flag spotted: " + FLAGS[key].title + " (" + foundCount() + "/" + TOTAL + ").");
    }
    return true;
  }

  function markElementFlagged(el) {
    var key = el && el.dataset ? el.dataset.flag : null;
    if (!key || !FLAGS[key]) return;
    var isNew = markFound(key);
    if (isNew) {
      toast("Red flag: " + FLAGS[key].title, "ok");
    }
  }

  function showDebrief() {
    if (debriefShown) return;
    debriefShown = true;
    var box = $("debrief");
    if (box) {
      box.hidden = false;
      if (box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  /* ------------------------------------------------------------- decisions */
  function decide(kind) {
    if (decided) return;
    decided = true;
    var box = $("simResult");
    var title = $("simResultTitle");
    var text = $("simResultText");
    if (!box || !title || !text) return;

    if (kind === "allow") {
      box.className = "sim-result sim-result--bad";
      title.textContent = "You pressed the fake Allow \u2014 here is what it means";
      text.textContent = "In this simulation nothing happened: no dialog was shown, no camera started, and the green chip still says REAL CAMERA OFF. On a real malicious page that click (or a real browser Allow) could hand the site a live camera stream to record, analyse or upload. If you ever allowed a camera by mistake: press the browser camera indicator to stop it, revoke Camera permission from the padlock / site-controls icon, close the tab, and report the page.";
      log("simulator_decision", "Simulated decision: pressed fake Allow. No camera was used or requested.");
      toast("Simulated only \u2014 no camera was touched.", "warn");
    } else {
      box.className = "sim-result sim-result--good";
      title.textContent = "Correct move \u2014 Block & leave";
      text.textContent = "If the real browser dialog ever appears: press Block (or dismiss it). If it was a page-drawn fake dialog, just close the tab. Then check the padlock / site-controls icon to make sure camera permission is blocked for that site. Reporting the URL helps protect other people.";
      log("simulator_decision", "Simulated decision: blocked and left. No camera was used or requested.");
      toast("Good call \u2014 block & leave.", "ok");
    }
    box.hidden = false;
  }

  /* ------------------------------------------------------------- countdown */
  function startCountdown() {
    var el = $("mockCountdown");
    if (!el) return function () {};
    var remaining = 30;
    var id = window.setInterval(function () {
      remaining -= 1;
      if (remaining <= 0) {
        remaining = 30;                       // fake urgency loop
      }
      el.textContent = "00:" + String(remaining).padStart(2, "0");
    }, 1000);
    return function () { window.clearInterval(id); };
  }

  /* ------------------------------------------------------------- reset */
  var stopCountdown = null;

  function resetSim(silent) {
    found = {};
    decided = false;
    debriefShown = false;

    Array.prototype.forEach.call(document.querySelectorAll("#mockSite .is-flagged"), function (el) {
      el.classList.remove("is-flagged");
    });
    paintFlagList();
    if ($("simResult")) $("simResult").hidden = true;
    if ($("debrief")) $("debrief").hidden = true;
    if ($("mockCountdown")) $("mockCountdown").textContent = "00:30";

    if (stopCountdown) { stopCountdown(); stopCountdown = null; }
    stopCountdown = startCountdown();

    if (!silent) {
      log("simulator_reset", "Simulator reset. No camera was used or requested.");
      toast("Simulation reset.", "ok");
    }
  }

  /* ------------------------------------------------------------- init */
  function init() {
    var site = $("mockSite");
    if (!site) return;                       // not the simulator page

    site.addEventListener("click", function (ev) {
      var el = ev.target.closest ? ev.target.closest("[data-flag]") : null;
      if (!el || !site.contains(el)) return;
      ev.preventDefault();
      // Clicking the fake in-page Allow/Block box also counts as clicking the fake dialog flag.
      markElementFlagged(el);
      if (el.dataset.flag === "fake_allow") {
        var pressedAllow = ev.target.closest(".mock-fake-btn--allow, .mock-fake-btn");
        if (pressedAllow) {
          // purely illustrative; never calls any camera API
        }
      }
    });

    site.addEventListener("keydown", function (ev) {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      var el = ev.target.closest ? ev.target.closest("[data-flag]") : null;
      if (!el || !site.contains(el)) return;
      ev.preventDefault();
      markElementFlagged(el);
    });

    var reveal = $("btnRevealFlags");
    if (reveal) {
      reveal.addEventListener("click", function () {
        var added = 0;
        Object.keys(FLAGS).forEach(function (key) {
          if (markFound(key, { silentLog: true })) added += 1;
        });
        if (added) {
          log("simulator_flag_found", "Revealed all red flags (" + TOTAL + "/" + TOTAL + "). No camera was used or requested.");
        }
        showDebrief();
        toast("All " + TOTAL + " red flags revealed.", "ok");
      });
    }

    var reset1 = $("btnResetSim");
    var reset2 = $("btnSimReset2");
    if (reset1) reset1.addEventListener("click", function () { resetSim(false); });
    if (reset2) reset2.addEventListener("click", function () {
      resetSim(false);
      var top = $("mockSite");
      if (top && top.scrollIntoView) top.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    var allow = $("btnSimAllow");
    var block = $("btnSimBlock");
    if (allow) allow.addEventListener("click", function () { decide("allow"); });
    if (block) block.addEventListener("click", function () { decide("block"); });

    resetSim(true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
