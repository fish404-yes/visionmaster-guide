(() => {
  "use strict";

  const form = document.getElementById("station-checklist");
  const printFields = Array.from(form.querySelectorAll("[data-print-for]"), output => ({
    output,
    input: document.getElementById(output.dataset.printFor),
  }));

  function preparePrint() {
    for (const { output, input } of printFields) {
      const value = input instanceof HTMLSelectElement
        ? input.selectedOptions[0].textContent
        : input.value;
      output.textContent = value.trim();
    }
  }

  function readReview() {
    try {
      const record = JSON.parse(sessionStorage.getItem("vm-guide-review-v1"));
      if (!record || !["example", "manual"].includes(record.source)) return null;
      if (typeof record.batch !== "string" || record.batch.length > 24) return null;
      for (const pair of [record.reference, record.current]) {
        for (const point of [pair?.a, pair?.b]) {
          if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
        }
      }
      for (const axis of ["dx", "dy", "dr"]) {
        if (!Number.isFinite(record.calc?.[axis])) return null;
        for (const reading of [record.vm?.[axis], record.diff?.[axis]]) {
          if (reading !== null && !Number.isFinite(reading)) return null;
        }
      }
      return record;
    } catch {
      return null;
    }
  }

  function showReviewHandoff() {
    if (new URLSearchParams(location.search).get("review") !== "1") return;
    const panel = document.getElementById("review-handoff");
    const status = document.getElementById("review-handoff-status");
    const record = readReview();
    panel.hidden = false;
    if (!record) {
      status.textContent = "当前标签页没有可用的复算记录。请从现场复算页重新带入。";
      return;
    }

    const numberFormat = new Intl.NumberFormat("zh-CN", { useGrouping: false, maximumFractionDigits: 6 });
    function format(value) {
      if (value === null) return "—";
      const magnitude = Math.abs(value);
      return magnitude >= 1e9 || (magnitude > 0 && magnitude < 1e-6)
        ? value.toExponential(5) : numberFormat.format(value === 0 ? 0 : value);
    }

    const provenance = document.getElementById("review-provenance");
    const source = record.source === "example" ? "合成示例" : "手动填写";
    const batch = record.batch.trim();
    provenance.textContent = batch ? `${source} · 轮次 ${batch}` : source;
    provenance.hidden = false;
    for (const pair of ["reference", "current"]) {
      for (const name of ["a", "b"]) {
        const { x, y } = record[pair][name];
        document.getElementById(`review-${pair}-${name}`).textContent = `(${format(x)}, ${format(y)})`;
      }
    }
    for (const column of ["calc", "vm", "diff"]) {
      for (const axis of ["dx", "dy", "dr"]) {
        document.getElementById(`review-${column}-${axis}`).textContent = format(record[column][axis]);
      }
    }

    document.getElementById("review-record").hidden = false;
    const attach = document.getElementById("attach-review");
    attach.hidden = false;
    status.textContent = "核对坐标和读数后，可附到本表供平移和转角验收参考。";
    attach.addEventListener("click", () => {
      const included = panel.dataset.attached !== "true";
      panel.dataset.attached = String(included);
      attach.classList.toggle("button-primary", !included);
      attach.textContent = included ? "移除复算记录" : "附到验收表";
      status.textContent = included ? "已附到本次打印。验收结果和实测备注由你填写。" : "已从本次打印移除。可重新附上。";
    });
  }

  form.addEventListener("submit", event => event.preventDefault());
  function printChecklist() {
    if (!form.reportValidity()) return;
    preparePrint();
    window.print();
  }
  document.querySelectorAll("[data-print-checklist]").forEach(button => {
    button.addEventListener("click", printChecklist);
  });
  document.getElementById("send-delivery").addEventListener("click", () => {
    if (!form.reportValidity()) return;
    const field = name => document.getElementById("checklist-" + name).value.trim();
    const rows = Array.from(form.querySelectorAll(".checklist-table tbody tr"), row => ({
      item: row.querySelector("th").firstChild.textContent.trim(),
      criterion: row.querySelector(".check-criterion").textContent.trim(),
      measured: row.querySelector("textarea").value.trim(),
      outcome: row.querySelector("select").value,
    }));
    const review = document.getElementById("review-handoff").dataset.attached === "true" ? readReview() : null;
    const record = {
      project: field("project"),
      station: field("station"),
      version: field("version"),
      date: field("date"),
      tolerances: { x: field("tolerance-x"), y: field("tolerance-y"), r: field("tolerance-r") },
      rows,
      review,
    };
    try {
      sessionStorage.setItem("vm-guide-delivery-accept-v1", JSON.stringify({ schema: 1, record }));
      location.assign("delivery.html?accept=1");
    } catch {
      document.getElementById("send-delivery-status").textContent = "当前浏览器无法传递验收表，填写内容仍在此页。";
    }
  });
  window.addEventListener("beforeprint", preparePrint);
  showReviewHandoff();
  preparePrint();
  document.documentElement.classList.add("checklist-ready");
})();
