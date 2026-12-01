(() => {
  "use strict";

  const blobSamples = [
    { file: "01_OK_3", count: 3 },
    { file: "02_NG_2", count: 2 },
    { file: "03_NG_4", count: 4 },
    { file: "04_NG_0", count: 0 },
  ];
  const { presets: markPresets, baseline, convert, measure, offset, signed } = window.VM_MARK;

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

  function drawMarkChart(canvas, current) {
    const chart = window.VM_MARK_CHART;
    const layers = [chart.baseline(baseline, "#b4ccff", ["A₀", "B₀", "M₀"], -11)];
    if (current) layers.push(chart.baseline(current, "#79e8cb", ["A", "B", "M"], 17));
    const label = current
      ? "双 Mark 基线示意图。当前中点 " + current.midpoint.x.toFixed(2) + "，" + current.midpoint.y.toFixed(2) + " 毫米。"
      : "双 Mark 基线示意图。当前数据无效，只显示标准基线。";
    chart.draw(canvas, layers, label);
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
        const a = convert(values.slice(0, 4)).point;
        const b = convert(values.slice(4)).point;
        result = measure(a, b);
        message = result
          ? "当前中点 (" + result.midpoint.x.toFixed(2) + ", " + result.midpoint.y.toFixed(2) + ") mm，A→B 方向角 " + result.angle.toFixed(2) + "°。"
          : "两点重合或坐标超出可计算范围，请检查输入。";
      }
      status.classList.toggle("is-error", !result);
      status.textContent = message;
      const delta = result ? offset(result) : null;
      const display = delta ? [signed(delta.dx), signed(delta.dy), signed(delta.dr)] : ["—", "—", "—"];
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
