(() => {
  "use strict";

  function gridStep(span, targetLines) {
    const raw = span / targetLines;
    const power = 10 ** Math.floor(Math.log10(raw));
    if (raw <= 2 * power) return 2 * power;
    if (raw <= 5 * power) return 5 * power;
    return 10 * power;
  }

  function draw(canvas, layers, label, frame) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 80 || height < 80) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.setAttribute("aria-label", label);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const markers = layers.flatMap(layer => layer.marks);
    if (!markers.length) return;
    const xs = markers.map(marker => marker.point.x);
    const ys = markers.map(marker => marker.point.y);
    const left = Math.min(...xs), right = Math.max(...xs);
    const bottom = Math.min(...ys), top = Math.max(...ys);
    const scale = frame?.scale ?? Math.min((width - 70) / Math.max(12, right - left), (height - 70) / Math.max(24, top - bottom));
    if (!Number.isFinite(scale) || scale <= 0) return;
    const center = frame?.center ?? { x: left / 2 + right / 2, y: bottom / 2 + top / 2 };
    const x = value => width / 2 + (value - center.x) * scale;
    const y = value => height / 2 - (value - center.y) * scale;

    function line(x1, y1, x2, y2, color, thickness) {
      context.beginPath();
      context.strokeStyle = color;
      context.lineWidth = thickness;
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }

    function text(label, px, py, color) {
      context.fillStyle = color;
      context.font = "13px system-ui, sans-serif";
      context.fillText(label, px, py);
    }

    const visibleWidth = width / scale;
    const visibleHeight = height / scale;
    const step = gridStep(visibleWidth, 8);
    if (Number.isFinite(step) && step > 0) {
      const firstX = Math.ceil((center.x - visibleWidth / 2) / step) * step;
      const firstY = Math.floor((center.y + visibleHeight / 2) / step) * step;
      for (let i = 0; i < 80 && x(firstX + i * step) <= width; i += 1) {
        const gx = firstX + i * step;
        line(x(gx), 0, x(gx), height, gx === 0 ? "#426381" : "#253e57", 1);
      }
      for (let i = 0; i < 80 && y(firstY - i * step) <= height; i += 1) {
        const gy = firstY - i * step;
        line(0, y(gy), width, y(gy), gy === 0 ? "#426381" : "#253e57", 1);
      }
    }
    text("Y ↑", 12, 18, "#c0d5e6");
    text("X →", width - 39, height - 10, "#c0d5e6");

    for (const layer of layers) {
      const { arrow, color, marks } = layer;
      if (arrow) {
        const [a, b] = arrow;
        const ax = x(a.x), ay = y(a.y), bx = x(b.x), by = y(b.y);
        const tip = Math.atan2(by - ay, bx - ax);
        line(ax, ay, bx, by, color, 2);
        line(bx, by, bx - 10 * Math.cos(tip - 0.52), by - 10 * Math.sin(tip - 0.52), color, 2);
        line(bx, by, bx - 10 * Math.cos(tip + 0.52), by - 10 * Math.sin(tip + 0.52), color, 2);
      }
      for (const marker of marks) {
        const px = x(marker.point.x), py = y(marker.point.y);
        context.beginPath();
        context.arc(px, py, marker.radius || 3.4, 0, 2 * Math.PI);
        context.fillStyle = color;
        context.fill();
        text(marker.label, px + (marker.labelX ?? -7), py + marker.offset, color);
      }
    }
    return {
      center, scale, x, y,
      point: (px, py) => ({ x: center.x + (px - width / 2) / scale, y: center.y - (py - height / 2) / scale }),
    };
  }

  function baseline(pose, color, markNames, offset) {
    return {
      color,
      arrow: [pose.a, pose.b],
      marks: [pose.a, pose.b, pose.midpoint].map((point, index) => ({ point, label: markNames[index], offset })),
    };
  }

  window.VM_MARK_CHART = { draw, baseline };
})();
