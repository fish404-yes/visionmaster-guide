(() => {
  "use strict";

  const questions = [
    ["start", "怎么开始"],
    ["check", "正常时看哪里"],
    ["alarm", "报警后怎么处理"],
  ];
  const coverEntries = 14;

  function emptyGuide() {
    return { enabled: false, start: "", check: "", alarm: "" };
  }

  function element(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  const readable = text => text.trim().replace(/\s+/g, " ");

  function guideEditor(guide, steps, onChange) {
    const controls = element("div", "", "delivery-guide-controls");
    const label = element("label", "", "delivery-batch-option");
    const toggle = element("input");
    toggle.type = "checkbox";
    toggle.checked = guide.enabled;
    label.append(toggle, " 在首页显示阅读指引");

    const targets = element("div", "", "delivery-guide-targets");
    targets.hidden = !guide.enabled;
    for (const [field, question] of questions) {
      const row = element("label", question);
      const select = element("select");
      select.name = "guide-" + field;
      select.add(new Option("选择图文卡", ""));
      for (const [index, step] of steps.entries()) {
        const title = readable(step.title) || "未命名图文卡";
        select.add(new Option(`${index + 1}. ${title}`, step.id));
      }
      select.value = steps.some(step => step.id === guide[field]) ? guide[field] : "";
      select.addEventListener("change", () => {
        guide[field] = select.value;
        onChange();
      });
      row.append(select);
      targets.append(row);
    }
    toggle.addEventListener("change", () => {
      guide.enabled = toggle.checked;
      targets.hidden = !toggle.checked;
      onChange();
    });
    controls.append(label, targets);
    return controls;
  }

  function readingIndex(guide, layout, interactive) {
    if (!guide.enabled) return null;
    const links = questions.flatMap(([field, question]) => {
      const location = layout.locations.get(guide[field]);
      return location ? [[question, location]] : [];
    });
    if (layout.acceptanceLocation) links.push(["验收记录", layout.acceptanceLocation]);
    if (!links.length) return null;

    const section = element("section", "", "delivery-cover-index");
    const list = element("ul", "", "delivery-guide-links");
    for (const [question, location] of links) {
      const item = element("li");
      const entry = chapterLink(location, interactive, "delivery-guide-link");
      entry.append(element("strong", question), element("span", location.title, "delivery-guide-target"),
        element("span", `第 ${location.page} 页`, "delivery-guide-page"));
      item.append(entry);
      list.append(item);
    }
    section.append(element("h3", "快速查阅"), list);
    return section;
  }

  function chapterLink(location, interactive, className) {
    const link = element(interactive ? "a" : "span", "", className);
    if (interactive) link.href = "#" + location.anchor;
    link.title = location.title;
    return link;
  }

  function chapterIndex(layout, interactive, limit) {
    const locations = [...layout.locations.values()];
    if (layout.acceptanceLocation) locations.push(layout.acceptanceLocation);
    if (!locations.length) return null;

    const section = element("section", "", "delivery-cover-contents");
    const list = element("ul", "", "delivery-contents-list");
    for (const location of locations.slice(0, limit)) {
      const item = element("li");
      const link = chapterLink(location, interactive, "delivery-contents-link");
      link.setAttribute("aria-label", `${location.title}，第 ${location.page} 页`);
      link.append(element("span", location.title, "delivery-contents-title"),
        element("span", String(location.page), "delivery-contents-page"));
      item.append(link);
      list.append(item);
    }
    section.append(element("h3", "文档目录"), list);
    const next = locations[limit];
    if (next) {
      const more = chapterLink(next, interactive, "delivery-contents-more");
      more.textContent = `其余 ${locations.length - limit} 项从第 ${next.page} 页起`;
      section.append(more);
    }
    return section;
  }

  function coverMetadata(draft) {
    const list = element("dl", "", "delivery-cover-metadata");
    for (const [key, value] of [
      ["项目", draft.project], ["版本", draft.version], ["VM 方案", draft.solution],
    ]) {
      const item = element("div");
      item.append(element("dt", key), element("dd", readable(value) || "待填写"));
      list.append(item);
    }
    return list;
  }

  function paper(draft, layout, { mode, incomplete, miniature = false, photo = null }) {
    const sheet = element("article", "", "delivery-sheet delivery-cover-sheet");
    const hero = element("header", "", "delivery-cover-hero");
    const identity = element("p", mode, "delivery-cover-identity");
    if (incomplete) identity.append(" · ", element("span", "待补充稿", "delivery-cover-draft"));
    hero.append(identity, element("p", readable(draft.station) || "工位待填写", "delivery-cover-name"),
      element("h2", layout.training ? "客户培训手册" : "视觉操作与验收说明"));
    sheet.append(hero);
    if (photo) {
      sheet.classList.add("has-cover-photo");
      const figure = element("figure", "", photo.isPhoto ? "delivery-cover-photo" : "delivery-cover-photo is-screenshot");
      const image = element("img");
      image.src = photo.url;
      image.alt = photo.label;
      figure.append(image, element("figcaption", photo.label));
      sheet.append(figure);
    }
    sheet.append(coverMetadata(draft));
    if (draft.scope.trim()) {
      const scope = element("section", "", "delivery-cover-scope");
      scope.append(element("h3", "交付范围"), element("p", readable(draft.scope)));
      sheet.append(scope);
    }
    const index = readingIndex(draft.guide, layout, !miniature);
    if (index) sheet.append(index);
    const coverLength = [draft.project, draft.station, draft.version, draft.solution, draft.scope].reduce((sum, value) => sum + value.trim().length, 0);
    const chapters = chapterIndex(layout, !miniature, photo && coverLength > 250 ? 8 : coverEntries);
    if (chapters) sheet.append(chapters);
    sheet.append(element("p", `第 1 页 / 共 ${layout.count} 页`, "delivery-doc-footer"));
    return sheet;
  }

  window.VM_DELIVERY_COVER = { emptyGuide, guideEditor, paper };
})();
