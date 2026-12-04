(() => {
  "use strict";

  const checks = window.VM_DELIVERY_ACCEPTANCE;
  const storage = window.VM_DELIVERY_STORE;
  const annotations = window.VM_DELIVERY_ANNOTATIONS;
  const packages = window.VM_DELIVERY_PACKAGE;
  const covers = window.VM_DELIVERY_COVER;
  const $ = selector => document.querySelector(selector);
  const metadata = [
    ["project", "项目名称", 60], ["station", "工位", 45],
    ["solution", "VM 方案名", 60], ["version", "版本", 40],
  ];
  const notes = [
    ["purpose", "这一步做什么"], ["success", "成功时看哪里"], ["failure", "异常时怎么办"],
  ];
  const starterTitle = "流程总览";
  const dualMarkTemplate = [
    [starterTitle, "用两个 Mark 确定工件的位置和方向，给机械手提供抓取修正。",
      "在流程图上确认拍照、找点、坐标换算、偏移计算和结果放行这几段。", "先看哪一步报警，处理后重新跑完整轮检测。"],
    ["A/B 两拍找点", "机械手依次到 A、B 两个拍照位，各拍一张图并找出对应的 Mark 中心。",
      "两张图上分别显示本轮找到的 A、B 点，点名和拍照顺序一致。", "任一点漏检时，检查工件摆放、画面亮度和搜索范围，再重新检测。"],
    ["坐标换算", "用标定和各自拍照位，把两张图里的 Mark 换算到同一工位物理坐标系。",
      "查看 A、B 的物理坐标与单位。复拍同一个固定 Mark 时，换算结果应在工位允许误差内。", "复拍结果漂移时，先核对标定文件、对应拍照位和拍照高度。"],
    ["标准件示教", "放好标准件，按 A 到 B 的顺序测出中点和方向角，保存为生产对照基准。",
      "查看示教记录，核对标准中点、方向角和对应的标准抓取位。", "示教失败时，保留原基准。检查标准件与两张拍照图后重新示教。"],
    ["生产偏移", "用当前两点的中点和方向，与标准件的中点和方向对比，得到位置偏移和角度偏移。",
      "确认 A、B 都有效，再看结果区的 X、Y 和角度，核对单位与工位允许范围。", "漏检或结果超限时，检查本轮两张图和实测值，处理后再检测。"],
    ["异常处理", "遇到漏检、点序接反或偏移超限时，按报警提示排查。",
      "确认当前轮报警原因，复测后查看新结果和放行状态。", "检查拍照和检测条件。两点有效且偏移满足工位要求后再放行。"],
  ];
  const imageTypes = /^image\/(png|jpeg|webp|gif|bmp|x-ms-bmp|avif|tiff|heic|heif)$/i;
  const imageAccept = "image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/tiff,image/heic,image/heif";
  const imageNameOrder = new Intl.Collator("zh-CN", { numeric: true });
  const batchKey = Symbol("batch images");
  const captureKey = Symbol("captured images");
  const coverKey = Symbol("cover image");
  const editor = $("#delivery-editor");
  const workspace = $("#delivery-work");
  const preview = $("#delivery-preview");
  const picker = $("#draft-picker");
  const notice = $("#delivery-status");
  const saveNotice = $("#delivery-save-status");
  const pdfMode = $("#delivery-mode");
  const positionKey = "vm-guide-delivery-position";
  const outline = $("#delivery-outline");
  const batchZone = $("#delivery-batch");
  const chooseImages = $("#choose-images");
  const imageUrls = new Map();
  const pendingImages = new Map();
  let draft = newDraft();
  let saved = [];
  let active = "cover";
  let edits = 0;
  let lastSave = 0;
  let busy = false;
  let saveTimer;
  let packageBusy = false;
  let printing = false;
  let previewing = false;
  let printDirty = true;
  let transfer;
  let draggedStepId;
  const capturePanel = window.VM_DELIVERY_CAPTURE.mount({
    urlFor,
    collect: collectImages,
    editNote(entry, note) {
      entry.note = note;
      changed();
    },
    remove: removeCapture,
    place: placeCapture,
    destinations: captureDestinations,
    onError: message => status(message, true),
  });

  function newStep(title = "", purpose = "", success = "", failure = "") {
    return { id: crypto.randomUUID(), title, purpose, success, failure, image: null, annotations: [] };
  }

  function newDraft() {
    return {
      id: crypto.randomUUID(), revision: 0, updated: 0,
      project: "", station: "", solution: "", version: "", scope: "",
      cover: { source: "", image: null },
      steps: [newStep(starterTitle)], captures: [], acceptance: checks.empty(), guide: covers.emptyGuide(),
    };
  }

  function element(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function status(message, error = false) {
    notice.classList.toggle("is-error", error);
    notice.textContent = message;
  }

  function changed() {
    edits += 1;
    printDirty = true;
    saveStatus("有改动，待保存");
    scheduleSave();
    if (active === "cover") refreshCoverPreview();
  }

  function saveStatus(message, error = false) {
    saveNotice.classList.toggle("is-error", error);
    saveNotice.textContent = message;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveDraft({ automatic: true }), 750);
  }

  function savedTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString("zh-CN", { hour12: false });
  }

  function readPosition() {
    try {
      return JSON.parse(localStorage.getItem(positionKey));
    } catch {
      return null;
    }
  }

  function rememberPosition() {
    if (!draft.updated || active === "preflight") return;
    try {
      localStorage.setItem(positionKey, JSON.stringify({ id: draft.id, section: active }));
    } catch {
      // 编辑位置属于可选偏好，草稿仍由 IndexedDB 保存。
    }
  }

  function urlFor(image) {
    if (!imageUrls.has(image)) imageUrls.set(image, URL.createObjectURL(image));
    return imageUrls.get(image);
  }

  function releaseUnusedImages() {
    const activeImages = new Set([
      draft.cover.image,
      ...draft.steps.flatMap(step => [step.image, step.comparison?.image]),
      ...draft.captures.map(entry => entry.image),
    ]);
    for (const [image, url] of imageUrls) {
      if (activeImages.has(image)) continue;
      URL.revokeObjectURL(url);
      imageUrls.delete(image);
    }
  }

  function showDraftOptions(selected = draft.id) {
    picker.replaceChildren(new Option("选择草稿", ""));
    for (const item of saved) {
      const time = new Date(item.updated).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
      const label = [item.project.trim() || "未命名项目", item.station.trim(), time].filter(Boolean).join(" · ");
      picker.add(new Option(label, item.id, false, item.id === selected));
    }
  }

  function selectDraft(next, section = "cover") {
    clearTimeout(saveTimer);
    draft = structuredClone(next);
    draft.captures ??= [];
    draft.guide ??= covers.emptyGuide();
    draft.cover ??= { source: "", image: null };
    for (const step of draft.steps) {
      step.annotations ??= [];
      if (step.comparison) {
        step.comparison.annotations ??= [];
        step.comparison.signal ??= "";
        step.comparison.recovery ??= "";
      }
    }
    edits = 0;
    lastSave = 0;
    printDirty = true;
    active = ["cover", "acceptance", "preflight"].includes(section) || draft.steps.some(step => step.id === section) ? section : "cover";
    showDraftOptions();
    capturePanel.render(draft.captures);
    if (draft.captures.length) capturePanel.setOpen(true);
    showEditor();
    releaseUnusedImages();
    status(draft.updated ? "已打开本地草稿" : "已新建项目");
    saveStatus(draft.updated ? "上次保存 " + savedTime(draft.updated) : "本地自动保存已开启");
  }

  async function saveDraft({ automatic = false } = {}) {
    if (busy || (automatic && edits === lastSave)) return false;
    clearTimeout(saveTimer);
    busy = true;
    let version = edits;
    saveStatus("正在保存草稿…");
    for (const name of ["#save-draft", "#open-draft", "#new-draft"]) $(name).disabled = true;
    try {
      await finishImages();
      version = edits;
      const snapshot = structuredClone(draft);
      const stored = await storage.save(snapshot);
      const copied = stored.id !== draft.id;
      const selected = picker.value === draft.id ? stored.id : picker.value;
      draft.id = stored.id;
      draft.revision = stored.revision;
      draft.updated = stored.updated;
      lastSave = version;
      saved = [stored, ...saved.filter(item => item.id !== stored.id)];
      showDraftOptions(selected || draft.id);
      rememberPosition();
      saveStatus(edits !== version ? "有新改动，待保存" :
        `${copied ? "已保存为副本" : "已保存"} ${savedTime(stored.updated)}`);
      if (copied) status("其他标签页已更新原草稿，当前内容已保存为副本");
      return true;
    } catch {
      saveStatus("保存失败，改动仍留在此页面。可点「保存草稿」重试。", true);
      return false;
    } finally {
      busy = false;
      for (const name of ["#save-draft", "#open-draft", "#new-draft"]) $(name).disabled = false;
      if (edits !== version && edits !== lastSave) scheduleSave();
    }
  }

  async function switchDraft(next) {
    if (busy) return false;
    await finishImages();
    if (busy) return false;
    if (edits !== lastSave) {
      if (!await saveDraft() || edits !== lastSave || pendingImages.size) return false;
    }
    selectDraft(next);
    return true;
  }

  function outlineLabel(entry, index) {
    return String(index + 1).padStart(2, "0") + "  " + (entry.title.trim() || "未命名图文卡");
  }

  function renderOutline() {
    const items = [
      ["cover", "项目资料", null],
      ...draft.steps.map((step, index) => [step.id, outlineLabel(step, index), step]),
      ["acceptance", "验收记录", null],
      ["preflight", "导出检查", null],
    ];
    outline.replaceChildren(...items.map(([id, label, step]) => {
      const row = element("div", "", "delivery-outline-row");
      const button = element("button");
      button.type = "button";
      button.dataset.section = id;
      if (id === active) button.setAttribute("aria-current", "page");
      if (step) {
        const thumb = element("span", "", "delivery-outline-thumb");
        thumb.setAttribute("aria-hidden", "true");
        if (step.image) {
          const image = element("img");
          image.src = urlFor(step.image);
          image.alt = "";
          image.draggable = false;
          thumb.append(image);
        }
        button.append(thumb);
        row.dataset.step = id;
        row.dataset.captureStep = id;
        row.draggable = true;
        const grip = element("span", "⠿", "delivery-outline-grip");
        grip.setAttribute("aria-hidden", "true");
        grip.title = "拖动排序";
        row.append(grip);
      }
      button.append(element("span", label, "delivery-outline-label"));
      row.append(button);
      return row;
    }));
  }

  function editable(container, owner, name, label, length, options = {}) {
    const field = element("label", "", options.wide ? "wide" : "");
    const caption = element("span", label);
    const input = element(options.multiline ? "textarea" : "input");
    input.name = name;
    input.maxLength = length;
    input.value = options.value ?? owner[name];
    if (options.placeholder) input.placeholder = options.placeholder;
    if (options.multiline) input.rows = options.rows || 2;
    input.addEventListener("input", () => {
      owner[name] = input.value;
      options.onChange?.();
      changed();
      if (name === "title") {
        const label = outline.querySelector('[aria-current="page"] .delivery-outline-label');
        label.textContent = outlineLabel(owner, draft.steps.indexOf(owner));
      }
    });
    field.append(caption, input);
    container.append(field);
    return caption;
  }

  function renderCoverEditor() {
    const layout = element("div", "", "delivery-cover-editor");
    const details = element("div", "", "delivery-cover-edit-fields");
    const fields = element("div", "", "delivery-fields");
    for (const [name, label, length] of metadata) editable(fields, draft, name, label, length);
    editable(fields, draft, "scope", "交付范围或工位说明", 260, {
      wide: true, multiline: true, rows: 3, placeholder: "如开机确认、对位结果核查和报警处理",
    });
    details.append(element("h2", "项目资料"), fields, coverImageEditor(), covers.guideEditor(draft.guide, draft.steps, changed));

    const aside = element("section", "", "delivery-cover-preview");
    const miniature = element("div");
    miniature.id = "delivery-cover-mini";
    const next = draft.steps.find(step => step.title.trim() === starterTitle) ?? draft.steps[0];
    const action = button(next ? `继续编辑「${next.title.trim() || "首张图文卡"}」` : "添加图文卡", () => {
      if (!next) {
        $("#add-step").click();
        return;
      }
      active = next.id;
      showEditor();
      workspace.querySelector("[name=title]").focus();
    });
    action.classList.add("delivery-cover-next");
    aside.append(element("h2", "A4 首页预览"), miniature, action);
    layout.append(details, aside);
    workspace.append(layout);
    refreshCoverPreview();
  }

  function coverImageEditor() {
    const fields = element("div", "", "delivery-fields delivery-cover-image-editor");
    const label = element("label", "封面主图", "wide");
    const source = element("select");
    source.id = "cover-image-source";
    source.add(new Option("文字封面", ""));
    if (draft.cover.image) source.add(new Option("已上传的工位照片", "photo"));
    for (const [index, step] of draft.steps.entries()) {
      if (step.image) source.add(new Option(outlineLabel(step, index), step.id));
    }
    source.value = [...source.options].some(option => option.value === draft.cover.source) ? draft.cover.source : "";
    source.addEventListener("change", () => {
      pendingImages.delete(coverKey);
      draft.cover.source = source.value;
      changed();
    });
    label.append(source);
    const actions = element("div", "", "delivery-actions wide");
    const input = element("input");
    input.type = "file";
    input.id = "cover-image-upload";
    input.accept = imageAccept;
    input.hidden = true;
    input.addEventListener("change", () => {
      if (input.files[0]) useCoverImage(input.files[0]);
      input.value = "";
    });
    actions.append(input, button(draft.cover.image ? "更换工位照片" : "上传工位照片", () => input.click()));
    if (draft.cover.image) actions.append(button("移除上传图", () => {
      if (!window.confirm("从项目草稿移除上传的工位照片？")) return;
      pendingImages.delete(coverKey);
      draft.cover.image = null;
      if (draft.cover.source === "photo") draft.cover.source = "";
      changed();
      renderWorkspace();
      releaseUnusedImages();
    }));
    fields.append(label, actions);
    return fields;
  }

  function useCoverImage(file) {
    if (!imageTypes.test(file.type)) {
      status("请选择可以打开的位图文件，例如 PNG 或 JPEG。", true);
      return;
    }
    const job = {};
    pendingImages.set(coverKey, job);
    job.wait = verifyImage(file).then(() => {
      if (pendingImages.get(coverKey) !== job) return;
      draft.cover = { source: "photo", image: file };
      changed();
      if (active === "cover") renderWorkspace();
      releaseUnusedImages();
      status("已更新封面主图。");
    }).catch(() => {
      if (pendingImages.get(coverKey) === job) status("封面图无法读取，请换用 PNG 或 JPEG。", true);
    }).finally(() => {
      if (pendingImages.get(coverKey) === job) pendingImages.delete(coverKey);
    });
  }

  function coverPhoto() {
    const isPhoto = draft.cover.source === "photo";
    const step = draft.steps.find(entry => entry.id === draft.cover.source);
    const image = isPhoto ? draft.cover.image : step?.image;
    return image ? { url: urlFor(image), label: isPhoto ? "工位照片" : step.title.trim() || "图文卡截图", isPhoto } : null;
  }

  function button(label, action, disabled = false) {
    const result = element("button", label, "button");
    result.type = "button";
    result.disabled = disabled;
    result.addEventListener("click", action);
    return result;
  }

  function useImage(step, file, picture = step) {
    if (!file || !imageTypes.test(file.type)) {
      status("请选择 PNG、JPEG 或浏览器支持的位图文件。", true);
      return;
    }
    const job = { wait: null };
    pendingImages.set(picture, job);
    job.wait = decodeImage(step, picture, file, job);
  }

  async function verifyImage(file) {
    const candidate = new Image();
    const url = URL.createObjectURL(file);
    try {
      candidate.src = url;
      await candidate.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function collectImages(files, pasteOrigin) {
    const images = [...files];
    if (!images.length) return;
    capturePanel.setOpen(true);
    const previous = pendingImages.get(captureKey)?.wait;
    const job = { wait: null };
    pendingImages.set(captureKey, job);
    // 连续粘贴时按接收顺序入列，保存会等同一批截图读完。
    job.wait = Promise.resolve(previous).then(() => appendCaptures(images, pasteOrigin)).catch(() => {
      status("收图遇到问题，请核对待整理列表后重试。", true);
    }).finally(() => {
      if (pendingImages.get(captureKey) === job) pendingImages.delete(captureKey);
    });
  }

  async function appendCaptures(files, pasteOrigin) {
    const additions = [];
    for (const file of files) {
      try {
        if (!imageTypes.test(file.type)) continue;
        await verifyImage(file);
        additions.push({ id: crypto.randomUUID(), image: file, note: "" });
      } catch {
        // 继续收集同一批里可读取的图片。
      }
    }
    if (additions.length) {
      draft.captures.push(...additions);
      changed();
      capturePanel.render(draft.captures, pasteOrigin);
    }
    const rejected = files.length - additions.length;
    status(`已收集 ${additions.length} 张截图。${rejected ? `${rejected} 张无法读取，请换用 PNG 或 JPEG。` : ""}`, rejected > 0);
  }

  function removeCapture(entry) {
    draft.captures = draft.captures.filter(capture => capture !== entry);
    changed();
    capturePanel.render(draft.captures);
    releaseUnusedImages();
  }

  function availablePicture(picture) {
    return picture && !picture.image && !pendingImages.has(picture);
  }

  function captureDestinations() {
    const options = [];
    draft.steps.forEach((step, index) => {
      const label = outlineLabel(step, index);
      const paired = step.comparison?.enabled;
      if (availablePicture(step)) options.push({ id: step.id, label: paired ? label + " · 正常画面" : label });
      if (paired && availablePicture(step.comparison)) {
        options.push({ id: step.id + ":abnormal", label: label + " · 异常画面" });
      }
    });
    const selected = options.find(option => option.id === active || option.id === active + ":abnormal");
    return { options, active: selected?.id };
  }

  function placeCapture(captureId, destination) {
    const index = draft.captures.findIndex(entry => entry.id === captureId);
    if (index === -1) return "这张截图已经整理，请从列表重新选择。";
    const [stepId, slot] = destination.split(":");
    let step = draft.steps.find(entry => entry.id === stepId);
    let picture = slot === "abnormal" ? (step?.comparison?.enabled ? step.comparison : null) : step;
    if (destination && !availablePicture(picture)) {
      return "请选择空白画面，或用「放入卡片」新建一张图文卡。";
    }
    if (!step) {
      step = newStep();
      draft.steps.push(step);
      picture = step;
    }
    const [entry] = draft.captures.splice(index, 1);
    picture.image = entry.image;
    picture.captureNote = entry.note;
    active = step.id;
    changed();
    capturePanel.render(draft.captures);
    showEditor();
    status(`已将截图放入「${step.title.trim() || "新图文卡"}」。`);
    return "";
  }

  async function decodeImage(step, picture, file, job) {
    try {
      await verifyImage(file);
      if (!draft.steps.includes(step) || pendingImages.get(picture) !== job) return;
      if (picture.annotations.length && !window.confirm("换图会清除本图标注，继续换图？")) return;
      picture.image = file;
      picture.annotations = [];
      changed();
      if (active === step.id) renderWorkspace();
      renderOutline();
      releaseUnusedImages();
      status("已添加截图。");
    } catch {
      if (pendingImages.get(picture) === job) status("无法读取这张截图，请改用 PNG 或 JPEG。", true);
    } finally {
      if (pendingImages.get(picture) === job) pendingImages.delete(picture);
    }
  }

  function untouchedStarter() {
    const [step] = draft.steps;
    return draft.steps.length === 1 && step.title === starterTitle && !step.image &&
      !step.comparison && !pendingImages.has(step) && !step.captureNote?.trim() && notes.every(([field]) => !step[field].trim());
  }

  function importImages(files) {
    if (!files.length || busy || pendingImages.has(batchKey)) return;
    const sorted = [...files].sort((a, b) => imageNameOrder.compare(a.name, b.name));
    const fillEmpty = $("#fill-empty-steps").checked;
    const job = { wait: null };
    pendingImages.set(batchKey, job);
    chooseImages.disabled = true;
    status(`正在读取 ${sorted.length} 张截图。`);
    job.wait = applyImages(sorted, fillEmpty).catch(() => {
      status("批量导入遇到问题，请核对卡片后重试。", true);
    }).finally(() => {
      pendingImages.delete(batchKey);
      chooseImages.disabled = false;
    });
  }

  async function applyImages(files, fillEmpty) {
    const valid = [];
    const rejected = [];
    for (const [index, file] of files.entries()) {
      try {
        if (!imageTypes.test(file.type)) throw new Error("Unsupported image type");
        await verifyImage(file);
        valid.push({ index, file });
      } catch {
        rejected.push(file.name);
      }
    }

    if (valid.length) {
      if (untouchedStarter()) draft.steps = [];
      const slots = fillEmpty ? draft.steps.filter(step => !step.image && !pendingImages.has(step)) : [];
      const added = [];
      for (const { index, file } of valid) {
        // 保留读坏的图片所占的顺序空位，避免后面的截图被填进前一道工序。
        const slot = slots[index];
        const step = slot || newStep();
        if (!step.title.trim()) {
          step.title = file.name.replace(/\.[^.]*$/, "").trim().slice(0, 54) || "截图";
        }
        step.image = file;
        if (!slot) draft.steps.push(step);
        added.push(step);
      }
      active = added[0].id;
      changed();
      showEditor();
    }

    const suffix = rejected.length ? `有 ${rejected.length} 张未导入（${rejected.slice(0, 3).join("、")}${rejected.length > 3 ? "等" : ""}），请检查后补图。` : "";
    status(`已导入 ${valid.length} 张截图。${suffix}`, rejected.length > 0);
  }

  async function finishImages() {
    while (pendingImages.size) {
      await Promise.all([...pendingImages.values()].map(job => job.wait));
    }
  }

  function imageEditor(step, abnormal = false) {
    const paired = step.comparison?.enabled;
    const picture = abnormal ? step.comparison : step;
    const label = abnormal ? "异常画面" : paired ? "正常画面" : "流程截图";
    const prefix = abnormal ? "comparison" : "delivery";
    const drop = element("div", "", "delivery-drop");
    drop.id = prefix + "-drop";
    drop.dataset.captureStep = abnormal ? step.id + ":abnormal" : step.id;
    drop.append(element("strong", label));
    if (paired) {
      drop.tabIndex = 0;
      drop.setAttribute("role", "group");
      drop.setAttribute("aria-label", label);
      drop.addEventListener("click", event => {
        if (event.target === drop || event.target.matches("strong, p.delivery-note")) drop.focus();
      });
    }
    const input = element("input");
    input.type = "file";
    input.id = prefix + "-image";
    input.accept = imageAccept;
    input.hidden = true;
    input.addEventListener("change", () => {
      if (input.files[0]) useImage(step, input.files[0], picture);
    });
    const controls = element("div", "", "delivery-actions");
    controls.append(button(picture.image ? "替换截图" : "选择截图", () => input.click()));
    if (picture.image) {
      drop.append(annotations.editor(urlFor(picture.image), picture, changed));
      controls.append(button("移除截图", () => {
        if ((picture.annotations.length || picture.captureNote) && !window.confirm("移除这张截图、随手记和标注？")) return;
        pendingImages.delete(picture);
        picture.image = null;
        picture.annotations = [];
        delete picture.captureNote;
        changed();
        renderWorkspace();
        renderOutline();
        releaseUnusedImages();
      }));
    } else {
      drop.append(element("p", paired ? "点击此处后粘贴，或拖入截图。" : "在此粘贴剪贴板截图、拖入图片或选择本地文件。", "delivery-note"));
    }
    drop.append(input, controls);
    drop.addEventListener("dragover", event => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      drop.dataset.drag = "true";
    });
    drop.addEventListener("dragleave", event => {
      if (!drop.contains(event.relatedTarget)) delete drop.dataset.drag;
    });
    drop.addEventListener("drop", event => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      delete drop.dataset.drag;
      const files = event.dataTransfer.files;
      if (files.length === 1) useImage(step, files[0], picture);
      else if (paired) status("请给每个画面各放一张截图。", true);
      else importImages(files);
    });
    const editor = element("div", "", "delivery-picture");
    editor.append(drop);
    if (picture.captureNote !== undefined) {
      const scratch = element("div", "", "delivery-fields delivery-capture-note");
      const noteLabel = paired ? label + "的随手记（仅草稿）" : "随手记（仅草稿）";
      editable(scratch, picture, "captureNote", noteLabel, 180, { wide: true, multiline: true });
      editor.append(scratch);
    }
    return editor;
  }

  function trainingFullPage(step) {
    return step.trainingFullPage ?? (step.title.trim() === starterTitle);
  }

  function noteTitle(step, name, fallback = "") {
    return step[name + "Title"]?.trim().replace(/\s+/g, " ") || fallback;
  }

  function renderStepEditor(step) {
    workspace.dataset.captureStep = step.id;
    const index = draft.steps.indexOf(step);
    const header = element("div", "", "delivery-step-head");
    const actions = element("div", "", "delivery-actions");
    actions.append(button("上移", () => moveStep(index, index - 1), index === 0),
      button("下移", () => moveStep(index, index + 1), index === draft.steps.length - 1),
      button("删除图文卡", () => {
        if (!window.confirm("删除这张图文卡？")) return;
        pendingImages.delete(step);
        pendingImages.delete(step.comparison);
        draft.steps.splice(index, 1);
        active = draft.steps[Math.min(index, draft.steps.length - 1)]?.id || "cover";
        changed();
        showEditor();
        releaseUnusedImages();
      }));
    header.append(element("h2", "图文卡"), actions);
    const title = element("div", "", "delivery-fields");
    editable(title, step, "title", "步骤名称", 54, { wide: true });
    const paired = step.comparison?.enabled === true;
    const comparisonOption = element("label", "", "delivery-batch-option delivery-comparison-option");
    const comparisonToggle = element("input");
    comparisonToggle.type = "checkbox";
    comparisonToggle.id = "delivery-comparison-toggle";
    comparisonToggle.checked = paired;
    comparisonToggle.addEventListener("change", () => {
      step.comparison ??= { image: null, annotations: [], signal: "", recovery: "" };
      step.comparison.enabled = comparisonToggle.checked;
      changed();
      renderWorkspace();
      $("#delivery-comparison-toggle").focus({ preventScroll: true });
    });
    comparisonOption.append(comparisonToggle, " 正常／异常对照");
    const pictures = element("div", "", paired ? "delivery-compare-editor" : "");
    pictures.append(imageEditor(step));
    if (paired) pictures.append(imageEditor(step, true));
    const fields = element("div", "", "delivery-fields");
    const titleEditor = element("details", "", "delivery-note-title-editor wide");
    const titleFields = element("div", "", "delivery-fields delivery-note-title-fields");
    titleEditor.append(element("summary", "修改小标题"), titleFields,
      element("p", "清空可恢复默认标题。", "delivery-note"));
    fields.append(titleEditor);
    for (const [index, [name, label]] of notes.entries()) {
      const placeholder = paired && name === "failure" ? "把排查、复拍等动作分行填写" : "";
      const visibleLabel = () => noteTitle(step, name, label);
      const caption = editable(fields, step, name, visibleLabel(), 180, { wide: true, multiline: true, placeholder });
      editable(titleFields, step, name + "Title", `第 ${index + 1} 段小标题`, 24, {
        value: visibleLabel(), placeholder: label, onChange: () => { caption.textContent = visibleLabel(); },
      });
    }
    if (paired) {
      editable(fields, step.comparison, "signal", "异常判断（选填）", 100, { wide: true, multiline: true });
      editable(fields, step.comparison, "recovery", "恢复条件（选填）", 120, { wide: true, multiline: true });
    }
    workspace.append(header, title, comparisonOption, pictures, fields);
    if (paired) return;
    const layout = element("label", "", "delivery-batch-option");
    const fullPage = element("input");
    fullPage.type = "checkbox";
    fullPage.checked = trainingFullPage(step);
    fullPage.addEventListener("change", () => {
      step.trainingFullPage = fullPage.checked;
      changed();
    });
    layout.append(fullPage, " 培训版中单独一页");
    workspace.append(layout);
  }

  function moveStep(from, to) {
    if (from === to || from < 0 || to < 0 || to >= draft.steps.length) return;
    const [step] = draft.steps.splice(from, 1);
    draft.steps.splice(to, 0, step);
    changed();
    showEditor();
  }

  function renderWorkspace() {
    workspace.replaceChildren();
    delete workspace.dataset.captureStep;
    if (active === "cover") {
      renderCoverEditor();
    } else if (active === "acceptance") {
      checks.mount(workspace, draft.acceptance, next => {
        draft.acceptance = next;
        changed();
      });
    } else if (active === "preflight") {
      renderPreflight();
    } else {
      renderStepEditor(draft.steps.find(step => step.id === active));
    }
  }

  function showEditor() {
    renderOutline();
    renderWorkspace();
    rememberPosition();
  }

  const textValue = value => value.trim().replace(/\s+/g, " ") || "待补充";

  function definitionList(rows, className) {
    const list = element("dl", "", className);
    for (const [label, value] of rows) {
      const entry = element("div");
      entry.append(element("dt", label), element("dd", textValue(value)));
      list.append(entry);
    }
    return list;
  }

  function printPicture(picture, label, alt = label) {
    return picture.image ? annotations.figure(urlFor(picture.image), alt, picture.annotations) :
      element("p", label + "待补充", "delivery-image-missing");
  }

  function stepContent(step) {
    if (step.comparison?.enabled) return exceptionPage(step);
    const body = element("div");
    body.append(printPicture(step, "流程截图", (step.title.trim() || "该步骤") + "的流程截图"));
    body.append(definitionList(notes.map(([name, label]) => [noteTitle(step, name, label), step[name]]), "delivery-blocks"));
    return body;
  }

  function exceptionPage(step) {
    const body = element("div", "", "delivery-exception");
    const { signal, recovery } = step.comparison;
    const textLength = step.purpose.length + step.success.length + step.failure.length + (signal?.length || 0) + (recovery?.length || 0);
    body.classList.toggle("delivery-exception-dense", textLength > 420);
    const purposeTitle = noteTitle(step, "purpose");
    if (step.purpose.trim()) {
      body.append(purposeTitle ? definitionList([[purposeTitle, step.purpose]], "delivery-blocks") :
        element("p", textValue(step.purpose), "delivery-exception-intro"));
    }
    if (signal?.trim()) {
      const callout = element("p", "", "delivery-exception-signal");
      callout.append(element("strong", "异常判断"), element("span", textValue(signal)));
      body.append(callout);
    }
    const comparison = element("div", "", "delivery-compare-figures");
    for (const [picture, label, tone] of [[step, "正常画面", "normal"], [step.comparison, "异常画面", "alarm"]]) {
      const group = element("section", "", "delivery-evidence " + tone);
      group.append(element("h3", label), printPicture(picture, label));
      comparison.append(group);
    }
    body.append(comparison, definitionList([[noteTitle(step, "success", "判断依据"), step.success]], "delivery-blocks"));
    const actions = element("section", "", "delivery-exception-actions");
    actions.append(element("h3", noteTitle(step, "failure", "处理步骤")));
    const lines = step.failure.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length > 1 && lines.length <= 3) {
      const list = element("ol");
      list.classList.toggle("delivery-exception-stacked", lines.some(line => line.length > 54));
      for (const line of lines) list.append(element("li", textValue(line)));
      actions.append(list);
    } else {
      actions.append(element("p", lines.length > 3 ? lines.join(" · ") : textValue(step.failure)));
    }
    body.append(actions);
    if (recovery?.trim()) {
      const check = element("section", "", "delivery-exception-recovery");
      check.append(element("h3", "恢复条件"), element("p", textValue(recovery)));
      body.append(check);
    }
    return body;
  }

  function compactTrainingStep(step) {
    return !step.comparison?.enabled && !trainingFullPage(step) && step.image && !step.annotations.length &&
      notes.reduce((length, [field]) => length + step[field].trim().length, 0) <= 160;
  }

  function documentLayout() {
    const training = pdfMode.value === "training";
    const pages = [];
    for (const [index, step] of draft.steps.entries()) {
      const compact = training && compactTrainingStep(step);
      const card = { step, title: outlineLabel(step, index), anchor: "delivery-step-" + step.id, compact };
      const lastPage = pages.at(-1);
      if (compact && lastPage?.length === 1 && lastPage[0].compact) {
        lastPage.push(card);
      } else {
        pages.push([card]);
      }
    }
    const locations = new Map();
    pages.forEach((page, index) => {
      for (const card of page) {
        locations.set(card.step.id, {
          title: card.step.title.trim() || "未命名图文卡", anchor: card.anchor, page: index + 2,
        });
      }
    });
    const appendix = training ? [] : checks.pages(draft.acceptance);
    const firstAcceptance = appendix.findIndex(page => page.title.startsWith("工位验收记录"));
    let acceptanceLocation;
    if (firstAcceptance !== -1) {
      const anchor = "delivery-acceptance-record";
      appendix[firstAcceptance].anchor = anchor;
      acceptanceLocation = { title: "工位验收记录", anchor, page: pages.length + firstAcceptance + 2 };
    }
    for (const page of appendix) pages.push([page]);
    return { training, pages, locations, acceptanceLocation, count: pages.length + 1 };
  }

  function refreshCoverPreview() {
    const host = $("#delivery-cover-mini");
    if (!host) return;
    host.replaceChildren(covers.paper(draft, documentLayout(), {
      miniature: true, photo: coverPhoto(),
    }));
  }

  function modeLabel() {
    return pdfMode.selectedOptions[0].textContent.trim();
  }

  function renderDocument() {
    if (!printDirty) return;
    const layout = documentLayout();
    const projectTitle = draft.project.trim() || "VM 项目交付";
    const cover = covers.paper(draft, layout, { photo: coverPhoto() });
    preview.replaceChildren(cover, ...layout.pages.map((page, index) => {
      const sheet = element("article", "", "delivery-sheet");
      sheet.append(element("p", projectTitle, "delivery-headband"));
      for (const card of page) {
        const section = element("section", "", page.length > 1 ? "delivery-compact-step" : "");
        if (card.anchor) section.id = card.anchor;
        section.append(element("h2", card.title), card.step ? stepContent(card.step) : card.body);
        sheet.append(section);
      }
      sheet.append(element("p", [draft.station.trim(), draft.version.trim(), `第 ${index + 2} 页 / 共 ${layout.count} 页`].filter(Boolean).join(" · "), "delivery-doc-footer"));
      return sheet;
    }));
    printDirty = false;
  }

  function togglePreview() {
    previewing = !previewing;
    if (previewing) renderDocument();
    preview.hidden = !previewing;
    editor.hidden = previewing;
    capturePanel.showToggle(!previewing);
    const control = $("#toggle-preview");
    control.textContent = previewing ? "返回编辑" : "预览文档";
    control.setAttribute("aria-pressed", String(previewing));
  }

  async function printDocument() {
    if (printing) return;
    printing = true;
    const control = $("#print-delivery");
    control.disabled = true;
    pdfMode.disabled = true;
    try {
      await finishImages();
      renderDocument();
      await Promise.all([...preview.querySelectorAll("img")].map(image => image.decode()));
      const subtitle = preview.querySelector(".delivery-cover-hero h2").textContent;
      document.title = [draft.project.trim() || "VM 项目", subtitle].join(" - ");
      window.print();
    } catch {
      status("有截图尚未加载，请核对预览后重试。", true);
    } finally {
      printing = false;
      control.disabled = false;
      pdfMode.disabled = false;
    }
  }

  function hideTransfer() {
    transfer = null;
    $("#accept-transfer").hidden = true;
    checks.clearTransfer();
    const url = new URL(location.href);
    url.searchParams.delete("accept");
    history.replaceState(null, "", url);
  }

  function documentIssues() {
    const issues = [];
    for (const [name, label] of metadata) {
      if (!draft[name].trim()) issues.push(["cover", label + "待填写", `[name="${name}"]`]);
    }
    if (!draft.steps.length) issues.push(["add-step", "待添加图文卡"]);
    draft.steps.forEach((step, index) => {
      const prefix = outlineLabel(step, index);
      if (!step.title.trim()) issues.push([step.id, prefix + " · 待填写步骤名称", "[name=title]"]);
      const pictures = [[step, "#delivery-drop", step.comparison?.enabled ? "正常画面" : "截图"]];
      if (step.comparison?.enabled) pictures.push([step.comparison, "#comparison-drop", "异常画面"]);
      for (const [picture, zone, label] of pictures) {
        if (!picture.image) issues.push([step.id, prefix + " · 待添加" + label, zone + " button"]);
        const unexplained = picture.annotations.findIndex(mark => !mark.note.trim());
        if (unexplained !== -1) {
          const description = step.comparison?.enabled ? label + "有标注待写说明" : "有标注待写说明";
          issues.push([step.id, prefix + " · " + description,
            `${zone} .delivery-mark-entry:nth-child(${unexplained + 1}) input`]);
        }
      }
      for (const [field, label] of notes) {
        if (!step[field].trim()) issues.push([step.id, prefix + " · 待填写「" + noteTitle(step, field, label) + "」", `[name="${field}"]`]);
      }
    });
    if (pdfMode.value === "training") return issues;
    const rows = draft.acceptance.rows || [];
    if (!rows.length) issues.push(["acceptance", "现场验收记录待填写"]);
    rows.forEach((row, index) => {
      if (row.outcome === "na") return;
      const missing = [];
      if (!row.item.trim()) missing.push("检查项");
      if (!row.criterion.trim()) missing.push("验收要求");
      if (!row.measured.trim()) missing.push("实测");
      if (row.outcome === "pending") missing.push("结论");
      if (missing.length) {
        issues.push(["acceptance", (row.item || "验收第 " + (index + 1) + " 项") + " · 待填写" + missing.join("、"),
          `#delivery-check-${index}-item`]);
      }
    });
    return issues;
  }

  function renderPreflight() {
    const issues = documentIssues();
    const summary = pdfMode.value === "training" ? "项目资料和培训图文已填写。" : "项目资料、图文说明和验收记录均已填写。";
    workspace.append(element("h2", "导出检查"),
      element("p", issues.length ? `${modeLabel()}有 ${issues.length} 项待补充。点任一项可返回编辑，也可以先导出待补充稿。` :
        modeLabel() + " · " + summary + "可预览并核对内容。", "delivery-note"));
    if (issues.length) {
      const list = element("ul", "", "delivery-issue-list");
      for (const [section, label, target] of issues) {
        const item = element("li");
        const action = button(label, () => {
          if (section === "add-step") {
            $("#add-step").click();
            return;
          }
          active = section;
          showEditor();
          const focus = target && workspace.querySelector(target);
          workspace.scrollIntoView({ block: "start" });
          focus?.focus();
        });
        item.append(action);
        list.append(item);
      }
      workspace.append(list);
    }
    const exportAction = button(issues.length ? "导出待补充稿" : "导出 PDF", printDocument);
    exportAction.classList.add("button-primary");
    exportAction.id = "print-checked-delivery";
    workspace.append(exportAction);
  }

  async function requestExport() {
    await finishImages();
    if (!documentIssues().length) {
      await printDocument();
      return;
    }
    if (previewing) togglePreview();
    active = "preflight";
    showEditor();
    workspace.scrollIntoView({ block: "start" });
  }

  function setPackageBusy(value) {
    packageBusy = value;
    $("#export-project").disabled = value;
    $("#import-project").disabled = value;
  }

  async function exportPackage() {
    if (packageBusy) return;
    setPackageBusy(true);
    try {
      await finishImages();
      const name = await packages.download(structuredClone(draft));
      status("已准备项目包 " + name);
    } catch (error) {
      status(error.message || "项目包导出失败。", true);
    } finally {
      setPackageBusy(false);
    }
  }

  async function importPackage(file) {
    if (!file || packageBusy) return;
    setPackageBusy(true);
    try {
      const body = await packages.read(file);
      const next = { ...body, id: crypto.randomUUID(), revision: 0, updated: 0 };
      if (!await switchDraft(next)) return;
      changed();
      status("已打开项目包副本。");
    } catch (error) {
      status(error.message || "无法打开项目包。", true);
    } finally {
      setPackageBusy(false);
    }
  }

  $("#save-draft").addEventListener("click", () => saveDraft());
  $("#open-draft").addEventListener("click", () => {
    const target = saved.find(item => item.id === picker.value);
    if (target && (target.id !== draft.id || edits === lastSave)) switchDraft(target);
  });
  $("#new-draft").addEventListener("click", () => switchDraft(newDraft()));
  $("#toggle-preview").addEventListener("click", async () => {
    await finishImages();
    togglePreview();
  });
  $("#print-delivery").addEventListener("click", requestExport);
  pdfMode.addEventListener("change", () => {
    printDirty = true;
    if (previewing) renderDocument();
    else if (active === "preflight") renderWorkspace();
    else if (active === "cover") refreshCoverPreview();
  });
  $("#export-project").addEventListener("click", exportPackage);
  $("#import-project").addEventListener("click", () => $("#project-package-input").click());
  $("#project-package-input").addEventListener("change", event => {
    const file = event.target.files[0];
    event.target.value = "";
    importPackage(file);
  });
  const imagePicker = $("#delivery-images");
  chooseImages.addEventListener("click", () => imagePicker.click());
  imagePicker.addEventListener("change", () => {
    importImages(imagePicker.files);
    imagePicker.value = "";
  });
  batchZone.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    batchZone.dataset.drag = "true";
  });
  batchZone.addEventListener("dragleave", event => {
    if (!batchZone.contains(event.relatedTarget)) delete batchZone.dataset.drag;
  });
  batchZone.addEventListener("drop", event => {
    event.preventDefault();
    delete batchZone.dataset.drag;
    importImages(event.dataTransfer.files);
  });
  capturePanel.wireTargets(outline);
  capturePanel.wireTargets(workspace);
  outline.addEventListener("click", event => {
    const section = event.target.closest("[data-section]");
    if (!section) return;
    active = section.dataset.section;
    showEditor();
  });
  outline.addEventListener("dragstart", event => {
    const row = event.target.closest("[data-step]");
    if (!row) return;
    draggedStepId = row.dataset.step;
    event.dataTransfer.setData("text/plain", draggedStepId);
    event.dataTransfer.effectAllowed = "move";
  });
  outline.addEventListener("dragover", event => {
    const row = event.target.closest("[data-step]");
    if (!draggedStepId || !row || row.dataset.step === draggedStepId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    outline.querySelector("[data-drop-edge]")?.removeAttribute("data-drop-edge");
    const bounds = row.getBoundingClientRect();
    row.dataset.dropEdge = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
  });
  outline.addEventListener("dragleave", event => {
    const row = event.target.closest("[data-step]");
    if (row && !row.contains(event.relatedTarget)) row.removeAttribute("data-drop-edge");
  });
  outline.addEventListener("drop", event => {
    const row = event.target.closest("[data-drop-edge]");
    if (!row || !draggedStepId) return;
    event.preventDefault();
    const from = draft.steps.findIndex(step => step.id === draggedStepId);
    const target = draft.steps.findIndex(step => step.id === row.dataset.step);
    const to = target + (row.dataset.dropEdge === "after" ? 1 : 0) - (from < target ? 1 : 0);
    row.removeAttribute("data-drop-edge");
    draggedStepId = null;
    if (target >= 0) moveStep(from, to);
  });
  outline.addEventListener("dragend", () => {
    outline.querySelector("[data-drop-edge]")?.removeAttribute("data-drop-edge");
    draggedStepId = null;
  });
  $("#add-step").addEventListener("click", () => {
    const step = newStep();
    draft.steps.push(step);
    active = step.id;
    changed();
    showEditor();
    workspace.querySelector("[name=title]").focus();
  });
  $("#add-outline").addEventListener("click", () => {
    const additional = dualMarkTemplate.map(fields => {
      const step = newStep(...fields);
      if (step.title === "坐标换算") step.trainingFullPage = true;
      return step;
    });
    if (untouchedStarter()) draft.steps = [];
    draft.steps.push(...additional);
    active = additional[0].id;
    changed();
    showEditor();
    status("已加入 6 步双 Mark 模板。请添加现场截图并核对说明。");
  });
  document.addEventListener("paste", event => {
    if (previewing || !event.clipboardData) return;
    const images = [...event.clipboardData.items]
      .filter(item => item.kind === "file" && item.type.startsWith("image/"))
      .map(item => item.getAsFile()).filter(Boolean);
    if (!images.length) return;
    const step = draft.steps.find(entry => entry.id === active);
    event.preventDefault();
    if (capturePanel.handlesPaste(event.target)) collectImages(images, document.activeElement);
    else if (!step) collectImages(images);
    else {
      const abnormal = step.comparison?.enabled && event.target.closest?.("#comparison-drop");
      useImage(step, images[0], abnormal ? step.comparison : step);
    }
  });
  $("#apply-transfer").addEventListener("click", () => {
    if (!transfer) return;
    const prior = checks.pages(draft.acceptance);
    if (prior.length && !window.confirm("用带入的记录替换当前草稿中的验收记录？")) return;
    draft.acceptance = transfer;
    for (const name of ["project", "station", "version"]) {
      if (!draft[name].trim() && transfer[name]) draft[name] = transfer[name];
    }
    hideTransfer();
    active = "acceptance";
    changed();
    if (previewing) togglePreview();
    showEditor();
  });
  $("#skip-transfer").addEventListener("click", hideTransfer);
  window.addEventListener("beforeprint", renderDocument);
  window.addEventListener("afterprint", () => { document.title = "客户交付文档 · VisionMaster 实操手册"; });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveDraft({ automatic: true });
  });
  window.addEventListener("beforeunload", event => {
    if (edits === lastSave && !pendingImages.size) return;
    event.preventDefault();
    event.returnValue = "";
  });

  showEditor();
  storage.list().then(items => {
    saved = [...saved, ...items.filter(item => !saved.some(current => current.id === item.id))];
    if (items.length && !edits && !pendingImages.size && !draft.revision && !busy && !previewing) {
      const position = readPosition();
      const recent = items.find(item => item.id === position?.id);
      selectDraft(recent || items[0], recent ? position.section : "cover");
    } else {
      showDraftOptions();
    }
  }).catch(() => saveStatus("浏览器存储暂不可用。可以继续编辑并导出项目包。", true));
  if (new URLSearchParams(location.search).get("accept") === "1") {
    transfer = checks.readTransfer();
    $("#accept-transfer").hidden = false;
    if (!transfer) {
      $("#accept-transfer-text").textContent = "本标签页没有收到验收记录，可打开工位验收表重新带入。";
      $("#apply-transfer").hidden = true;
    }
  }
})();
