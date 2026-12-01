(() => {
  "use strict";

  const blobSamples = [
    { file: "01_OK_3", count: 3 },
    { file: "02_NG_2", count: 2 },
    { file: "03_NG_4", count: 4 },
    { file: "04_NG_0", count: 0 },
  ];
  const start = { x: 0, y: 0 };
  const end = { x: 180, y: 0 };
  const standardMidpoint = { x: 90, y: 0 };
  const markPresets = {
    standard: { label: "标准托盘", a: [100, 100, 320, 210], b: [300, 100, 240, 210], bImage: "standard-b", aImage: "standard-a" },
    shifted: { label: "偏移托盘", a: [100, 100, 337, 253], b: [300, 100, 255, 191], bImage: "shifted-b", aImage: "shifted-a" },
    missing: { label: "缺失 B 点", a: [100, 100, 337, 253], b: [300, 100, "", ""], bImage: "missing-b", aImage: "shifted-a" },
  };

  function blob(host) {
    host.innerHTML = `
      <div class="exercise-buttons" role="group" aria-label="Blob 样图">
        ${blobSamples.map(({ count }) => `<button type="button" class="button" data-count="${count}" aria-pressed="false">${count} 点</button>`).join("")}
      </div>
      <div class="sample-layout">
        <img width="640" height="480" alt="" decoding="async">
        <div class="sample-readout">
          <span class="source-note">SDK 实测结果</span>
          <output></output>
          <span data-result></span>
          <a class="button" download>下载当前 BMP</a>
        </div>
      </div>`;
    const buttons = [...host.querySelectorAll("button")];
    const image = host.querySelector("img");
    const count = host.querySelector("output");
    const result = host.querySelector("[data-result]");
    const download = host.querySelector("a");

    function useSample(sample) {
      const source = "samples/blob/" + sample.file;
      image.src = source + ".png";
      image.alt = sample.count ? "灰度样图，" + sample.count + " 个黑色圆点" : "无圆点的空白灰度样图";
      count.value = "BlobNum = " + sample.count;
      result.textContent = sample.count === 3 ? "OK" : "NG";
      result.className = sample.count === 3 ? "result-ok" : "result-ng";
      download.href = source + ".bmp";
      buttons.forEach(button => button.setAttribute("aria-pressed", Number(button.dataset.count) === sample.count));
    }

    buttons.forEach((button, index) => button.addEventListener("click", () => useSample(blobSamples[index])));
    useSample(blobSamples[0]);
  }

  function markPoint([tcpX, tcpY, u, v]) {
    return { x: tcpX - (180 - 0.25 * u), y: tcpY - (47.5 + 0.25 * v) };
  }

  function wrapDegrees(angle) {
    return angle - 360 * Math.floor((angle + 180) / 360);
  }

  function signed(value) {
    if (Math.abs(value) < 0.005) return "0.00";
    return (value < 0 ? "−" : "+") + Math.abs(value).toFixed(2);
  }

  function gridStep(span, targetLines) {
    const raw = span / targetLines;
    const power = 10 ** Math.floor(Math.log10(raw));
    if (raw <= 2 * power) return 2 * power;
    if (raw <= 5 * power) return 5 * power;
    return 10 * power;
  }

  function drawMarkChart(canvas, current) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 80 || height < 80) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    const context = canvas.getContext("2d");
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    const points = current ? [start, end, current.a, current.b] : [start, end];
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const bottom = Math.min(...ys);
    const top = Math.max(...ys);
    const margin = 35;
    const scale = Math.min((width - 2 * margin) / (right - left), (height - 2 * margin) / Math.max(50, top - bottom));
    const center = { x: (left + right) / 2, y: (bottom + top) / 2 };
    const x = value => width / 2 + (value - center.x) * scale;
    const y = value => height / 2 - (value - center.y) * scale;
    const text = (label, px, py, color) => {
      context.fillStyle = color;
      context.font = "13px system-ui, sans-serif";
      context.fillText(label, px, py);
    };

    function line(x1, y1, x2, y2, color, thickness) {
      context.beginPath();
      context.strokeStyle = color;
      context.lineWidth = thickness;
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }

    const step = gridStep(width / scale, 8);
    for (let gx = Math.ceil((center.x - width / 2 / scale) / step) * step; x(gx) <= width; gx += step) {
      line(x(gx), 0, x(gx), height, gx === 0 ? "#426381" : "#253e57", 1);
    }
    for (let gy = Math.floor((center.y + height / 2 / scale) / step) * step; y(gy) <= height; gy -= step) {
      line(0, y(gy), width, y(gy), gy === 0 ? "#426381" : "#253e57", 1);
    }
    text("Y ↑", 12, 18, "#c0d5e6");
    text("X →", width - 39, height - 10, "#c0d5e6");

    function baseline(a, b, midpoint, color, suffix, offset) {
      const ax = x(a.x), ay = y(a.y), bx = x(b.x), by = y(b.y);
      line(ax, ay, bx, by, color, 2);
      const tip = Math.atan2(by - ay, bx - ax);
      line(bx, by, bx - 9 * Math.cos(tip - 0.5), by - 9 * Math.sin(tip - 0.5), color, 2);
      line(bx, by, bx - 9 * Math.cos(tip + 0.5), by - 9 * Math.sin(tip + 0.5), color, 2);
      [[a, "A"], [b, "B"], [midpoint, "M"]].forEach(([point, label]) => {
        context.beginPath();
        context.arc(x(point.x), y(point.y), 3.2, 0, 2 * Math.PI);
        context.fillStyle = color;
        context.fill();
        text(label + suffix, x(point.x) - 6, y(point.y) + offset, color);
      });
    }
    baseline(start, end, standardMidpoint, "#b4ccff", "₀", -11);
    if (current) baseline(current.a, current.b, current.midpoint, "#79e8cb", "", 17);
    canvas.setAttribute("aria-label", current
      ? "双 Mark 基线示意图。当前中点 " + current.midpoint.x.toFixed(2) + "，" + current.midpoint.y.toFixed(2) + " 毫米。"
      : "双 Mark 基线示意图。当前数据无效，只显示标准基线。");
  }

  function marks(host) {
    const fields = ["TCP X (mm)", "TCP Y (mm)", "圆心 u (px)", "圆心 v (px)"];
    host.innerHTML = `
      <div class="exercise-buttons" role="group" aria-label="双 Mark 练习预设">
        ${Object.entries(markPresets).map(([id, { label }]) =>
          `<button type="button" class="button" data-preset="${id}" aria-pressed="false">${label}</button>`
        ).join("")}
      </div>
      <div class="mark-inputs">
        ${["A", "B"].map((label, row) => `<fieldset><legend>第 ${row + 1} 拍 · Mark ${label}</legend>
          ${fields.map((name, index) => `<label>${name}<input type="number" step="any"${index === 2 ? ' min="0" max="639"' : index === 3 ? ' min="0" max="419"' : ""} required></label>`).join("")}
        </fieldset>`).join("")}
      </div>
      <canvas class="exercise-chart" role="img" aria-label="双 Mark 基线示意图"></canvas>
      <div class="chart-legend"><span>标准 A₀→B₀</span><span>当前 A→B</span></div>
      <div class="measure-output">
        ${[["ΔX", "mm"], ["ΔY", "mm"], ["ΔR", "°"]].map(([label, unit]) =>
          `<div><span>${label} (${unit})</span><output aria-label="${label}">—</output></div>`
        ).join("")}
      </div>
      <p class="measurement-status" role="status"></p>
      <div class="pair-previews">
        <figure><img width="640" height="420" alt="预设第一拍 A 的样图"><figcaption>所选预设的第一拍</figcaption></figure>
        <figure><img width="640" height="420" alt="预设第二拍 B 的样图"><figcaption>所选预设的第二拍</figcaption></figure>
      </div>`;
    const inputs = [...host.querySelectorAll("input")];
    const outputs = [...host.querySelectorAll("output")];
    const buttons = [...host.querySelectorAll("button")];
    const photos = [...host.querySelectorAll("img")];
    const chart = host.querySelector("canvas");
    const status = host.querySelector(".measurement-status");
    let result = null;

    function update() {
      const values = inputs.map(input => input.valueAsNumber);
      const invalidInput = inputs.map(input => !input.checkValidity() || !Number.isFinite(input.valueAsNumber));
      inputs.forEach((input, index) => input.setAttribute("aria-invalid", invalidInput[index]));
      result = null;
      let message;
      if (invalidInput.some(Boolean)) {
        message = "请补齐两拍数据。u、v 应落在 640 × 420 样图范围内。";
      } else {
        const a = markPoint(values.slice(0, 4));
        const b = markPoint(values.slice(4));
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (length <= 1e-9 || ![length, midpoint.x, midpoint.y].every(Number.isFinite)) {
          message = "两点重合或坐标超出可计算范围，请检查输入。";
        } else {
          const angle = Math.atan2(dy, dx) * 180 / Math.PI;
          result = { a, b, midpoint, angle };
          message = `当前中点 (${midpoint.x.toFixed(2)}, ${midpoint.y.toFixed(2)}) mm，A→B 方向角 ${angle.toFixed(2)}°。`;
        }
      }
      status.classList.toggle("is-error", !result);
      status.textContent = message;
      const display = result ? [
        signed(result.midpoint.x - standardMidpoint.x),
        signed(result.midpoint.y - standardMidpoint.y),
        signed(wrapDegrees(result.angle)),
      ] : ["—", "—", "—"];
      outputs.forEach((output, index) => { output.value = display[index]; });
      drawMarkChart(chart, result);
    }

    function usePreset(id) {
      const { a, b, aImage, bImage } = markPresets[id];
      [...a, ...b].forEach((value, index) => { inputs[index].value = value; });
      photos[0].src = "samples/dual-mark/" + aImage + ".png";
      photos[1].src = "samples/dual-mark/" + bImage + ".png";
      photos[1].alt = id === "missing" ? "预设第二拍样图，B 点缺失" : "预设第二拍 B 的样图";
      buttons.forEach(button => button.setAttribute("aria-pressed", button.dataset.preset === id));
      update();
      if (id === "missing") status.textContent = "第二拍找不到 B 点，本轮无有效偏移。";
    }

    buttons.forEach(button => button.addEventListener("click", () => usePreset(button.dataset.preset)));
    inputs.forEach(input => input.addEventListener("input", () => {
      buttons.forEach(button => button.setAttribute("aria-pressed", "false"));
      update();
    }));
    new ResizeObserver(() => drawMarkChart(chart, result)).observe(chart);
    usePreset("shifted");
  }

  window.VM_EXERCISES = { blob, marks };
})();
