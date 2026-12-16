/* Camera Access Security Lab - camera privacy checklist (browser localStorage only). */
(function () {
  "use strict";

  const KEY = "casl_checklist_v1";
  const boxes = Array.prototype.slice.call(
    document.querySelectorAll("#checklistList input[type='checkbox']")
  );
  if (!boxes.length) return;

  function load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      const data = raw ? JSON.parse(raw) : {};
      return data && typeof data === "object" ? data : {};
    } catch (err) {
      return {};
    }
  }

  function save(data) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(data));
    } catch (err) { /* storage blocked - checklist still works for this page view */ }
  }

  function update() {
    const total = boxes.length;
    let done = 0;
    boxes.forEach(function (box) {
      if (box.checked) done += 1;
      const item = box.closest(".check-item");
      if (item) item.classList.toggle("is-done", box.checked);
    });
    const pct = total ? Math.round((done / total) * 100) : 0;
    const bar = document.getElementById("checklistBar");
    const text = document.getElementById("checklistProgressText");
    const progress = document.getElementById("checklistProgress");
    if (bar) bar.style.width = pct + "%";
    if (text) text.textContent = done + " / " + total;
    if (progress) progress.setAttribute("aria-valuenow", String(done));
  }

  const saved = load();
  boxes.forEach(function (box) {
    box.checked = !!saved[box.dataset.key];
    box.addEventListener("change", function () {
      const data = load();
      data[box.dataset.key] = box.checked;
      save(data);
      update();
    });
  });
  update();

  const reset = document.getElementById("btnResetChecklist");
  if (reset) {
    reset.addEventListener("click", function () {
      boxes.forEach(function (box) { box.checked = false; });
      save({});
      update();
      if (window.CASL && window.CASL.toast) window.CASL.toast("Checklist reset.");
    });
  }
})();
