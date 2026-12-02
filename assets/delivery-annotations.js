(() => {
  "use strict";

  const labels = { pin: "编号", arrow: "箭头", rect: "框选" };
  const maxMarks = 6;
  const maxNote = 42;
  const clamp = value => Math.max(0, Math.min(1, value));
  const percentage = value => value * 100 + "%";

  function node(tag, className, text = "") {
    const result = document.createElement(tag);
    if (className) result.className = className;
    result.textContent = text;
    return result;
  }

  function button(text, handler) {
    const result = node("button", "button", text);
    result.type = "button";
    result.addEventListener("click", handler);
    return result;
  }

  function frame(src, alt, initial) {
    const element = node("div", "delivery-annotated-frame");
    const image = node("img", "delivery-annotated-raster");
    const overlay = node("div", "delivery-annotation-layer");
    overlay.setAttribute("aria-hidden", "true");
    image.alt = alt;
    image.draggable = false;
    element.append(image, overlay);
    let ratio = 1.5;
    let items = initial;

    function paint(next) {
      items = next;
      const children = [];
      for (const [index, mark] of items.entries()) {
        const { kind, x1, y1, x2, y2 } = mark;
        let flagX = x1, flagY = y1;
        if (kind === "rect") {
          flagX = Math.min(x1, x2);
          flagY = Math.min(y1, y2);
          const box = node("span", "delivery-annotation-box");
          Object.assign(box.style, {
            left: percentage(flagX), top: percentage(flagY),
            width: percentage(Math.abs(x2 - x1)), height: percentage(Math.abs(y2 - y1)),
          });
          children.push(box);
        }
        if (kind === "arrow") {
          const dx = (x2 - x1) * ratio;
          const dy = y2 - y1;
          const line = node("span", "delivery-annotation-arrow");
          Object.assign(line.style, {
            left: percentage(x1), top: percentage(y1),
            width: percentage(Math.hypot(dx, dy) / ratio),
            transform: "rotate(" + Math.atan2(dy, dx) + "rad)",
          });
          children.push(line);
        }
        const badge = node("span", "delivery-annotation-number", String(index + 1));
        badge.style.setProperty("--mark-x", percentage(flagX));
        badge.style.setProperty("--mark-y", percentage(flagY));
        children.push(badge);
      }
      overlay.replaceChildren(...children);
    }

    function syncImage() {
      if (!image.naturalWidth || !image.naturalHeight) return;
      ratio = image.naturalWidth / image.naturalHeight;
      element.style.setProperty("--annotation-ratio", String(ratio));
      paint(items);
    }

    image.addEventListener("load", syncImage);
    image.src = src;
    syncImage();
    paint(initial);
    return { element, paint };
  }

  function editor(src, step, onChange) {
    const outer = node("div", "delivery-mark-editor");
    const tools = node("div", "delivery-actions delivery-mark-tools");
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", "截图标注工具");
    const help = node("p", "delivery-note delivery-mark-help");
    const entries = node("ol", "delivery-mark-entries");
    const picture = frame(src, "当前图文卡的截图，可添加标注", step.annotations);
    picture.element.classList.add("delivery-annotation-input");
    picture.element.tabIndex = 0;
    picture.element.setAttribute("role", "button");
    picture.element.setAttribute("aria-label", "在截图位置放置标注，按回车键可以放到画面中央");
    let chosen = null;
    let gesture;
    const toolButtons = Object.keys(labels).map(kind => {
      const control = button(labels[kind], () => {
        cancelGesture();
        chosen = chosen === kind ? null : kind;
        updateTools();
      });
      control.dataset.markKind = kind;
      tools.append(control);
      return control;
    });

    function updateTools() {
      for (const control of toolButtons) control.setAttribute("aria-pressed", String(control.dataset.markKind === chosen));
      picture.element.classList.toggle("is-drawing", Boolean(chosen));
      help.textContent = step.annotations.length >= maxMarks ? "本图已有 6 个标注，移除一个后可继续添加。" :
        !chosen ? "选择编号、箭头或框选，在截图上标出客户要看的位置。" :
        chosen === "pin" ? "点击截图添加编号，再填写对应说明。" :
        "拖动鼠标或手指画出" + labels[chosen] + "，再填写对应说明。";
    }

    function renderEntries() {
      entries.replaceChildren(...step.annotations.map((mark, index) => {
        const item = node("li", "delivery-mark-entry");
        const label = node("label", "", (index + 1) + " · " + labels[mark.kind] + "说明");
        const input = node("input");
        input.maxLength = maxNote;
        input.placeholder = "如 点击标准件示教";
        input.value = mark.note;
        input.addEventListener("input", () => {
          mark.note = input.value;
          onChange();
        });
        const remove = button("移除", () => {
          cancelGesture();
          step.annotations.splice(index, 1);
          update();
          toolButtons[0].focus();
        });
        remove.setAttribute("aria-label", "移除标注 " + (index + 1));
        label.append(input);
        item.append(label, remove);
        return item;
      }));
    }

    function update() {
      updateTools();
      picture.paint(step.annotations);
      renderEntries();
      onChange();
    }

    function add(start, end) {
      step.annotations.push({ kind: chosen, x1: start.x, y1: start.y, x2: end.x, y2: end.y, note: "" });
      update();
      entries.lastElementChild.querySelector("input").focus({ preventScroll: true });
    }

    function point(event) {
      const bounds = picture.element.getBoundingClientRect();
      return { x: clamp((event.clientX - bounds.left) / bounds.width), y: clamp((event.clientY - bounds.top) / bounds.height) };
    }

    function cancelGesture() {
      gesture = null;
      picture.paint(step.annotations);
    }

    picture.element.addEventListener("pointerdown", event => {
      if (!chosen || !event.isPrimary || event.button !== 0 || step.annotations.length >= maxMarks) return;
      event.preventDefault();
      const start = point(event);
      if (chosen === "pin") {
        add(start, start);
        return;
      }
      gesture = { pointer: event.pointerId, start, kind: chosen };
      picture.element.setPointerCapture(event.pointerId);
    });
    picture.element.addEventListener("pointermove", event => {
      if (gesture?.pointer !== event.pointerId) return;
      const end = point(event);
      picture.paint([...step.annotations, { kind: gesture.kind,
        x1: gesture.start.x, y1: gesture.start.y, x2: end.x, y2: end.y }]);
    });
    picture.element.addEventListener("pointerup", event => {
      if (gesture?.pointer !== event.pointerId) return;
      const { start } = gesture;
      const end = point(event);
      cancelGesture();
      if (Math.hypot(end.x - start.x, end.y - start.y) >= 0.015) add(start, end);
    });
    picture.element.addEventListener("pointercancel", cancelGesture);
    picture.element.addEventListener("lostpointercapture", cancelGesture);
    picture.element.addEventListener("keydown", event => {
      if (!chosen || !["Enter", " "].includes(event.key) || step.annotations.length >= maxMarks) return;
      event.preventDefault();
      add({ x: 0.5, y: 0.5 }, { x: 0.65, y: 0.62 });
    });

    outer.append(tools, help, picture.element, entries);
    updateTools();
    renderEntries();
    return outer;
  }

  function figure(src, alt, marks) {
    const output = node("figure", "delivery-doc-image");
    output.append(frame(src, alt, marks).element);
    const notes = marks.filter(mark => mark.note.trim());
    if (notes.length) {
      output.classList.add("has-mark-notes");
      const caption = node("figcaption", "delivery-mark-caption");
      const list = node("ol");
      for (const [index, mark] of marks.entries()) {
        if (!mark.note.trim()) continue;
        const item = node("li");
        item.value = index + 1;
        item.textContent = mark.note.trim().replace(/\s+/g, " ");
        list.append(item);
      }
      caption.append(list);
      output.append(caption);
    }
    return output;
  }

  window.VM_DELIVERY_ANNOTATIONS = { editor, figure };
})();
