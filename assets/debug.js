(() => {
  "use strict";

  const { presets, baseline, convert, measure, offset, signed } = window.VM_MARK;
  const plot = window.VM_MARK_CHART;
  const angleLimit = 8;
  const repeatLimit = 0.5;
  const fixed = { a: presets.standard.a, b: [120, 105, 240, 230], aImage: "standard-a", bImage: "fixed-repeat-b" };
  const scenarios = {
    normal: { title: "正常对照", note: "两点齐全，算出偏移" },
    order: { title: "点序接反", note: "中点相同，箭头掉头", repair: ["点 1 改接 A", "重新接反点序"] },
    calibration: { title: "标定换算异常", note: "同一固定点复拍不重合", repair: ["换回 P − F", "改用 P + F"] },
    missing: { title: "缺 B 点", note: "验证本轮结果能否清空", repair: ["换回有 B 点的图", "再切到缺 B 点图"] },
  };
  const steps = ["拍照取点", "坐标换算", "测量检查", "结果放行"];
  const lastStep = steps.length - 1;
  const previousValid = offset(measure(convert(presets.shifted.a).point, convert(presets.shifted.b).point));
  const $ = selector => document.querySelector(selector);
  const scenarioBar = $("#scenario-buttons");
  const stepBar = $("#sim-steps");
  const workspace = $("#sim-workspace");
  const previousButton = $("#previous-step");
  const nextButton = $("#next-step");
  const params = new URLSearchParams(location.search);
  const requestedScene = params.get("scene");
  const requestedStep = Number(params.get("step"));
  let scene = Object.hasOwn(scenarios, requestedScene) ? requestedScene : "normal";
  let step = Number.isInteger(requestedStep) && requestedStep >= 1 && requestedStep <= steps.length
    ? requestedStep - 1 : 0;
  let repaired = false;
  let resizeChart;

  function simulate() {
    const repeat = scene === "calibration";
    const reversed = scene === "order" && !repaired;
    const wrongSign = repeat && !repaired;
    const source = repeat ? fixed : scene === "missing" && !repaired ? presets.missing : presets.shifted;
    const operation = wrongSign ? "add" : "subtract";
    const a = convert(source.a, operation);
    const b = convert(source.b, operation);
    if (repeat) {
      const dx = b.point.x - a.point.x;
      const dy = b.point.y - a.point.y;
      const distance = Math.hypot(dx, dy);
      return { source, a, b, repeat, wrongSign, residual: { dx, dy, distance }, valid: distance <= repeatLimit };
    }
    const aToB = measure(a?.point, b?.point);
    const pose = reversed ? measure(b?.point, a?.point) : aToB;
    const delta = pose ? offset(pose) : null;
    return {
      source, a, b, repeat, reversed, pose, delta, aToB,
      valid: Boolean(delta && Math.abs(delta.dr) <= angleLimit),
    };
  }

  function pair(point) {
    return point ? `(${point.x.toFixed(2)}, ${point.y.toFixed(2)})` : "—";
  }

  function pixels(values) {
    return Number.isFinite(values[2]) ? `(${values[2]}, ${values[3]})` : "—";
  }

  function cameraPosition(values) {
    return pair({ x: values[0], y: values[1] });
  }

  function readings(rows) {
    return `<dl>${rows.map(([name, value]) => `<div><dt>${name}</dt><dd class="sim-reading">${value}</dd></div>`).join("")}</dl>`;
  }

  function historyReading(delta) {
    return `${signed(delta.dx)} mm / ${signed(delta.dy)} mm / ${signed(delta.dr)}°`;
  }

  function frame(image, label, values) {
    const present = Number.isFinite(values[2]);
    return `<figure><img src="samples/dual-mark/${image}.png" width="640" height="420"
      alt="${label}合成图，${present ? "亮点圆心 " + pixels(values) + " 像素" : "缺少圆点"}">
      <figcaption><strong>${label}</strong><span>${present ? "候选 1" : "候选 0"}</span></figcaption></figure>`;
  }

  function capture(result) {
    const { source, repeat } = result;
    return {
      title: repeat ? "同一个固定 Mark 拍两次" : "看两张图有没有找到点",
      note: "P 是曝光时的机械手 TCP 坐标，u、v 是圆心像素。",
      visual: `<div class="sim-images">${frame(source.aImage, repeat ? "第一次" : "第一拍 · A", source.a)}
        ${frame(source.bImage, repeat ? "第二次" : "第二拍 · B", source.b)}</div>`,
      dataTitle: "图像输入和拍照位",
      rows: [
        ["第一拍 P (mm)", cameraPosition(source.a)], ["第一拍 u、v (px)", pixels(source.a)],
        ["第二拍 P (mm)", cameraPosition(source.b)], ["第二拍 u、v (px)", pixels(source.b)],
      ],
      explanation: result.b
        ? "每个圆心和它当次曝光的拍照位成对进入换算。"
        : "第二拍只有拍照位。圆心缺失，本轮后续测量将跳过。",
    };
  }

  function chartPanel(legends) {
    return `<canvas class="sim-chart" role="img" aria-label="平面坐标示意图"></canvas>
      <div class="sim-legend">${legends.map(label => `<span>${label}</span>`).join("")}</div>`;
  }

  function pointLayers(a, b, repeat) {
    const marks = [
      { point: a?.point, label: repeat ? "第 1 拍" : "A", offset: -11 },
      { point: b?.point, label: repeat ? "第 2 拍" : "B", offset: 17 },
    ];
    return marks.flatMap((marker, index) => marker.point
      ? [{ color: index === 0 ? "#b4ccff" : "#79e8cb", marks: [marker] }]
      : []);
  }

  function calibration(result) {
    const { a, b, repeat, wrongSign } = result;
    const labels = [repeat ? "第一次位置" : "Mark A", repeat ? "第二次位置" : b ? "Mark B" : "Mark B 缺失"];
    return {
      title: "把两次读数放到同一坐标系",
      note: "这里的 F 是固定 Mark 标定得到的等效拍照位。",
      visual: chartPanel(labels),
      layers: pointLayers(a, b, repeat),
      chartLabel: `公共平面坐标示意，第一拍 ${pair(a?.point)}，第二拍 ${pair(b?.point)} 毫米。`,
      dataTitle: "标定和公共坐标",
      rows: [
        ["第一拍 F (mm)", pair(a?.f)], [repeat ? "位置 1 (mm)" : "A (mm)", pair(a?.point)],
        ["第二拍 F (mm)", pair(b?.f)], [repeat ? "位置 2 (mm)" : "B (mm)", pair(b?.point)],
      ],
      formula: "公共坐标 = " + (wrongSign ? "P + F（故障）" : "P − F"),
      explanation: repeat
        ? "相机只平移，腕角和拍照高度固定。同一个物理点换算后应靠在一起。"
        : "把每次的 P 和 F 配对。缺少圆心的一路无法求出 F。",
    };
  }

  function repeatMeasurement(result) {
    const { a, b, residual } = result;
    return {
      title: "比较固定点两次的位置",
      note: "本轮用两次换算后的坐标检查标定。",
      visual: chartPanel(["第一次位置", "第二次位置"]),
      layers: pointLayers(a, b, true),
      chartLabel: `复拍偏差 ${residual.distance.toFixed(2)} 毫米。`,
      dataTitle: "复拍残差",
      rows: [
        ["第二拍 − 第一拍 X", signed(residual.dx) + " mm"],
        ["第二拍 − 第一拍 Y", signed(residual.dy) + " mm"],
        ["两次位置间距", residual.distance.toFixed(2) + " mm"],
        ["练习容差", repeatLimit.toFixed(2) + " mm"],
      ],
      explanation: result.valid
        ? "换算正确时，两次观察仍落在同一个物理位置。"
        : "两个位置被拉开了。回到换算一步检查 F 的定义和运算符号。",
    };
  }

  function measurement(result) {
    if (result.repeat) return repeatMeasurement(result);
    const { pose, reversed, aToB } = result;
    const layers = [plot.baseline(baseline, "#b4ccff", ["A₀", "B₀", "M₀"], -11)];
    if (pose) layers.push(plot.baseline(pose, "#79e8cb", reversed ? ["B", "A", "M"] : ["A", "B", "M"], 17));
    return {
      title: pose ? "看点点测量的中点和方向" : "缺 B 点，跳过点点测量",
      note: "照片还在各自分支。点 1 和点 2 在这里组成测量箭头。",
      visual: chartPanel(["示教 A₀ → B₀", pose ? "当前 " + (reversed ? "B → A" : "A → B") : "当前测量无结果"]),
      layers,
      chartLabel: pose
        ? `基准和当前测量箭头。当前从${reversed ? " B 指向 A" : " A 指向 B"}。`
        : "只有示教基线，当前缺少点 B。",
      dataTitle: "点点测量端口",
      rows: [
        ["点 1 订阅", reversed ? "Mark B" : "Mark A"], ["点 2 订阅", reversed ? "Mark A" : result.b ? "Mark B" : "缺 B 点"],
        ["基准中点 (mm)", pair(baseline.midpoint)], ["本轮中点 (mm)", pair(pose?.midpoint)],
        ["基准方向角", baseline.angle.toFixed(2) + "°"], ["本轮方向角", pose ? signed(pose.angle) + "°" : "—"],
        ...(reversed ? [["同轮按 A → B 测量", signed(aToB.angle) + "°"]] : []),
      ],
      explanation: reversed
        ? "点点测量端口对调后，中点不动，箭头转了 180°。示教点序仍是 A → B。"
        : pose ? "基准与当前都按 A → B 取方向。中点负责位置，方向角负责旋转。"
        : "本轮只有一路结果。即使模块窗口还显示上一轮数值，也只能使用本轮有效位。",
    };
  }

  function summaryBox(valid, title, copy) {
    return `<div class="sim-summary" data-valid="${valid}"><h3>${title}</h3><p>${copy}</p></div>`;
  }

  function output(result) {
    const { delta, valid, repeat, residual } = result;
    if (repeat) {
      return {
        title: "检查复拍能否通过",
        note: "这个场景只检查同一固定点的位置残差。",
        visual: summaryBox(valid, valid ? "复拍一致" : "换算异常",
          valid ? "这组样例的两次位置落在练习容差内。" : "同一固定点出现两套坐标，先检查标定换算。"),
        dataTitle: "本轮复拍校验",
        rows: [
          ["位置间距", residual.distance.toFixed(2) + " mm"],
          ["练习容差", repeatLimit.toFixed(2) + " mm"],
          ["本轮结果", valid ? "通过" : "待检查"],
        ],
      };
    }
    const out = valid ? delta : null;
    const reason = !delta ? "第二拍 B 点缺失。已清空本轮偏移。"
      : !valid ? "本轮测得的角差为 " + signed(delta.dr) + "°，超过练习的 ±" + angleLimit + "°。"
      : "两点有效，角差在本练习的 ±" + angleLimit + "° 内。";
    return {
      title: "确认本轮偏移可用",
      note: "只有 OffsetValid 为 1，才使用这轮三个偏移量。",
      visual: summaryBox(valid, valid ? "本轮可用" : "本轮已拦截", reason),
      dataTitle: "本轮输出",
      rows: [
        ["OffsetValid", valid ? "1" : "0"],
        ["ΔX", out ? signed(out.dx) + " mm" : "—"],
        ["ΔY", out ? signed(out.dy) + " mm" : "—"],
        ["ΔR", out ? signed(out.dr) + "°" : "—"],
      ],
      history: scene === "missing" ? "上一轮有效偏移（历史） " + historyReading(previousValid) : "",
    };
  }

  const renderStep = [capture, calibration, measurement, output];

  function render() {
    if (resizeChart) resizeChart.disconnect();
    for (const button of scenarioBar.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", button.dataset.scene === scene);
    }
    for (const button of stepBar.querySelectorAll("button")) {
      if (Number(button.dataset.step) === step) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
    const view = renderStep[step](simulate());
    const action = scenarios[scene].repair;
    workspace.innerHTML = `
      <div class="sim-visual">
        <div class="sim-visual-heading"><div><h2>${view.title}</h2><p>${view.note}</p></div>
          ${action ? `<button class="button sim-repair" id="sim-repair" type="button">${action[Number(repaired)]}</button>` : ""}
        </div>
        ${view.visual}
      </div>
      <div class="sim-data" id="sim-readback">
        <h3>${view.dataTitle}</h3>
        ${readings(view.rows)}
        ${view.formula ? `<p class="sim-formula">${view.formula}</p>` : ""}
        ${view.explanation ? `<p class="sim-explanation">${view.explanation}</p>` : ""}
        ${view.history ? `<p class="sim-history">${view.history}</p>` : ""}
      </div>`;
    const canvas = workspace.querySelector("canvas");
    if (canvas) {
      const draw = () => plot.draw(canvas, view.layers, view.chartLabel);
      resizeChart = new ResizeObserver(draw);
      resizeChart.observe(canvas);
      draw();
    }
    $("#sim-repair")?.addEventListener("click", () => {
      repaired = !repaired;
      render();
      $("#sim-repair").focus();
    });
    previousButton.disabled = step === 0;
    nextButton.textContent = step === lastStep ? "回到第一步" : "下一步";
    $("#step-status").textContent = scenarios[scene].title + " · 第 " + (step + 1) + " 步，共 " + steps.length + " 步";
  }

  scenarioBar.innerHTML = Object.entries(scenarios).map(([id, item]) =>
    `<button class="scenario-button" type="button" data-scene="${id}" aria-pressed="false"><strong>${item.title}</strong><span>${item.note}</span></button>`
  ).join("");
  stepBar.innerHTML = steps.map((name, index) =>
    `<button type="button" class="sim-step" data-step="${index}"><span aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>${name}</button>`
  ).join("");
  scenarioBar.addEventListener("click", event => {
    const clicked = event.target.closest("[data-scene]");
    if (!clicked) return;
    scene = clicked.dataset.scene;
    step = 0;
    repaired = false;
    render();
  });
  stepBar.addEventListener("click", event => {
    const clicked = event.target.closest("[data-step]");
    if (!clicked) return;
    step = Number(clicked.dataset.step);
    render();
  });
  previousButton.addEventListener("click", () => {
    step = Math.max(0, step - 1);
    render();
  });
  nextButton.addEventListener("click", () => {
    step = step === lastStep ? 0 : step + 1;
    render();
  });
  render();
})();
