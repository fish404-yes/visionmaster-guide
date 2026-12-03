(() => {
  "use strict";

  const transferKey = "vm-guide-delivery-accept-v1";
  const outcomes = { pending: "待验收", ok: "通过", rework: "待修正", na: "不适用" };
  const toleranceLabels = { x: "ΔX (mm)", y: "ΔY (mm)", r: "ΔR (°)" };
  const reviewAxes = { dx: "ΔX (mm)", dy: "ΔY (mm)", dr: "ΔR (°)" };
  const rowsPerPage = 6;

  function empty() {
    return { project: "", station: "", version: "", date: "", tolerances: { x: "", y: "", r: "" }, rows: [], review: null };
  }

  function text(value, limit) {
    return typeof value === "string" ? value.trim().slice(0, limit) : "";
  }

  function tolerance(value) {
    const reading = text(value, 32);
    const valueAsNumber = Number(reading);
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(reading) &&
      Number.isFinite(valueAsNumber) && valueAsNumber >= 0
      ? reading : "";
  }

  function normalizeReview(review) {
    if (!review || !["example", "manual"].includes(review.source)) return null;
    const copies = { source: review.source, batch: text(review.batch, 24) };
    for (const period of ["reference", "current"]) {
      copies[period] = {};
      for (const name of ["a", "b"]) {
        const point = review[period]?.[name];
        if (!Number.isFinite(point?.x) || !Number.isFinite(point.y)) return null;
        copies[period][name] = { x: point.x, y: point.y };
      }
    }
    for (const column of ["calc", "vm", "diff"]) {
      copies[column] = {};
      for (const axis of Object.keys(reviewAxes)) {
        const value = review[column]?.[axis];
        if (!Number.isFinite(value) && !(column !== "calc" && value === null)) return null;
        copies[column][axis] = value;
      }
    }
    return copies;
  }

  function normalized(record) {
    const data = record && typeof record === "object" ? record : empty();
    return {
      project: text(data.project, 46),
      station: text(data.station, 46),
      version: text(data.version, 26),
      date: /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : "",
      tolerances: Object.fromEntries(Object.keys(toleranceLabels).map(axis => [axis, tolerance(data.tolerances?.[axis])])),
      rows: Array.isArray(data.rows) ? data.rows.filter(row => row && typeof row === "object").map(row => ({
        item: text(row.item, 36),
        criterion: text(row.criterion, 100),
        measured: text(row.measured, 90),
        outcome: Object.hasOwn(outcomes, row.outcome) ? row.outcome : "pending",
      })) : [],
      review: normalizeReview(data.review),
    };
  }

  function readTransfer() {
    try {
      const data = JSON.parse(sessionStorage.getItem(transferKey));
      const record = data?.record;
      if (data?.schema !== 1 || !Array.isArray(record?.rows)) return null;
      if (!["project", "station", "version", "date"].every(key => typeof record[key] === "string")) return null;
      if (!Object.keys(toleranceLabels).every(axis => typeof record.tolerances?.[axis] === "string")) return null;
      if (!record.rows.every(row => ["item", "criterion", "measured", "outcome"].every(key => typeof row?.[key] === "string"))) return null;
      return normalized(record);
    } catch {
      return null;
    }
  }

  function clearTransfer() {
    try {
      sessionStorage.removeItem(transferKey);
    } catch {
      return;
    }
  }

  function element(name, content, className) {
    const node = document.createElement(name);
    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function field(label, control) {
    const wrapper = element("label", undefined, "acceptance-field");
    wrapper.append(element("span", label), control);
    return wrapper;
  }

  function editInput(value, attributes, onInput, tag = "input") {
    const input = element(tag);
    for (const [name, property] of Object.entries(attributes)) input.setAttribute(name, property);
    input.value = value;
    input.addEventListener("input", () => onInput(input.value));
    return input;
  }

  function action(label, className, onClick) {
    const button = element("button", label, className);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  }

  function mount(host, record, onChange) {
    const data = normalized(record);
    const changed = () => onChange(normalized(data));
    const editor = element("div", undefined, "delivery-acceptance");
    const meta = element("div", undefined, "acceptance-meta");
    meta.append(field("验收日期", editInput(data.date, { type: "date", id: "delivery-acceptance-date" }, value => {
      data.date = value;
      changed();
    })));
    for (const [axis, label] of Object.entries(toleranceLabels)) {
      meta.append(field("允许误差 " + label, editInput(data.tolerances[axis], {
        type: "number", min: "0", step: "any", inputmode: "decimal", id: "delivery-tolerance-" + axis,
      }, value => {
        data.tolerances[axis] = value;
        changed();
      })));
    }
    const list = element("div", undefined, "acceptance-rows");
    const add = action("添加验收项", "button", () => {
      data.rows.push({ item: "", criterion: "", measured: "", outcome: "pending" });
      renderRows();
      changed();
      list.lastElementChild.querySelector("input")?.focus();
    });

    function renderRows() {
      if (!data.rows.length) {
        list.replaceChildren(element("p", "添加测试项目和现场实测记录，或从已有验收表带入。", "acceptance-empty"));
        return;
      }
      list.replaceChildren(...data.rows.map((row, index) => {
        const group = element("fieldset", undefined, "acceptance-row");
        const rating = element("select");
        for (const [key, label] of Object.entries(outcomes)) {
          const option = element("option", label);
          option.value = key;
          rating.append(option);
        }
        rating.value = row.outcome;
        rating.addEventListener("change", () => {
          row.outcome = rating.value;
          changed();
        });
        const editRow = name => value => {
          row[name] = value;
          changed();
        };
        const controls = element("div", undefined, "acceptance-row-fields");
        controls.append(
          field("检查项", editInput(row.item, { maxlength: "36", placeholder: "如固定点复拍", id: `delivery-check-${index}-item` }, editRow("item"))),
          field("人工结论", rating),
          field("验收要求", editInput(row.criterion, { maxlength: "100", rows: "2" }, editRow("criterion"), "textarea")),
          field("现场实测", editInput(row.measured, { maxlength: "90", rows: "2" }, editRow("measured"), "textarea"))
        );
        group.append(element("legend", `验收项 ${index + 1}`), controls);
        const remove = action("移除此项", "button acceptance-remove", () => {
          if ((row.item.trim() || row.criterion.trim() || row.measured.trim() || row.outcome !== "pending") &&
            !window.confirm("移除这条验收记录？")) return;
          data.rows.splice(index, 1);
          renderRows();
          changed();
          add.focus();
        });
        group.append(remove);
        return group;
      }));
    }

    const tools = element("div", undefined, "acceptance-tools");
    const existing = element("a", "另开工位验收表", "text-action");
    existing.href = "checklist.html";
    existing.target = "_blank";
    existing.rel = "noopener";
    tools.append(add, existing);
    editor.append(meta, list, tools);
    if (data.review) {
      const reviewText = element("p", "已随原验收表带入复算记录。文档将附上坐标和 VM 偏移对照。", "acceptance-review-note");
      reviewText.append(" ", action("移除复算附页", "button", () => {
        data.review = null;
        reviewText.remove();
        changed();
        add.focus();
      }));
      editor.append(reviewText);
    }
    host.replaceChildren(editor);
    renderRows();
  }

  function table(headers, rows, label) {
    const output = element("table", undefined, "acceptance-print-table");
    output.setAttribute("aria-label", label);
    const top = output.createTHead().insertRow();
    for (const heading of headers) {
      const cell = element("th", heading);
      cell.scope = "col";
      top.append(cell);
    }
    const body = output.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      const heading = element("th", row[0]);
      heading.scope = "row";
      tr.append(heading);
      for (const value of row.slice(1)) tr.insertCell().textContent = value;
    }
    return output;
  }

  function reviewPage(review) {
    const decimal = new Intl.NumberFormat("zh-CN", { useGrouping: false, maximumFractionDigits: 6 });
    const fmt = value => {
      if (value === null) return "未记录";
      const magnitude = Math.abs(value);
      return magnitude >= 1e9 || (magnitude > 0 && magnitude < 1e-6)
        ? value.toExponential(5) : decimal.format(value === 0 ? 0 : value);
    };
    const body = element("div", undefined, "delivery-acceptance-print");
    const source = review.source === "example" ? "合成示例" : "现场复算手填记录";
    body.append(element("p", [source, review.batch ? "轮次 " + review.batch : ""].filter(Boolean).join(" · "), "acceptance-print-context"));
    const pair = point => `(${fmt(point.x)}, ${fmt(point.y)})`;
    body.append(table(["点位", "示教 (mm)", "当前 (mm)"],
      ["a", "b"].map(name => ["Mark " + name.toUpperCase(), pair(review.reference[name]), pair(review.current[name])]),
      "原始坐标"));
    body.append(table(["偏移", "网页复算", "VM 读数", "VM−网页"],
      Object.entries(reviewAxes).map(([axis, label]) => [label, fmt(review.calc[axis]), fmt(review.vm[axis]), fmt(review.diff[axis])]),
      "偏移对照"));
    return { title: "复算记录", body };
  }

  function pages(record) {
    const data = normalized(record);
    const rows = data.rows.filter(row => row.item || row.criterion || row.measured || row.outcome !== "pending");
    const hasContext = data.date || Object.values(data.tolerances).some(Boolean);
    const count = Math.max(Math.ceil(rows.length / rowsPerPage), hasContext ? 1 : 0);
    const output = [];
    for (let index = 0; index < count; index++) {
      const body = element("div", undefined, "delivery-acceptance-print");
      const context = [data.project ? "验收项目 " + data.project : "", data.station ? "工位 " + data.station : "",
        data.version ? "VM " + data.version : "", data.date ? "验收日期 " + data.date : ""].filter(Boolean);
      if (context.length) body.append(element("p", context.join(" · "), "acceptance-print-context"));
      const tolerances = Object.entries(toleranceLabels).filter(([axis]) => data.tolerances[axis])
        .map(([axis, label]) => `${label} ${data.tolerances[axis]}`);
      if (tolerances.length) body.append(element("p", "允许误差  " + tolerances.join("  /  "), "acceptance-print-context"));
      if (rows.length) {
        const grid = table(["检查项", "验收要求", "现场实测", "结论"],
          rows.slice(index * rowsPerPage, (index + 1) * rowsPerPage).map(row =>
            [row.item || "待补充", row.criterion || "待补充", row.measured || "待补充", outcomes[row.outcome]]),
          "现场验收结果");
        grid.classList.add("acceptance-result-table");
        body.append(grid);
      } else {
        body.append(element("p", "实测记录待补充。"));
      }
      const title = count > 1 ? `工位验收记录（${index + 1}/${count}）` : "工位验收记录";
      output.push({ title, body });
    }
    if (data.review) output.push(reviewPage(data.review));
    return output;
  }

  window.VM_DELIVERY_ACCEPTANCE = { empty, normalize: normalized, readTransfer, clearTransfer, mount, pages };
})();
