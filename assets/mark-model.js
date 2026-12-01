(() => {
  "use strict";

  const presets = {
    standard: { label: "标准托盘", a: [100, 100, 320, 210], b: [300, 100, 240, 210], aImage: "standard-a", bImage: "standard-b" },
    shifted: { label: "偏移托盘", a: [100, 100, 337, 253], b: [300, 100, 255, 191], aImage: "shifted-a", bImage: "shifted-b" },
    missing: { label: "缺失 B 点", a: [100, 100, 337, 253], b: [300, 100, "", ""], aImage: "shifted-a", bImage: "missing-b" },
  };

  function convert([tcpX, tcpY, u, v], operation = "subtract") {
    if (![tcpX, tcpY, u, v].every(Number.isFinite)) return null;
    const p = { x: tcpX, y: tcpY };
    // The fitted values are equivalent TCP coordinates for one fixed calibration Mark.
    const f = { x: 180 - 0.25 * u, y: 47.5 + 0.25 * v };
    const sign = operation === "add" ? 1 : -1;
    return { p, f, point: { x: p.x + sign * f.x, y: p.y + sign * f.y } };
  }

  function measure(a, b) {
    if (!a || !b) return null;
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const length = Math.hypot(vx, vy);
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (length <= 1e-9 || ![length, midpoint.x, midpoint.y].every(Number.isFinite)) return null;
    return { a, b, midpoint, length, angle: Math.atan2(vy, vx) * 180 / Math.PI };
  }

  function wrapDegrees(angle) {
    return angle - 360 * Math.floor((angle + 180) / 360);
  }

  const baseline = measure(convert(presets.standard.a).point, convert(presets.standard.b).point);

  function offset(pose, reference = baseline) {
    return {
      dx: pose.midpoint.x - reference.midpoint.x,
      dy: pose.midpoint.y - reference.midpoint.y,
      dr: wrapDegrees(pose.angle - reference.angle),
    };
  }

  function signed(value) {
    if (Math.abs(value) < 0.005) return "0.00";
    return (value < 0 ? "−" : "+") + Math.abs(value).toFixed(2);
  }

  window.VM_MARK = { presets, convert, measure, offset, baseline, signed };
})();
