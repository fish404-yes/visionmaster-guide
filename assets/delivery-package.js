(() => {
  "use strict";

  const format = "visionmaster-delivery-project";
  const schemaVersion = 1;
  const maxBytes = 96 * 1024 * 1024;
  const imageType = /^image\/(png|jpeg|webp|gif|bmp|x-ms-bmp|avif|tiff|heic|heif)$/i;
  const annotationKinds = ["pin", "arrow", "rect"];
  const outcomes = ["pending", "ok", "rework", "na"];
  const pointKeys = ["x1", "y1", "x2", "y2"];
  const projectFields = { project: 60, station: 46, solution: 60, version: 40, scope: 260 };
  const stepFields = { title: 54, purpose: 180, success: 180, failure: 180 };
  const guideFields = ["start", "check", "alarm"];

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function copyText(record, fields, message) {
    if (!isRecord(record)) throw new Error(message);
    const entries = Object.entries(fields);
    if (!entries.every(([key, max]) => typeof record[key] === "string" && record[key].length <= max)) {
      throw new Error(message);
    }
    return Object.fromEntries(entries.map(([key]) => [key, record[key]]));
  }

  function acceptanceOf(record) {
    const message = "项目包里的验收记录格式有误。";
    copyText(record, { project: 46, station: 46, version: 26, date: 10 }, message);
    copyText(record.tolerances, { x: 32, y: 32, r: 32 }, message);
    if (!Array.isArray(record.rows)) throw new Error(message);
    for (const row of record.rows) {
      copyText(row, { item: 36, criterion: 100, measured: 90, outcome: 7 }, message);
      if (!outcomes.includes(row.outcome)) throw new Error(message);
    }
    const result = window.VM_DELIVERY_ACCEPTANCE.normalize(record);
    if (record.review !== null && !result.review) throw new Error("项目包里的复算附页格式有误。");
    return result;
  }

  function annotationsOf(annotations, label, image) {
    if (annotations === undefined) return [];
    const message = `${label}的标注数据有误。`;
    if (!Array.isArray(annotations) || annotations.length > 6 || (annotations.length && !image)) {
      throw new Error(message);
    }
    return annotations.map(mark => {
      const { note } = copyText(mark, { note: 42 }, message);
      if (!annotationKinds.includes(mark.kind) ||
        !pointKeys.every(key => Number.isFinite(mark[key]) && mark[key] >= 0 && mark[key] <= 1)) {
        throw new Error(message);
      }
      const points = Object.fromEntries(pointKeys.map(key => [key, mark[key]]));
      return { kind: mark.kind, ...points, note };
    });
  }

  function fileTooLarge() {
    return new Error("项目包超过 96 MiB。可换用更小的截图后重试。");
  }

  function stepText(step, label) {
    const limits = { ...stepFields };
    for (const name of ["purposeTitle", "successTitle", "failureTitle"]) {
      if (step?.[name] !== undefined) limits[name] = 24;
    }
    const fields = copyText(step, limits, `${label}的说明格式有误。`);
    if (step.trainingFullPage !== undefined && typeof step.trainingFullPage !== "boolean") {
      throw new Error(`${label}的版式设置有误。`);
    }
    return { ...fields, ...captureNoteOf(step, label), trainingFullPage: step.trainingFullPage };
  }

  function captureNoteOf(picture, label) {
    return picture.captureNote === undefined ? {} :
      copyText(picture, { captureNote: 180 }, `${label}的随手记格式有误。`);
  }

  async function convertComparison(comparison, label, convertImage) {
    if (comparison === undefined) return undefined;
    if (!isRecord(comparison) || typeof comparison.enabled !== "boolean") {
      throw new Error(`${label}的对照设置有误。`);
    }
    const picture = label + "的异常画面";
    const annotations = annotationsOf(comparison.annotations, picture, comparison.image);
    const image = await convertImage(comparison.image, picture);
    const copy = copyText({ signal: "", recovery: "", ...comparison }, { signal: 100, recovery: 120 }, `${label}的异常处理说明有误。`);
    return { enabled: comparison.enabled, image, annotations, ...captureNoteOf(comparison, picture), ...copy };
  }

  function toBase64(image, label) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      const failed = () => reject(new Error(`${label}的截图无法读取。`));
      reader.onerror = failed;
      reader.onabort = failed;
      reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
      reader.readAsDataURL(image);
    });
  }

  async function packImage(image, label) {
    if (!image) return null;
    if (!(image instanceof Blob) || !image.size || !imageType.test(image.type)) {
      throw new Error(`${label}的截图无法导出。`);
    }
    return { type: image.type, base64: await toBase64(image, label) };
  }

  async function decodeImage(image, label) {
    if (image === null) return null;
    const malformed = `${label}的截图数据格式有误。`;
    if (!isRecord(image) || typeof image.type !== "string" || !imageType.test(image.type) ||
      typeof image.base64 !== "string" || !image.base64 || image.base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(image.base64)) {
      throw new Error(malformed);
    }

    let binary;
    try {
      binary = atob(image.base64);
    } catch {
      throw new Error(malformed);
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const blob = new Blob([bytes], { type: image.type });
    const candidate = new Image();
    const url = URL.createObjectURL(blob);
    try {
      candidate.src = url;
      await candidate.decode();
      return blob;
    } catch {
      throw new Error(`${label}的截图已损坏，或当前浏览器无法打开。`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function unpackGuide(guide, steps) {
    if (guide === undefined) return undefined;
    if (!isRecord(guide) || typeof guide.enabled !== "boolean") {
      throw new Error("项目包里的首页阅读指引格式有误。");
    }
    const targets = {};
    for (const field of guideFields) {
      const index = guide[field];
      if (index !== null && (!Number.isInteger(index) || !steps[index])) {
        throw new Error("项目包里的阅读指引引用了缺失的图文卡。");
      }
      targets[field] = index === null ? "" : steps[index].id;
    }
    return { enabled: guide.enabled, ...targets };
  }

  function packGuide(guide, steps) {
    if (!guide) return undefined;
    const targets = Object.fromEntries(guideFields.map(field => {
      const index = steps.findIndex(step => step.id === guide[field]);
      return [field, index === -1 ? null : index];
    }));
    return { enabled: guide.enabled, ...targets };
  }

  async function unpackCover(cover, steps) {
    if (cover === undefined) return undefined;
    const message = "项目包里的封面主图设置有误。";
    if (!isRecord(cover)) throw new Error(message);
    const source = cover.source;
    const image = await decodeImage(cover.image, "封面主图");
    if (source === "photo" && image) return { source, image };
    if (source === null) return { source: "", image };
    if (!Number.isInteger(source) || !steps[source]) throw new Error(message);
    return { source: steps[source].id, image };
  }

  async function packCover(cover, steps) {
    if (!cover?.source && !cover?.image) return undefined;
    const image = await packImage(cover.image, "封面主图");
    const index = steps.findIndex(step => step.id === cover.source);
    const source = cover.source === "photo" && image ? "photo" : index < 0 ? null : index;
    return { source, image };
  }

  async function read(file) {
    if (!(file instanceof Blob) || file.size === 0) throw new Error("请选择有效的 VM 项目包。");
    if (file.size > maxBytes) throw fileTooLarge();

    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch {
      throw new Error("项目包内容无法读取，请检查文件后重试。");
    }
    if (!isRecord(payload) || payload.format !== format) throw new Error("请选择本工具导出的 VM 项目包。");
    if (payload.version !== schemaVersion) throw new Error("当前工具不支持这个项目包版本。");
    const body = payload.document;
    const project = copyText(body, projectFields, "项目包里的项目资料格式有误。");
    if (!Array.isArray(body.steps)) throw new Error("项目包里的图文卡列表格式有误。");
    const pending = body.captures === undefined ? [] : body.captures;
    if (!Array.isArray(pending)) throw new Error("项目包里的待整理截图列表格式有误。");
    const acceptance = acceptanceOf(body.acceptance);
    const steps = [];
    for (const [index, item] of body.steps.entries()) {
      const number = index + 1;
      const label = `第 ${number} 张图文卡`;
      const fields = stepText(item, label);
      const annotations = annotationsOf(item.annotations, label, item.image);
      const image = await decodeImage(item.image, label);
      const comparison = await convertComparison(item.comparison, label, decodeImage);
      steps.push({ id: crypto.randomUUID(), ...fields, image, annotations, comparison });
    }
    const captures = [];
    for (const [index, item] of pending.entries()) {
      const label = `第 ${index + 1} 张待整理截图`;
      const fields = copyText(item, { note: 180 }, `${label}的随手记格式有误。`);
      const image = await decodeImage(item.image, label);
      if (!image) throw new Error(`${label}缺少图片。`);
      captures.push({ id: crypto.randomUUID(), ...fields, image });
    }
    const cover = await unpackCover(body.cover, steps);
    return { ...project, steps, captures, acceptance, cover, guide: unpackGuide(body.guide, steps) };
  }

  function packageName(project) {
    const name = project.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().replace(/[. ]+$/, "");
    const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
    return `${reserved ? "_" : ""}${name || "VM交付文档"}.vm-project.json`;
  }

  async function download(draft) {
    const snapshot = structuredClone(draft);
    const project = copyText(snapshot, projectFields, "请检查项目资料后再导出项目包。");
    const acceptance = acceptanceOf(snapshot.acceptance);
    const pending = snapshot.captures ?? [];
    const images = [snapshot.cover?.image, ...snapshot.steps.flatMap(step => [step.image, step.comparison?.image]), ...pending.map(item => item.image)];
    const imageBytes = images.reduce((total, image) => total + 4 * Math.ceil((image?.size || 0) / 3), 0);
    if (imageBytes > maxBytes) throw fileTooLarge();

    const steps = [];
    for (const [index, step] of snapshot.steps.entries()) {
      const number = index + 1;
      const label = `第 ${number} 张图文卡`;
      const fields = stepText(step, label);
      const annotations = annotationsOf(step.annotations, label, step.image);
      const image = await packImage(step.image, label);
      const comparison = await convertComparison(step.comparison, label, packImage);
      steps.push({ ...fields, image, annotations, comparison });
    }
    const captures = [];
    for (const [index, item] of pending.entries()) {
      const label = `第 ${index + 1} 张待整理截图`;
      const fields = copyText(item, { note: 180 }, `${label}的随手记格式有误。`);
      const image = await packImage(item.image, label);
      if (!image) throw new Error(`${label}缺少图片。`);
      captures.push({ ...fields, image });
    }
    const guide = packGuide(snapshot.guide, snapshot.steps);
    const cover = await packCover(snapshot.cover, snapshot.steps);
    const data = { format, version: schemaVersion, document: { ...project, steps, captures, acceptance, guide, cover } };
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    if (blob.size > maxBytes) throw fileTooLarge();

    const filename = packageName(project.project);
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
  }

  window.VM_DELIVERY_PACKAGE = { download, read };
})();
