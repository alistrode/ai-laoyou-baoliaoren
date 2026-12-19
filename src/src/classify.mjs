import {
  AI_RELEVANCE,
  CATEGORIES,
  CONFIDENCE,
  ENTITY_RULES,
  FUNDING_RAISE_PATTERN,
  GOSSIP_KEYWORDS,
  LEAK_KEYWORDS,
  PROMO_PATTERNS,
  SENSITIVE_KEYWORDS,
  TAG_RULES,
  TECH_KEYWORDS,
} from "./config.mjs";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "spm_id_from",
  "from_spmid",
  "vd_source",
  "oc",
  "hl",
  "gl",
  "ceid",
  "ref",
  "ref_src",
  "ref_url",
  "share_source",
  "share_medium",
]);

export function canonicalUrl(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.hash = "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    let value = url.toString();
    value = value.replace(/\/$/, "");
    return value;
  } catch {
    return raw;
  }
}

export function shortHash(value) {
  let hash = 5381;
  const text = String(value ?? "");
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36).padStart(7, "0").slice(0, 9);
}

export function makeId(prefix, value) {
  return `${prefix}_${shortHash(value)}`;
}

export function isAIRelevant(text) {
  return AI_RELEVANCE.test(String(text ?? ""));
}

const LEAK_FALSE_POSITIVE =
  /(data leak|data leakage|leaked data|leaked records?|records? leaked|can leak|might leak|could leak|leak when|leaked at|data breach|breach|hacking|ransomware|phishing|password leak|credential leak|memory leak|logs are now on the list|曝光机|数据泄露|数据泄漏|信息泄露|隐私泄露|内存泄漏|内存泄露|窃取|窃密)/i;

/**
 * 返回 true 表示这条应该被丢弃：极端社会新闻、营销稿、客户故事等。
 */
export function shouldSkipItem(item) {
  const title = String(item?.title || "");
  const description = String(item?.description || item?.summary || "");
  const url = String(item?.url || "");
  if (SENSITIVE_KEYWORDS.test(`${title} ${description}`)) return true;
  if (PROMO_PATTERNS.some((pattern) => pattern.test(url) || pattern.test(title))) return true;
  return false;
}

export function countMatches(regex, text) {
  const global = new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : `${regex.flags}g`);
  let count = 0;
  let match;
  while ((match = global.exec(text)) && count < 12) {
    count += 1;
  }
  return count;
}

/**
 * 分类与标签只看标题 + 一份正文，并且把正文里重复出现的标题去掉，
 * 避免 Google News 这类“标题即描述”的条目把关键词重复计分。
 */
export function signalText(item) {
  const title = String(item?.title || "").trim();
  let body = String(item?.description || "").trim();
  if (!body) body = String(item?.summary || "").trim();
  if (title) body = body.split(title).join(" ");
  body = body.replace(/\s+/g, " ").trim();
  return `${title} ${body}`.trim();
}

export function classifyCategory(item) {
  const text = signalText(item);
  const title = String(item?.title || "");
  const body = text.startsWith(title) ? text.slice(title.length).trim() : text;
  // 标题权重更高：很多爆料标题里只有一两个风声词，正文却能堆出一堆技术词。
  const weighted = (regex) => countMatches(regex, title) * 2 + countMatches(regex, body);
  let leak = weighted(LEAK_KEYWORDS);
  const fundingRaise = FUNDING_RAISE_PATTERN.test(text);
  const gossip = weighted(GOSSIP_KEYWORDS) + (fundingRaise ? 2 : 0);
  const gossipInTitle = countMatches(GOSSIP_KEYWORDS, title) > 0 || FUNDING_RAISE_PATTERN.test(title);
  const tech = weighted(TECH_KEYWORDS);
  if (LEAK_FALSE_POSITIVE.test(text)) leak = 0;

  let category = "tech";
  if (item.sourceType === "official" || item.sourceType === "code") {
    // 官方博客优先按技术变化处理；只有强人事 / 资本信号才归入八卦。
    category = gossipInTitle && gossip >= 2 && gossip > tech + 1 ? "gossip" : "tech";
  } else if (leak >= 1 && leak > gossip && leak >= tech) {
    category = "leak";
  } else if (gossipInTitle && gossip >= 1 && gossip >= leak && gossip >= tech) {
    category = "gossip";
  } else if (leak >= 1 && leak >= tech) {
    category = "leak";
  } else {
    category = "tech";
  }

  if (item.sourceType === "community" && leak > 0 && category === "tech") {
    category = "leak";
  }

  return { category, scores: { leak, gossip, tech } };
}

