(() => {
  "use strict";

  const checks = window.VM_DELIVERY_ACCEPTANCE;
  const storage = window.VM_DELIVERY_STORE;
  const annotations = window.VM_DELIVERY_ANNOTATIONS;
  const packages = window.VM_DELIVERY_PACKAGE;
  const $ = selector => document.querySelector(selector);
  const metadata = [
    ["project", "项目名称", 60], ["station", "工位", 45],
    ["solution", "VM 方案名", 60], ["version", "版本", 40],
  ];
  const notes = [
    ["purpose", "这一步做什么"], ["success", "成功时看哪里"], ["failure", "异常时怎么办"],
  ];
  const caseOutline = ["拍照与找点", "标定与坐标转换", "标准件示教", "生产检测", "异常与恢复"];
  const editor = $("#delivery-editor");
  const workspace = $("#delivery-work");
  const preview = $("#delivery-preview");
  const picker = $("#draft-picker");
  const notice = $("#delivery-status");
  const imageUrls = new Map();
  const pendingImages = new Map();
  let draft = newDraft();
  let saved = [];
  let active = "cover";
  let edits = 0;
  let lastSave = 0;
  let busy = false;
  let packageBusy = false;
  let printing = false;
  let previewing = false;
  let printDirty = true;
  let transfer;

  function newStep(title = "") {
    return { id: crypto.randomUUID(), title, purpose: "", success: "", failure: "", image: null, annotations: [] };
  }

  function newDraft() {
    return {
      id: crypto.randomUUID(), revision: 0, updated: 0,
      project: "", station: "", solution: "", version: "", scope: "",
      steps: [newStep("流程总览")], acceptance: checks.empty(),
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
    status("草稿有改动");
  }

  function urlFor(image) {
    if (!imageUrls.has(image)) imageUrls.set(image, URL.createObjectURL(image));
    return imageUrls.get(image);
  }

  function releaseUnusedImages() {
    const activeImages = new Set(draft.steps.map(step => step.image));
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

  function selectDraft(next) {
    draft = structuredClone(next);
    for (const step of draft.steps) step.annotations ??= [];
    edits = 0;
    lastSave = 0;
    printDirty = true;
    active = "cover";
    showDraftOptions();
    showEditor();
    releaseUnusedImages();
    status(draft.updated ? "已打开本地草稿" : "已新建项目");
  }

  async function saveDraft() {
    if (busy) return false;
    busy = true;
    for (const name of ["#save-draft", "#open-draft", "#new-draft"]) $(name).disabled = true;
    try {
      await finishImages();
      const version = edits;
      const snapshot = structuredClone(draft);
      const stored = await storage.save(snapshot);
      const copied = stored.id !== draft.id;
      draft.id = stored.id;
      draft.revision = stored.revision;
      draft.updated = stored.updated;
      lastSave = version;
      saved = [stored, ...saved.filter(item => item.id !== stored.id)];
      showDraftOptions();
      status(copied ? "其他标签页已更新原草稿，当前内容已保存为副本" :
        edits === version ? "已保存草稿与截图" : "已保存，当前还有新改动");
      return true;
    } catch {
      status("保存失败。请检查浏览器存储空间后重试。", true);
      return false;
    } finally {
      busy = false;
      for (const name of ["#save-draft", "#open-draft", "#new-draft"]) $(name).disabled = false;
    }
  }

  async function switchDraft(next) {
    if (busy) return false;
    await finishImages();
    if (busy) return false;
    if (edits !== lastSave) {
      if (!await saveDraft() || edits !== lastSave) return false;
    }
    selectDraft(next);
    return true;
  }

  function outlineLabel(entry, index) {
    return String(index + 1).padStart(2, "0") + "  " + (entry.title.trim() || "未命名图文卡");
  }

  function renderOutline() {
    const items = [
      ["cover", "项目资料"],
      ...draft.steps.map((entry, index) => [entry.id, outlineLabel(entry, index)]),
      ["acceptance", "验收记录"],
      ["preflight", "导出检查"],
    ];
    $("#delivery-outline").replaceChildren(...items.map(([id, label]) => {
      const row = element("div", "", "delivery-outline-row");
      const button = element("button", label);
      button.type = "button";
      button.dataset.section = id;
      if (id === active) button.setAttribute("aria-current", "page");
      row.append(button);
      return row;
    }));
  }

  function editable(container, owner, name, label, length, options = {}) {
    const field = element("label", label, options.wide ? "wide" : "");
    const input = element(options.multiline ? "textarea" : "input");
    input.name = name;
    input.maxLength = length;
    input.value = owner[name];
    if (options.multiline) input.rows = options.rows || 2;
    input.addEventListener("input", () => {
      owner[name] = input.value;
      changed();
      if (name === "title") {
        const outline = [...$("#delivery-outline").querySelectorAll("button")].find(button => button.dataset.section === owner.id);
        outline.textContent = outlineLabel(owner, draft.steps.indexOf(owner));
      }
    });
    field.append(input);
    container.append(field);
  }

  function renderCoverEditor() {
    const fields = element("div", "", "delivery-fields");
    for (const [name, label, length] of metadata) editable(fields, draft, name, label, length);
    editable(fields, draft, "scope", "交付范围或工位说明", 260, { wide: true, multiline: true });
    workspace.append(element("h2", "项目资料"), fields);
  }

  function button(label, action, disabled = false) {
    const result = element("button", label, "button");
    result.type = "button";
    result.disabled = disabled;
    result.addEventListener("click", action);
    return result;
  }

  function useImage(step, file) {
    if (!file || !/^image\/(png|jpeg|webp|gif|bmp|x-ms-bmp|avif|tiff|heic|heif)$/i.test(file.type)) {
      status("请选择 PNG、JPEG 或浏览器支持的位图文件。", true);
      return;
    }
    const job = { wait: null };
    pendingImages.set(step, job);
    job.wait = decodeImage(step, file, job);
  }

  async function decodeImage(step, file, job) {
    const candidate = new Image();
    const url = URL.createObjectURL(file);
    try {
      candidate.src = url;
      await candidate.decode();
      if (!draft.steps.includes(step) || pendingImages.get(step) !== job) return;
      if (step.annotations.length && !window.confirm("换图会清除本图标注，继续换图？")) return;
      step.image = file;
      step.annotations = [];
      changed();
      if (active === step.id) renderWorkspace();
      releaseUnusedImages();
      status("已添加截图。保存草稿可下次继续编辑。");
    } catch {
      if (pendingImages.get(step) === job) status("无法读取这张截图，请改用 PNG 或 JPEG。", true);
    } finally {
      if (pendingImages.get(step) === job) pendingImages.delete(step);
      URL.revokeObjectURL(url);
    }
  }

  async function finishImages() {
    while (pendingImages.size) {
      await Promise.all([...pendingImages.values()].map(job => job.wait));
    }
  }

  function imageEditor(step) {
    const drop = element("div", "", "delivery-drop");
    drop.id = "delivery-drop";
    drop.append(element("strong", "流程截图"));
    const input = element("input");
    input.type = "file";
    input.id = "delivery-image";
    input.accept = "image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/tiff,image/heic,image/heif";
    input.hidden = true;
    input.addEventListener("change", () => {
      if (input.files[0]) useImage(step, input.files[0]);
    });
    const controls = element("div", "", "delivery-actions");
    controls.append(button(step.image ? "替换截图" : "选择截图", () => input.click()));
    if (step.image) {
      drop.append(annotations.editor(urlFor(step.image), step, changed));
      controls.append(button("移除截图", () => {
        if (step.annotations.length && !window.confirm("移除这张截图和图上的标注？")) return;
        pendingImages.delete(step);
        step.image = null;
        step.annotations = [];
        changed();
        renderWorkspace();
        releaseUnusedImages();
      }));
    } else {
      drop.append(element("p", "在此粘贴剪贴板截图、拖入图片或选择本地文件。", "delivery-note"));
    }
    drop.append(input, controls);
    drop.addEventListener("dragover", event => { event.preventDefault(); drop.dataset.drag = "true"; });
    drop.addEventListener("dragleave", event => {
      if (!drop.contains(event.relatedTarget)) delete drop.dataset.drag;
    });
    drop.addEventListener("drop", event => {
      event.preventDefault();
      delete drop.dataset.drag;
      useImage(step, event.dataTransfer.files[0]);
    });
    return drop;
  }

  function renderStepEditor(step) {
    const index = draft.steps.indexOf(step);
    const header = element("div", "", "delivery-step-head");
    const actions = element("div", "", "delivery-actions");
    function move(direction) {
      const other = index + direction;
      [draft.steps[index], draft.steps[other]] = [draft.steps[other], draft.steps[index]];
      changed();
      showEditor();
    }
    actions.append(button("上移", () => move(-1), index === 0),
      button("下移", () => move(1), index === draft.steps.length - 1),
      button("删除图文卡", () => {
        if (!window.confirm("删除这张图文卡？")) return;
        pendingImages.delete(step);
        draft.steps.splice(index, 1);
        active = draft.steps[Math.min(index, draft.steps.length - 1)]?.id || "cover";
        changed();
        showEditor();
        releaseUnusedImages();
      }));
    header.append(element("h2", "图文卡"), actions);
    const title = element("div", "", "delivery-fields");
    editable(title, step, "title", "步骤名称", 54, { wide: true });
    const fields = element("div", "", "delivery-fields");
    for (const [name, label] of notes) editable(fields, step, name, label, 180, { wide: true, multiline: true });
    workspace.append(header, title, imageEditor(step), fields);
  }

  function renderWorkspace() {
    workspace.replaceChildren();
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

  function coverContent() {
    const body = element("div");
    body.append(definitionList(metadata.map(([name, label]) => [label, draft[name]]), "delivery-cover-fields"));
    if (draft.scope.trim()) body.append(definitionList([["交付范围", draft.scope]], "delivery-blocks"));
    return body;
  }

  function stepContent(step) {
    const body = element("div");
    if (step.image) {
      body.append(annotations.figure(urlFor(step.image), (step.title.trim() || "该步骤") + "的流程截图", step.annotations));
    } else {
      body.append(element("p", "流程截图待补充", "delivery-image-missing"));
    }
    body.append(definitionList(notes.map(([name, label]) => [label, step[name]]), "delivery-blocks"));
    return body;
  }

  function renderDocument() {
    if (!printDirty) return;
    const pages = [
      { title: "项目交付与操作说明", body: coverContent() },
      ...draft.steps.map((step, index) => ({ title: outlineLabel(step, index), body: stepContent(step) })),
      ...checks.pages(draft.acceptance),
    ];
    const projectTitle = draft.project.trim() || "VM 项目交付";
    const banner = documentIssues().length ? projectTitle + " · 待补充稿" : projectTitle;
    preview.replaceChildren(...pages.map((page, index) => {
      const sheet = element("article", "", "delivery-sheet");
      sheet.append(element("p", banner, "delivery-headband"),
        element("h2", page.title), page.body,
        element("p", [draft.station.trim(), draft.version.trim(), `第 ${index + 1} 页 / 共 ${pages.length} 页`].filter(Boolean).join(" · "), "delivery-doc-footer"));
      return sheet;
    }));
    printDirty = false;
  }

  function togglePreview() {
    previewing = !previewing;
    if (previewing) renderDocument();
    preview.hidden = !previewing;
    editor.hidden = previewing;
    const control = $("#toggle-preview");
    control.textContent = previewing ? "返回编辑" : "预览文档";
    control.setAttribute("aria-pressed", String(previewing));
  }

  async function printDocument() {
    if (printing) return;
    printing = true;
    const control = $("#print-delivery");
    control.disabled = true;
    try {
      await finishImages();
      renderDocument();
      await Promise.all([...preview.querySelectorAll("img")].map(image => image.decode()));
      document.title = (draft.project.trim() || "VM 项目") + " - 交付文档";
      window.print();
    } catch {
      status("有截图尚未加载，请核对预览后重试。", true);
    } finally {
      printing = false;
      control.disabled = false;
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
      if (!step.image) issues.push([step.id, prefix + " · 待添加截图", "#delivery-drop button"]);
      for (const [field, label] of notes) {
        if (!step[field].trim()) issues.push([step.id, prefix + " · 待填写「" + label + "」", `[name="${field}"]`]);
      }
      const unexplained = step.annotations.findIndex(mark => !mark.note.trim());
      if (unexplained !== -1) {
        issues.push([step.id, prefix + " · 有标注待写说明", `.delivery-mark-entry:nth-child(${unexplained + 1}) input`]);
      }
    });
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
    workspace.append(element("h2", "导出检查"),
      element("p", issues.length ? `有 ${issues.length} 项待补充。点任一项可返回编辑，也可以先导出待补充稿。用于培训的文档可保留验收待填。` :
        "项目资料、图文说明和验收记录均已填写。可预览并核对内容。", "delivery-note"));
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
      status("已打开项目包副本。点保存草稿可保留在当前浏览器。");
    } catch (error) {
      status(error.message || "无法打开项目包。", true);
    } finally {
      setPackageBusy(false);
    }
  }

  $("#save-draft").addEventListener("click", saveDraft);
  $("#open-draft").addEventListener("click", () => {
    const target = saved.find(item => item.id === picker.value);
    if (target && (target.id !== draft.id || edits === lastSave)) switchDraft(target);
  });
  $("#new-draft").addEventListener("click", () => switchDraft(newDraft()));
  $("#toggle-preview").addEventListener("click", togglePreview);
  $("#print-delivery").addEventListener("click", requestExport);
  $("#export-project").addEventListener("click", exportPackage);
  $("#import-project").addEventListener("click", () => $("#project-package-input").click());
  $("#project-package-input").addEventListener("change", event => {
    const file = event.target.files[0];
    event.target.value = "";
    importPackage(file);
  });
  $("#delivery-outline").addEventListener("click", event => {
    const section = event.target.closest("[data-section]");
    if (!section) return;
    active = section.dataset.section;
    showEditor();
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
    const additional = caseOutline.map(title => newStep(title));
    draft.steps.push(...additional);
    active = additional[0].id;
    changed();
    showEditor();
  });
  document.addEventListener("paste", event => {
    if (previewing) return;
    const step = draft.steps.find(entry => entry.id === active);
    const image = [...event.clipboardData.items].find(item => item.kind === "file" && item.type.startsWith("image/"));
    if (!step || !image) return;
    event.preventDefault();
    useImage(step, image.getAsFile());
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
  window.addEventListener("beforeunload", event => {
    if (edits === lastSave && !pendingImages.size) return;
    event.preventDefault();
    event.returnValue = "";
  });

  showEditor();
  storage.list().then(items => {
    saved = items;
    if (items.length && !edits && !draft.revision && !busy && !previewing) selectDraft(items[0]);
    else showDraftOptions();
  }).catch(() => status("浏览器存储暂不可用。仍可编辑并导出 PDF。", true));
  if (new URLSearchParams(location.search).get("accept") === "1") {
    transfer = checks.readTransfer();
    $("#accept-transfer").hidden = false;
    if (!transfer) {
      $("#accept-transfer-text").textContent = "本标签页没有收到验收记录，可打开工位验收表重新带入。";
      $("#apply-transfer").hidden = true;
    }
  }
})();
