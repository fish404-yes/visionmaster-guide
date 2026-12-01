(() => {
  "use strict";

  // Use field phrases to connect a symptom to the modules and cases that actually cover it.
  const topics = [
    {
      pattern: /(?:双|两|两个|2个)mark|(?:双点|两点)(?:定位|抓取)|托盘(?:定位|位姿)|(?:分两次|两次拍|两次曝光|两拍|两张(?:图|照片)|分开拍|分别拍|各拍一张).*(?:mark|托盘|基准点|拍照位|串轮)|(?:mark|托盘).*(?:两拍|分两次|分开拍|两张(?:图|照片)|各拍一张)|缺(?:失)?b点|标准中点|示教基准/u,
      operators: ["point-to-point", "calib-transform", "circle", "calculator", "script"],
      cases: ["dual-mark"],
    },
    {
      pattern: /断胶|缺胶|胶路|胶宽|胶线.*(?:断|细|窄|偏|弯)|点胶.*(?:检测|缺陷|怎么查)/u,
      operators: ["edge-pair-defect", "position-correction", "caliper"],
      cases: ["glue-tracking"],
    },
    {
      pattern: /圆点计数|数(?:一数|一下)?圆点|(?:几个|多少个)黑点|黑点.*(?:统计|计数|数量)|连通域.*计数/u,
      operators: ["blob", "image-source"],
      cases: ["blob-count"],
    },
    {
      pattern: /(?:两点|双点).*(?:中点|角度)|角(?:度|差).*(?:180|反了)|(?:180|179).*(?:角度|角差)|ab(?:的)?方向|pf(?:公式|怎么|为什么)/u,
      operators: ["point-to-point", "calculator", "calib-transform"],
      cases: ["dual-mark"],
    },
    {
      pattern: /roi.*(?:跟随|跟着|跑偏)|(?:跟随|跟着).*roi|工件.*(?:平移|旋转).*roi/u,
      operators: ["position-correction", "fast-match"],
      cases: ["glue-tracking"],
    },
    {
      pattern: /(?:像素|图像坐标).*(?:转|换算|映射|变成).*(?:毫米|基座|机械|物理|机器人)|手眼标定|标定.*(?:九点|9点)/u,
      operators: ["calib-transform", "n-point", "translation-rotation"],
      cases: ["dual-mark"],
    },
    {
      pattern: /(?:机器人|机械手|plc).*(?:收发|通讯|通信|发坐标|发数据)|(?:tcp|socket).*(?:协议|报文|收发)/u,
      operators: ["receive-data", "protocol-parser", "format", "send-data"],
      cases: [],
    },
  ];

  function compact(value) {
    return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  }

  function topicScore(matchedTopics, kind, id) {
    return Math.max(0, ...matchedTopics.map(topic => {
      const index = topic[kind].indexOf(id);
      return index < 0 ? 0 : 66 - index * 6;
    }));
  }

  function rank(items, parts, key, matchedTopics, kind) {
    return items.map(item => {
      const { name, keywords, text } = item;
      const contentScore = name === key ? 100
        : keywords.includes(key) ? 85
        : name.includes(key) ? 78
        : name.length >= 3 && key.includes(name) ? 72
        : parts.every(part => text.includes(part)) ? 30
        : 0;
      return { entry: item.entry, score: Math.max(contentScore, topicScore(matchedTopics, kind, item.entry.id)) };
    }).filter(item => item.score > 0)
      .sort((left, right) => right.score - left.score)
      .map(item => item.entry);
  }

  function create(operators, cases, categories) {
    const operatorIndex = operators.map(operator => ({
      entry: operator,
      name: compact(operator.name),
      keywords: operator.tags.map(compact),
      text: compact([
        operator.name, operator.summary, categories[operator.category].name,
        ...operator.inputs.flat(), ...operator.parameters.flat(), ...operator.outputs.flat(),
        ...operator.diagnostics.flat(), ...operator.tags, ...operator.steps,
      ].join(" ")),
    }));
    const operatorMap = new Map(operators.map(operator => [operator.id, operator]));
    const caseIndex = cases.map(lesson => ({
      entry: lesson,
      name: compact(lesson.title),
      keywords: (lesson.keywords || []).map(compact),
      text: compact([
        lesson.title, lesson.category, lesson.excerpt, ...(lesson.keywords || []),
        ...lesson.operators.map(id => operatorMap.get(id).name),
      ].join(" ")),
    }));

    return (query, category) => {
      const key = compact(query);
      const scopedOperators = operatorIndex.filter(item => !category || item.entry.category === category);
      if (!key) return { active: false, operators: scopedOperators.map(item => item.entry), cases: [] };

      const parts = query.split(/[\s,，、]+/u).map(compact).filter(Boolean);
      const matchedTopics = topics.filter(topic => topic.pattern.test(key));
      const scopedCases = caseIndex.filter(item =>
        !category || item.entry.operators.some(id => operatorMap.get(id).category === category)
      );
      return {
        active: true,
        operators: rank(scopedOperators, parts, key, matchedTopics, "operators"),
        cases: rank(scopedCases, parts, key, matchedTopics, "cases"),
      };
    };
  }

  window.VM_SEARCH = { create };
})();
