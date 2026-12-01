(() => {
  "use strict";

  const categories = {
    acquisition: { name: "图像采集", symbol: "▣", description: "图像源与本地、相机取图" },
    locate: { name: "定位与跟随", symbol: "⌖", description: "匹配特征、圆心与 ROI 跟随" },
    measure: { name: "测量与检测", symbol: "∠", description: "点线关系、尺寸与胶路缺陷" },
    calibrate: { name: "标定与转换", symbol: "XY", description: "通过标定换算像素与物理坐标" },
    logic: { name: "计算与分支", symbol: "ƒ", description: "变量计算、示教和生产分流" },
    communication: { name: "通信与数据", symbol: "⇄", description: "接收触发、解析与发送结果" },
  };
  const operators = window.VM_OPERATORS;
  const cases = window.VM_CASES;
  const byOperator = new Map(operators.map(operator => [operator.id, operator]));
  const byCase = new Map(cases.map(lesson => [lesson.id, lesson]));
  const manualUrl = "https://pinfo.hikrobotics.com/hkws/unzip/20260602153721_99404_doc/index.html?guid=GUID-7A3742E9-2D93-4577-AB78-3F4F1DD37585.html";
  const escape = value => String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const $ = selector => document.querySelector(selector);
  const operatorUrl = id => "operator.html?id=" + encodeURIComponent(id);
  const caseUrl = id => "case.html?id=" + encodeURIComponent(id);

  function listUrl(category, query = "") {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (query) params.set("q", query);
    return params.size ? "operators.html?" + params : "operators.html";
  }

  function caseCard(lesson) {
    return `<a class="case-card" href="${caseUrl(lesson.id)}">
      <img class="case-cover" src="${escape(lesson.cover)}" width="720" height="360" loading="lazy" alt="${escape(lesson.coverAlt)}">
      <div class="case-card-body">
        <span class="case-label">${escape(lesson.category)}</span>
        <h3>${escape(lesson.title)}</h3>
        <p>${escape(lesson.excerpt)}</p>
        <span class="text-action">查看流程 <span aria-hidden="true">→</span></span>
      </div>
    </a>`;
  }

  function renderHome() {
    $("#home-categories").innerHTML = Object.entries(categories).map(([id, item]) =>
      `<a class="category-card" href="${listUrl(id)}">
        <span class="category-icon" aria-hidden="true">${escape(item.symbol)}</span>
        <div><h3>${escape(item.name)}</h3><p>${escape(item.description)}</p></div>
      </a>`
    ).join("");
    $("#home-cases").innerHTML = cases.map(caseCard).join("");
  }

  function operatorCard(operator) {
    return `<a class="operator-card" href="${operatorUrl(operator.id)}">
      <span>${escape(categories[operator.category].name)}</span>
      <h3>${escape(operator.name)}</h3>
      <p>${escape(operator.summary)}</p>
    </a>`;
  }

  function caseMatch(lesson) {
    return `<a class="case-match" href="${caseUrl(lesson.id)}">
      <img src="${escape(lesson.cover)}" width="720" height="360" alt="">
      <div><h3>${escape(lesson.title)}</h3><p>${escape(lesson.excerpt)}</p></div>
      <span aria-hidden="true">→</span>
    </a>`;
  }

  function renderLibrary() {
    const form = $("#operator-search-form");
    const input = $("#operator-search");
    const results = $("#operator-results");
    const resultsTitle = $("#operator-results-title");
    const caseMatches = $("#case-matches");
    const caseResults = $("#case-results");
    const filters = $("#category-filters");
    const resultCount = $("#operator-result-count");
    const find = window.VM_SEARCH.create(operators, cases, categories);
    let category = "";

    function update() {
      const query = input.value.trim();
      const found = find(query, category);
      filters.innerHTML = [["", { name: "全部算子" }], ...Object.entries(categories)].map(([id, item]) => {
        const count = id ? operators.filter(operator => operator.category === id).length : operators.length;
        return `<a href="${escape(listUrl(id, query))}"${category === id ? ' aria-current="page"' : ""}>
          ${escape(item.name)} <span>${count}</span>
        </a>`;
      }).join("");
      const scope = category ? categories[category].name + " · " : "";
      const caseCount = found.active ? " · " + found.cases.length + " 个案例" : "";
      resultCount.textContent = scope + found.operators.length + " 个算子" + caseCount;
      caseMatches.hidden = found.cases.length === 0;
      caseResults.innerHTML = found.cases.map(caseMatch).join("");
      resultsTitle.hidden = !found.active || found.operators.length === 0;
      if (found.operators.length || found.cases.length) {
        results.innerHTML = found.operators.map(operatorCard).join("");
      } else {
        results.innerHTML = `<div class="state-message"><strong>没有找到匹配内容</strong>
          <p>试试短一点的词，如“双 Mark”或“断胶”，也可以查看<a href="operators.html">全部算子</a>。</p></div>`;
      }
    }

    function readUrl() {
      const params = new URLSearchParams(location.search);
      const selected = params.get("category");
      category = Object.hasOwn(categories, selected) ? selected : "";
      input.value = params.get("q") || "";
      update();
    }

    function applyQuery(event) {
      if (event.isComposing) return;
      event.preventDefault();
      if (location.protocol !== "file:") history.replaceState(null, "", listUrl(category, input.value.trim()));
      update();
    }

    input.addEventListener("input", applyQuery);
    input.addEventListener("compositionend", applyQuery);
    form.addEventListener("submit", applyQuery);
    window.addEventListener("popstate", readUrl);
    readUrl();
  }

  function breadcrumb(listName, listHref, name) {
    return `<nav class="breadcrumb" aria-label="当前位置">
      <a href="./">首页</a><span aria-hidden="true">/</span>
      <a href="${listHref}">${listName}</a><span aria-hidden="true">/</span>
      <span aria-current="page">${escape(name)}</span>
    </nav>`;
  }

  function banner(label, title, description) {
    return `<div class="detail-banner"><p class="eyebrow">${escape(label)}</p>
      <h1>${escape(title)}</h1><p>${escape(description)}</p></div>`;
  }

  function article(sections) {
    const toc = sections.map(section => `<a href="#${section.id}">${escape(section.title)}</a>`).join("");
    const body = sections.map(section =>
      `<section class="article-section" id="${section.id}" aria-labelledby="${section.id}-title">
        <h2 id="${section.id}-title">${escape(section.title)}</h2>
        ${section.html}${section.exercise ? `<div data-exercise="${section.exercise}"></div>` : ""}
      </section>`
    ).join("");
    return `<div class="article-layout">
      <div class="article-body">${body}</div>
      <aside class="article-toc"><h2>本页导航</h2><nav aria-label="本页导航">${toc}</nav></aside>
    </div>`;
  }

  function notFound(container, kind, url) {
    container.innerHTML = `<div class="state-message"><h1>找不到这个${kind}</h1>
      <p>可以从<a href="${url}">${kind}列表</a>重新进入。</p></div>`;
  }

  function definitionList(pairs) {
    return `<dl class="pair-list">${pairs.map(([name, value]) =>
      `<div><dt>${escape(name)}</dt><dd>${escape(value)}</dd></div>`
    ).join("")}</dl>`;
  }

  function connectionGuide(operator) {
    return `<section class="article-section operator-wiring" aria-labelledby="wiring-title">
      <div class="wiring-heading"><h2 id="wiring-title">接线速查</h2><a class="text-action" href="#connect">查看接线步骤</a></div>
      <div class="operator-ports">
        <div id="inputs"><h3>上游输入</h3>${definitionList(operator.inputs)}</div>
        <div id="outputs"><h3>下游输出</h3>${definitionList(operator.outputs)}</div>
      </div>
    </section>`;
  }

  function related(items, makeUrl) {
    return `<div class="related-links">${items.map(item =>
      `<a class="button" href="${makeUrl(item.id)}">${escape(item.title || item.name)}</a>`
    ).join("")}</div>`;
  }

  function renderOperator(id) {
    const container = $("#operator-detail");
    const operator = byOperator.get(id);
    if (!operator) {
      notFound(container, "算子", "operators.html");
      return;
    }
    document.title = operator.name + " · VisionMaster 算子手册";
    const lessons = operator.cases.map(key => byCase.get(key));
    const sections = [
      { id: "connect", title: "接线与调试步骤", html: `<ol>${operator.steps.map(step => `<li>${escape(step)}</li>`).join("")}</ol>` },
      { id: "settings", title: "常用参数", html: definitionList(operator.parameters) },
      { id: "diagnostics", title: "异常怎么排查", html: definitionList(operator.diagnostics) },
    ];
    if (lessons.length) sections.push({ id: "related", title: "动手案例", html: related(lessons, caseUrl) });
    sections.push({
      id: "source",
      title: "参考资料",
      html: `<p class="source-note">VisionMaster 4.4.3 用户手册 ${escape(operator.manual)}。
        <a href="${manualUrl}">海康机器人在线手册</a></p>`,
    });
    container.innerHTML = breadcrumb("算子手册", "operators.html", operator.name) +
      banner(categories[operator.category].name, operator.name, operator.summary) + connectionGuide(operator) + article(sections);
  }

  function workflow(steps) {
    return `<div class="flow">${steps.map(step => `<div class="flow-step">
      <span>${escape(step.label)}</span>
      ${step.nodes.map(([name, info, id]) => `<div class="flow-node">
        ${id ? `<a href="${operatorUrl(id)}">${escape(name)}</a>` : `<strong>${escape(name)}</strong>`}
        <small>${escape(info)}</small>
      </div>`).join("")}</div>`).join("")}</div>`;
  }

  function renderCase(id) {
    const container = $("#case-detail");
    const lesson = byCase.get(id);
    if (!lesson) {
      notFound(container, "案例", "cases.html");
      return;
    }
    document.title = lesson.title + " · VisionMaster 实操案例";
    const sections = [
      { id: "flow", title: "流程怎么走", html: workflow(lesson.flow) },
      ...lesson.sections,
      { id: "related", title: "相关算子", html: related(lesson.operators.map(key => byOperator.get(key)), operatorUrl) },
    ];
    container.innerHTML = breadcrumb("实操案例", "cases.html", lesson.title) +
      banner(lesson.category, lesson.title, lesson.excerpt) + article(sections);
    container.querySelectorAll("[data-exercise]").forEach(host => window.VM_EXERCISES[host.dataset.exercise](host));
  }

  const id = new URLSearchParams(location.search).get("id");
  switch (document.body.dataset.page) {
    case "home": renderHome(); break;
    case "operators": renderLibrary(); break;
    case "operator": renderOperator(id); break;
    case "cases": $("#all-cases").innerHTML = cases.map(caseCard).join(""); break;
    case "case": renderCase(id); break;
  }
})();
