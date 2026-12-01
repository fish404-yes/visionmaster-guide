(() => {
  "use strict";

  const form = document.querySelector("#plan-options");
  const moduleLinks = {
    circle: "圆查找",
    "calib-transform": "标定转换",
    "point-to-point": "点点测量",
    script: "脚本",
  };
  const routes = {
    fixedOne: {
      label: "单图双 Mark",
      camera: "一张图定位两个点，统一换算到工位坐标。",
      prepare: "固定相机对应的平面标定和工位坐标定义。",
      steps: ["一张图找出 A、B，给两点设稳定的识别顺序。", "把两个像素点一起换算到工位坐标。"],
      check: "先在同一平面让托盘做一次已知位移，再核对输出的毫米值和方向。",
    },
    wristOne: {
      label: "腕上相机单图双 Mark",
      camera: "一次曝光就看到两个点。拍照时的机械手位姿用于公共坐标换算。",
      prepare: "相机与工装的标定关系、曝光时 TCP 位姿。",
      steps: ["在稳定拍照高度下一次取出 A、B。", "两点按同一次曝光的位姿统一换到工位坐标。"],
      check: "保持工件不动，换一个合法拍照位重测。两个点的基座结果都应接近原值。",
    },
    fixedTwo: {
      label: "固定视野两图双 Mark",
      camera: "先把两个视野的点换到同一个工位坐标，再连成基线。",
      prepare: "每个固定视野的标定关系、共同工位坐标和同一轮图像配对标记。",
      steps: ["两个固定视野各找一个指定 Mark，绑定同轮图像。", "两个点分别按各自的标定关系换算到共同坐标。若靠移动工件补拍，先按已知工件运动统一基准。"],
      check: "用跨视野的已知基准距离检查两路坐标拼接，再用已知方向转动一次。",
    },
    wristTwo: {
      label: "腕上相机两拍双 Mark",
      camera: "每拍保留当次机械手位置，两拍合到同一个物理坐标再测量。",
      prepare: "两拍曝光时的 TCP 与图像配对、本工位的标定关系。",
      steps: ["依次拍 A、B，同一轮的照片和各自拍照位成对保存。", "按已确认的标定定义分别换算两个点。纯 XY 平移且 F 为等效 TCP 时，可以沿用案例的 P − F。"],
      check: "先从两个拍照位重复观察同一个固定 Mark，确认换算到共同坐标后接近重合。",
    },
  };

  function update() {
    const options = new FormData(form);
    const place = options.get("task") === "place";
    const two = options.get("views") === "two";
    const wrist = options.get("mount") === "wrist";
    const key = (wrist ? "wrist" : "fixed") + (two ? "Two" : "One");
    const route = routes[key];
    document.querySelector("#recommendation-title").textContent = place ? "上下相机对位贴合" : route.label + "抓取";
    document.querySelector("#plan-summary").textContent = place ? "托盘用" + route.label + "。下相机另测抓取后的产品位姿。" : route.camera;

    const reference = place ? "下相机标定、产品抓取基准、标准托盘的 A/B 及放料示教位。"
      : "标准件的 A/B 和示教抓取位。";
    const prepare = [route.prepare, reference];
    const position = "以 A 为点 1、B 为点 2。根据中点和方向角算平面位姿变化。";
    const steps = place
      ? ["先用下相机量出已抓产品相对标准抓取的位姿变化。", ...route.steps, position,
        "把抓取偏差和托盘目标放进同一个坐标定义，合成最终放料位。"]
      : [...route.steps, position, "将标准抓取点随工件位姿一起变换，检查偏心抓取点。"];
    const check = place ? route.check + " 然后用一件标准样品分别验证抓偏和托盘移动。" : route.check;
    document.querySelector("#plan-content").innerHTML = `
      <h3>先准备这些数据</h3>
      <ul>${prepare.map(item => `<li>${item}</li>`).join("")}</ul>
      <h3>VM 流程顺序</h3>
      <ol id="plan-flow">${steps.map(item => `<li>${item}</li>`).join("")}</ol>
      <h3>用得上的算子</h3>
      <div class="related-links">${Object.entries(moduleLinks).map(([id, name]) =>
        `<a class="button" href="operator.html?id=${id}">${name}</a>`
      ).join("")}</div>
      <p class="callout">${check}</p>
      <div class="related-links">
        <a class="button button-primary" href="${two && wrist ? "case.html?id=dual-mark" : "debug.html?step=3"}">${two && wrist ? "看两拍案例" : "演练两点测量"}</a>
        <a class="button" href="checklist.html">打开工位验收表</a>
      </div>`;
  }

  form.addEventListener("change", update);
  update();
})();