export function extractTags(item) {
  const text = signalText(item);
  const tags = [];
  for (const rule of TAG_RULES) {
    if (rule.re.test(text) && !tags.includes(rule.label)) tags.push(rule.label);
  }
  if (!tags.length) tags.push(CATEGORIES[item.category]?.label || "行业动态");
  return tags.slice(0, 4);
}

export function extractEntities(item) {
  const text = signalText(item);
  const entities = [];
  for (const [label, regex] of ENTITY_RULES) {
    if (regex.test(text)) entities.push(label);
  }
  return entities.slice(0, 4);
}

export function confidenceFor(item, { official = false, distinctSources = 1 } = {}) {
  if (official || distinctSources >= 2) return CONFIDENCE.confirmed;
  if (item.category === "leak") return CONFIDENCE.rumor;
  if (item.sourceType === "official" || item.sourceType === "code") return CONFIDENCE.confirmed;
  return CONFIDENCE.reported;
}

export function cleanSummary(title, description, sourceName = "") {
  let text = String(description || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const normalizedTitle = title.replace(/\s+/g, " ").trim();
  if (text === normalizedTitle) return "";
  if (text.startsWith(normalizedTitle)) {
    text = text.slice(normalizedTitle.length).replace(/^[\s\-—–:：|]+/, "").trim();
  }
  if (sourceName && text === sourceName) return "";
  // Google News 的 description 经常只是标题 + 来源名的重复，没什么信息量。
  const compact = text.replace(/[\s\-—–:：|·]+/g, "");
  const compactTitle = normalizedTitle.replace(/[\s\-—–:：|·]+/g, "");
  if (!compact || compact === compactTitle || compact === compactTitle + sourceName.replace(/\s+/g, "")) return "";
  if (compact.length < 14) return "";
  return text.length > 180 ? `${text.slice(0, 178).trim()}…` : text;
}

export function analysisFor(item) {
  const tags = item.tags || [];
  const confidence = item.confidence || "reported";
  const variantSeed = parseInt(shortHash(item.id || item.title || "ly").slice(0, 6), 36);
  const pick = (variants) => variants[variantSeed % variants.length];
  const caveat =
    confidence === "rumor"
      ? pick([
          " 目前只见一处出处，先放在采访本上。",
          " 这一条还没有第二家对读，先看清信源再落笔。",
          " 出处目前只有一处，别让标题先替你下结论。",
        ])
      : confidence === "confirmed"
        ? pick([
            " 这条有官方发布或多源对读，信息底子相对扎实。",
            " 官方发布或多源对读已到位，但读原文时仍要分清事实与措辞。",
          ])
        : pick([
            " 原文已读，仍值得再找第二家独立来源对读。",
            " 这篇原文已读，接下来看谁跟进、谁反驳。",
          ]);

  const byTag = [
    [
      "推理部署",
      [
        "工程团队要盯的是显存、吞吐、延迟和升级路径，这些比发布会的形容词更能决定采用。",
        "部署侧先看显存、吞吐和升级路径；参数表再漂亮，也要落进机房。",
      ],
    ],
    [
      "开源权重",
      [
        "权重放出来不等于能便宜跑，量化、显存、许可证和工具链才是落地的四道门槛。",
        "开源不等于便宜：权重、量化与许可证，才是真正要过的门槛。",
      ],
    ],
    [
      "价格",
      [
        "价格一动，下游的毛利表就要重算；别只看 headline 折扣，还要看限速、上下文和缓存。",
        "降价是标价，限速、上下文与缓存才是账单；下游要重算毛利。",
      ],
    ],
    [
      "上下文",
      [
        "长上下文不是免费午餐，窗口拉大以后，缓存策略、检索质量和账单会一起变成问题。",
        "上下文再长，也要看检索质量与缓存成本；窗口不是免费的。",
      ],
    ],
    [
      "基准评测",
      [
        "跑分是入场券，不是判决书。看评测集、看口径、看有没有第三方复现。",
        "榜单只说明它参加了考试；评测集、口径和复现，才说明成绩算不算数。",
      ],
    ],
    [
      "Agent",
      [
        "Agent 的演示和上线之间隔着权限、回滚、可观测性和账单，关注真实工作流里的成功率。",
        "智能体的价值不在演示，而在权限、回滚、日志和账单；先看工作流成功率。",
      ],
    ],
    [
      "多模态",
      [
        "多模态最怕 demo 惊艳、生产翻车；要看一致性、时长、版权和每秒钟的推理成本。",
        "图像与视频的 demo 容易好看，生产要看的是一致性、版权和每秒推理成本。",
      ],
    ],
    [
      "模型发布",
      [
        "发布稿里的“最强”先打八折听，接下来 48 小时看真实跑分、价格表和开发者迁移成本。",
        "发布会上的形容词先放一边；48 小时内看跑分、价格和迁移成本。",
      ],
    ],
    [
      "融资",
      [
        "钱到了之后看烧在哪：算力、抢人还是买增长。融资从来不是终局，只是下一轮军备竞赛的弹药。",
        "融资只是把下一轮竞赛的弹药摆上桌；看它烧向算力、人才还是增长。",
      ],
    ],
    [
      "收购",
      [
        "收购案最值得看的不是价格，而是团队和产品线会不会被并掉，以及客户迁移到哪。",
        "收购不是终点：看团队去留、产品线合并和客户往哪里迁。",
      ],
    ],
    [
      "人事",
      [
        "人事变动很少是单点事件，看继任者、团队去向和下一款产品谁在负责，往往更准。",
        "换人只是结果；真正要看的是团队往哪走、下一款产品由谁负责。",
      ],
    ],
    [
      "诉讼监管",
      [
        "这类节点不直接改变技术能力，但会改变发布节奏、合规成本和谁先拿到市场窗口。",
        "监管与诉讼改写不了模型能力，却会改写发布节奏、合规成本和市场窗口。",
      ],
    ],
    [
      "芯片算力",
      [
        "算力故事最终会落到交期、价格、利用率和能耗上，别只盯着峰值参数。",
        "峰值参数只是开场；交期、价格、利用率和能耗才是算力的真账本。",
      ],
    ],
  ];

  const matchedRule = byTag.find(([tag]) => tags.includes(tag));
  let advice = matchedRule ? pick(matchedRule[1]) : "";
  if (!advice) {
    advice = pick(
      item.category === "leak"
        ? [
            "风起于青萍之末。此类消息最值钱的是时间差，最不值钱的是情绪；先看第二家如何落笔。",
            "料先记在采访本上。标题里的“据悉”“或将”都不是证据，等原文与第二家说法。",
            "一则风声，先看出处，再看时间差。谁先改口、谁补细节，往往比第一句更值钱。",
          ]
        : item.category === "gossip"
          ? [
              "人事与资本的流向，往往比通稿更早泄露下一季的排期。",
              "茶水间里的话不能全信，但看谁进、谁出、谁补位，通常不会全错。",
              "钱往哪里去，人往哪里走，比发布会的措辞更接近下一季的真相。",
            ]
          : [
              "纸面参数是一回事，落到机房的显存、吞吐与账单，是另一回事。",
              "技术变化的价值不在发布本身，而在它替谁省了钱、提了速、改了什么工作流。",
              "先看接口、价格和迁移成本，再看生态是否跟上；其余的形容词可以慢慢听。",
            ],
    );
  }

  return `${advice}${caveat}`;
}

export function signalScore(item, { weight = 3 } = {}) {
  const now = Date.now();
  const published = item.publishedAt ? new Date(item.publishedAt).getTime() : now;
  const ageHours = Math.max(0, (now - published) / 3600000);
  let score = weight * 5;
  if (ageHours <= 12) score += 12;
  else if (ageHours <= 24) score += 8;
  else if (ageHours <= 48) score += 3;
  else if (ageHours > 96) score -= 4;
  score += Math.min(6, (item.tags?.length || 0) * 2);
  score += Math.min(8, (item.entities?.length || 0) * 2);
  if (item.sourceType === "official" || item.sourceType === "code") score += 6;
  if (item.sourceType === "community") score += 2;
  if (item.points) score += Math.min(12, Math.log2(item.points + 1) * 3);
  if (item.comments) score += Math.min(6, Math.log2(item.comments + 1) * 1.5);
  if (item.category === "leak") score += 5;
  if (item.category === "gossip") score += 3;
  if (/突发|重磅|独家|刚刚|breaking|exclusive|urgent/i.test(item.title)) score += 3;
  if (item.sourceType === "media" && item.category === "leak") score += 2;
  return Math.round(Math.max(1, Math.min(100, score)));
}

export function heatLabel(score) {
  if (score >= 78) return "高";
  if (score >= 56) return "中";
  return "观察";
}
