(() => {
  "use strict";

  const model = window.VM_MARK;
  const chart = window.VM_MARK_CHART;
  const { measure, offset, wrapDegrees, movePoint } = model;
  const form = document.querySelector("#review-form");
  const canvas = document.querySelector("#review-chart");
  const slider = document.querySelector("#preview-angle");
  const exportButton = document.querySelector("#review-export");
  const $ = selector => document.querySelector(selector);
  const axes = [["dx", "ΔX (mm)"], ["dy", "ΔY (mm)"], ["dr", "ΔR (°)"]];
  const formatter = new Intl.NumberFormat("zh-CN", { useGrouping: false, maximumFractionDigits: 6 });
  let source = "manual";
  let record;
  let geometry;
  let dragFrame;

  function field(name, label, markCoordinate = false) {
    return `<label>${label}<input name="${name}" type="number" step="any" inputmode="decimal"${markCoordinate ? " data-mark-coordinate" : ""}></label>`;
  }

  function pointFields(name, label, markCoordinate = false) {
    return field(name + "-x", label + " X", markCoordinate) + field(name + "-y", label + " Y", markCoordinate);
  }

  $("#point-fields").innerHTML = [["reference", "标准件"], ["current", "当前件"]].map(([name, title]) =>
    `<fieldset class="review-fields"><legend>${title} A/B (mm)</legend><div class="review-point-row">
      ${pointFields(name + "-a", "A", true)}${pointFields(name + "-b", "B", true)}</div></fieldset>`
  ).join("");
  $("#vm-fields").innerHTML = axes.map(([name, label]) => field("vm-" + name, label)).join("");
  $("#grasp-fields").innerHTML = pointFields("g0", "G₀ (mm)");

  function number(value) {
    if (!Number.isFinite(value)) return "—";
    const magnitude = Math.abs(value);
    return magnitude >= 1e8 || (magnitude > 0 && magnitude < 1e-6)
      ? value.toExponential(3)
      : formatter.format(value === 0 ? 0 : value);
  }

  function pair(point) {
    return point && Number.isFinite(point.x) && Number.isFinite(point.y)
      ? `(${number(point.x)}, ${number(point.y)})` : "—";
  }

  function read(name) {
    const value = form.elements.namedItem(name).valueAsNumber;
    return Number.isFinite(value) ? value : null;
  }

  function readPoint(name) {
    const x = read(name + "-x");
    const y = read(name + "-y");
    return x === null || y === null ? null : { x, y };
  }

  function writePoint(name, point) {
    form.elements.namedItem(name + "-x").value = point.x;
    form.elements.namedItem(name + "-y").value = point.y;
  }

  function tableRows(rows) {
    return rows.map(([label, ...values]) =>
      `<tr><th scope="row">${label}</th>${values.map(value => `<td>${value}</td>`).join("")}</tr>`
    ).join("");
  }

  function updateGrasp() {
    const g0 = readPoint("g0");
    const angle = Number(slider.value);
    $("#preview-angle-value").textContent = number(angle) + "°";
    const baseline = record?.reference;
    const current = record?.current;
    const g = baseline && g0 ? movePoint(g0, baseline, current) : null;
    const preview = g ? movePoint(g0, baseline, current, angle) : null;
    $("#grasp-mid").textContent = pair(current?.midpoint);
    $("#grasp-target").textContent = pair(g);
    $("#grasp-preview").textContent = pair(preview);
    const layers = [];
    if (baseline) {
      const actualDisplay = angle ? {
        ...current,
        a: movePoint(current.a, current, current, angle),
        b: movePoint(current.b, current, current, angle),
      } : current;
      layers.push(
        chart.baseline(baseline, "#b4ccff", ["A₀", "B₀", "M₀"], -11),
        chart.baseline(actualDisplay, "#79e8cb", ["A", "B", "M"], 17)
      );
      for (const layer of layers) {
        layer.marks[0].labelX = -20;
        layer.marks[1].labelX = 6;
        layer.marks[2].offset = -layer.marks[0].offset;
      }
      if (pair(preview) !== "—") {
        layers.push({ color: "#ffbc80", marks: [
          { point: g0, label: "G₀", offset: -24, radius: 6 },
          { point: preview, label: "G", offset: 25, radius: 4 },
        ] });
      }
    }
    geometry = chart.draw(canvas, layers, `标准抓取点 ${pair(g0)}，预览抓取点 ${pair(preview)} 毫米。`, dragFrame);
  }

  function update() {
    const reference = measure(readPoint("reference-a"), readPoint("reference-b"));
    const current = measure(readPoint("current-a"), readPoint("current-b"));
    const calc = reference && current ? offset(current, reference) : null;
    const vm = Object.fromEntries(axes.map(([name]) => [name, read("vm-" + name)]));
    const diff = Object.fromEntries(axes.map(([name]) => {
      if (!calc || vm[name] === null) return [name, null];
      return [name, name === "dr" ? wrapDegrees(wrapDegrees(vm.dr) - calc.dr) : vm[name] - calc[name]];
    }));
    const valid = Boolean(calc && Object.values(calc).every(Number.isFinite) &&
      Object.values(diff).every(value => value === null || Number.isFinite(value)));
    const invalidField = [...form.querySelectorAll("input[type=number]")].some(input => input.validity.badInput);
    record = valid && !invalidField ? { reference, current, calc, vm, diff } : null;
    $("#review-source").textContent = source === "example" ? "合成样例坐标" : "手动填写";
    $("#review-status").textContent = record ? "两组坐标均可测量。可核对距离、方向和偏移。"
      : invalidField ? "请检查数字格式。"
      : !reference || !current ? "请补齐两组坐标，并让每组 A、B 位于不同位置。"
      : "数值超出可计算范围，请检查输入。";
    $("#pose-values").innerHTML = tableRows([
      ["中点 (mm)", pair(reference?.midpoint), pair(current?.midpoint)],
      ["距离 (mm)", number(reference?.length), number(current?.length)],
      ["方向角 (°)", number(reference?.angle), number(current?.angle)],
    ]);
    $("#compare-values").innerHTML = tableRows(axes.map(([name, label]) =>
      [label, number(record?.calc[name]), number(vm[name]), number(record?.diff[name])]
    ));
    const pointOrder = $("#review-point-order");
    const nearHalfTurn = record && Math.abs(calc.dr) >= 178 &&
      Math.abs(current.length - reference.length) <= reference.length * 0.01;
    pointOrder.hidden = !nearHalfTurn;
    pointOrder.textContent = nearHalfTurn ? "基线长度接近，角差接近 180°。如果工件没有掉头，先核对示教与当前的 A/B 点序。" : "";
    exportButton.disabled = !record;
    $("#review-transfer-status").textContent = "";
    updateGrasp();
  }

  function loadExample() {
    form.reset();
    for (const [name, sourcePoints] of [["reference", model.presets.standard], ["current", model.presets.shifted]]) {
      writePoint(name + "-a", model.convert(sourcePoints.a).point);
      writePoint(name + "-b", model.convert(sourcePoints.b).point);
    }
    [4, -3, 4.94].forEach((value, index) => { form.elements.namedItem("vm-" + axes[index][0]).value = value; });
    writePoint("g0", { x: 45, y: 26 });
    source = "example";
    update();
  }

  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("input", event => {
    if (event.target === slider) {
      updateGrasp();
      return;
    }
    if (event.target.hasAttribute("data-mark-coordinate")) source = "manual";
    update();
  });
  $("#review-example").addEventListener("click", loadExample);
  $("#review-clear").addEventListener("click", () => {
    form.reset();
    source = "manual";
    update();
  });
  exportButton.addEventListener("click", () => {
    if (!record) return;
    const { reference, current, calc, vm, diff } = record;
    const points = ({ a, b }) => ({ a, b });
    const data = { source, batch: form.elements.namedItem("batch").value.trim(),
      reference: points(reference), current: points(current), calc, vm, diff };
    try {
      sessionStorage.setItem("vm-guide-review-v1", JSON.stringify(data));
      location.assign("checklist.html?review=1");
    } catch {
      $("#review-transfer-status").textContent = "当前浏览器无法在此标签页传递记录。";
    }
  });

  const canvasPosition = event => {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  canvas.addEventListener("pointerdown", event => {
    const g0 = readPoint("g0");
    if (!geometry || !g0 || !event.isPrimary || event.button !== 0) return;
    const position = canvasPosition(event);
    if (Math.hypot(position.x - geometry.x(g0.x), position.y - geometry.y(g0.y)) > 19) return;
    dragFrame = geometry;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (!dragFrame || !canvas.hasPointerCapture(event.pointerId)) return;
    const position = canvasPosition(event);
    const point = dragFrame.point(position.x, position.y);
    writePoint("g0", { x: Number(point.x.toFixed(4)), y: Number(point.y.toFixed(4)) });
    updateGrasp();
  });
  canvas.addEventListener("lostpointercapture", () => {
    dragFrame = null;
    updateGrasp();
  });
  new ResizeObserver(updateGrasp).observe(canvas);
  loadExample();
})();
