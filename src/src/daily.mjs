import {
  BRAND,
  CALENDAR_SEED,
  CATEGORIES,
  CATEGORY_ORDER,
  CONFIDENCE,
  SOURCE_LEDGER_COPY,
} from "./config.mjs";
import {
  analysisFor,
  canonicalUrl,
  cleanSummary,
  confidenceFor,
  extractEntities,
  extractTags,
  heatLabel,
  signalScore,
} from "./classify.mjs";
import {
  dateLabel,
  decorateCalendar,
  editionNumber,
  nextSlot,
  recurringDayEvents,
  shanghaiDateKey,
  shanghaiDateTimeLabel,
} from "./time.mjs";

const SECTION_LIMITS = { leak: 9, gossip: 10, tech: 11 };

const CATEGORY_BONUS = { leak: 9, gossip: 4, tech: 2 };

function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/^show hn:\s*/i, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function bigrams(text) {
  const chars = [...text];
  const set = new Set();
  for (let i = 0; i < chars.length - 1; i++) set.add(chars[i] + chars[i + 1]);
  return set;
}

export function titleSimilarity(a, b) {
  const left = normalizeTitle(a);
  const right = normalizeTitle(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length >= 8 && longer.includes(shorter)) return 0.9;
  const leftSet = bigrams(left);
  const rightSet = bigrams(right);
  if (!leftSet.size || !rightSet.size) return 0;
  let intersection = 0;
  for (const gram of leftSet) if (rightSet.has(gram)) intersection += 1;
  const union = leftSet.size + rightSet.size - intersection;
  return union ? intersection / union : 0;
}

function isAggregator(item) {
  return /(ai\s*(日报|晚报|早报|早班车|午报|快报|周报)|ai日报|ai晚报|ai早报|ai早班车|daily (ai )?(news|brief|digest)|weekly (roundup|digest)|newsletter|daily roundup)/i.test(
    `${item.title} ${item.sourceName}`,
  );
}

function sourceKey(item) {
  const name = String(item.sourceName || "").trim().toLowerCase();
  if (name && name !== "google news") return name;
  return String(item.sourceType || "source");
}

/**
 * 同一事件可能被官方博客、媒体、Google News 和 HN 同时报道。按规范 URL + 标题相似度聚簇。
 */
export function clusterItems(items) {
  const filtered = items.filter((item) => {
    if (!item || !item.title) return false;
    if (isAggregator(item) && item.sourceType !== "official") return false;
    return true;
  });
  filtered.sort((a, b) => b.score - a.score);
  const clusters = [];
  for (const item of filtered) {
    let target = null;
    for (const cluster of clusters) {
      if (
        canonicalUrl(item.url) === canonicalUrl(cluster.rep.url) ||
        titleSimilarity(item.title, cluster.rep.title) >= 0.58 ||
        (cluster.members.length < 5 &&
          cluster.members.some((member) => titleSimilarity(item.title, member.title) >= 0.72))
      ) {
        target = cluster;
        break;
      }
    }
    if (target) target.members.push(item);
    else clusters.push({ rep: item, members: [item] });
  }
  return clusters.map(mergeCluster);
}

function uniqueSources(members) {
  const map = new Map();
  for (const item of members) {
    const key = sourceKey(item);
    const existing = map.get(key);
    if (!existing || item.score > existing.score) {
      map.set(key, {
        name: item.sourceName || key,
        type: item.sourceType,
        url: item.url,
        sourcePage: item.sourceUrl,
        discussionUrl: item.discussionUrl || "",
        publishedAt: item.publishedAt,
        title: item.title,
        confidence: item.confidence,
      });
    }
  }
  return [...map.values()];
}

function pickSummary(members) {
  const candidates = members
    .map((item) => ({
      item,
      summary: cleanSummary(item.title, item.summary || item.description, item.sourceName),
    }))
    .filter((entry) => entry.summary)
    .sort((a, b) => {
      const aQuality = (a.item.sourceType === "community" ? 0 : 4) + Math.min(6, a.summary.length / 40);
      const bQuality = (b.item.sourceType === "community" ? 0 : 4) + Math.min(6, b.summary.length / 40);
      return bQuality - aQuality || b.item.score - a.item.score;
    });
  return candidates[0]?.summary || "";
}

function fallbackSummary(item) {
  const source = item.sourceName || "信源";
  if (item.category === "leak") {
    return `${source}放出的风声，目前只有标题线索，信源没有附更多正文摘要。先记在小本本上，点开原文核对。`;
  }
  if (item.category === "gossip") {
    return `${source}报道了这则圈内动向，目前只有标题线索，信源没有附更多正文摘要。点开原文看人事与钱的来龙去脉。`;
  }
  return `${source}发布了这条技术更新，目前只有标题线索，信源没有附更多正文摘要。点开原文看改动细节。`;
}

function chooseCategory(members) {
  const totals = { leak: 0, gossip: 0, tech: 0 };
  for (const item of members) {
    totals[item.category] += item.score;
    if (item.sourceType === "official" || item.sourceType === "code") totals.tech += 18;
  }
  let category = "tech";
  for (const key of CATEGORY_ORDER) {
    if (totals[key] > totals[category]) category = key;
  }
  return category;
}

function mergeCluster(cluster) {
  const members = [...cluster.members].sort((a, b) => b.score - a.score);
  const officialMembers = members.filter((item) => item.sourceType === "official" || item.sourceType === "code");
  const sources = uniqueSources(members);
  const representative = officialMembers[0] || members[0];
  const category = chooseCategory(members);
  const tags = [];
  const entities = [];
  for (const item of members) {
    for (const tag of item.tags || []) if (!tags.includes(tag)) tags.push(tag);
    for (const entity of item.entities || []) if (!entities.includes(entity)) entities.push(entity);
  }
  const distinctSources = new Set(sources.map((source) => source.name.toLowerCase())).size;
  const official = officialMembers.length > 0;
  const summary = pickSummary(members) || representative.summary || "";
  const publishedAt =
    members
      .map((item) => item.publishedAt)
      .filter(Boolean)
      .sort()[0] ||
    representative.publishedAt ||
    null;
  const confidence = confidenceFor(representative, { official, distinctSources });
  const confidenceLabel = official
    ? "官方发布"
    : distinctSources >= 2
      ? "多源对读"
      : confidence.key === "rumor"
        ? "单一信源"
        : "原文已阅";
  const confidenceShort = official
    ? "官方"
    : distinctSources >= 2
      ? "多源"
      : confidence.key === "rumor"
        ? "单源"
        : "原文";
  const item = {
    id: representative.id,
    title: representative.title,
    url: representative.url,
    category,
    categoryLabel: CATEGORIES[category].label,
    summary,
    description: representative.description || "",
    tags: tags.slice(0, 5),
    entities: entities.slice(0, 5),
    language: representative.language || (/[一-龥]/.test(representative.title) ? "zh" : "en"),
    confidence: confidence.key,
    confidenceLabel,
    confidenceShort,
    official,
    distinctSources,
    sourceCount: sources.length,
    sourceName: representative.sourceName,
    sourceType: representative.sourceType,
    sourceUrl: representative.sourceUrl,
    sourcePageUrl: representative.url,
    url: representative.url,
    rssText: members.map((member) => member.rssText || "").sort((a, b) => b.length - a.length)[0] || "",
    discussionUrl: representative.discussionUrl || members.find((member) => member.discussionUrl)?.discussionUrl || "",
    publishedAt,
    fetchedAt: new Date().toISOString(),
    primarySource: representative.sourceName,
    primarySourceType: representative.sourceType,
    sources: sources.map((source) => ({
      name: source.name,
      type: source.type,
      url: source.url,
      publishedAt: source.publishedAt,
      title: source.title,
    })),
    scoreSignals: representative.scoreSignals,
    summaryIsFallback: !summary,
    weight: representative.weight,
  };
  item.summary = summary || fallbackSummary(item);
  item.score = Math.round(
    Math.max(
      1,
      Math.min(100, Math.max(...members.map((m) => m.score)) + Math.max(0, distinctSources - 1) * 5 + (official ? 6 : 0)),
    ),
  );
  item.heat = heatLabel(item.score);
  item.analysis = analysisFor(item);
  item.whyItMatters = item.analysis;
  item.category = category;
  item.categoryLabel = CATEGORIES[category].label;
  return item;
}

function editorialScore(item) {
  return item.score + (CATEGORY_BONUS[item.category] || 0) + (item.official ? 7 : 0) + Math.min(2, item.sourceCount - 1) * 3;
}

function sortForEditorial(items) {
  return [...items].sort((a, b) => editorialScore(b) - editorialScore(a) || b.score - a.score);
}

export function itemTitle(item) {
  return item?.titleZh || item?.title || "";
}

export function itemSummary(item) {
  return item?.summaryZh || item?.summary || "";
}

/**
 * 首页每栏只放头部条目；在送去抓全文前，每栏多留几条候补，避免部分来源拿不到正文时版面开天窗。
 */
export function selectCandidates(items) {
  const limits = { leak: 12, gossip: 16, tech: 18 };
  const selected = new Map();
  for (const category of CATEGORY_ORDER) {
    const pool = sortForEditorial(items.filter((item) => item.category === category));
    for (const item of pool.slice(0, limits[category])) selected.set(item.id, item);
  }
  for (const item of sortForEditorial(items).slice(0, 5)) selected.set(item.id, item);
  return [...selected.values()];
}

/**
 * 头条优先从“爆料 / 八卦”里选：这是 AI老友爆料人，先把圈里的风声摆上桌。
 * 没有足够扎实的料时，再由技术变化顶上。中文线索在分差不大时优先，方便中文读者先听。
 */
function pickLead(items) {
  const pools = [
    sortForEditorial(items.filter((item) => item.category === "leak")),
    sortForEditorial(items.filter((item) => item.category === "gossip")),
    sortForEditorial(items),
  ];
  for (let index = 0; index < pools.length; index++) {
    const pool = pools[index];
    if (!pool.length) continue;
    if (index < 2 && pool[0].score < (index === 0 ? 28 : 30)) continue;
    const chinese = pool.filter((item) => item.language === "zh");
    if (chinese.length && chinese[0].score >= pool[0].score * 0.86) return chinese[0];
    return pool[0];
  }
  return null;
}

function topEntities(items) {
  const counts = new Map();
  for (const item of items) {
    for (const entity of item.entities || []) counts.set(entity, (counts.get(entity) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));
}

function buildIntro(stats, topEntity, date) {
  const sourceText = stats.sourceOk ? `${stats.sourceOk} 个公开来源` : "公开来源";
  const entityText = topEntity ? `今天被提得最多的名字是${topEntity.name}，` : "今天的线索不算多，";
  const deduped = stats.dedupedCount ?? stats.itemCount;
  return `${entityText}老友在${date}翻了${sourceText}，去重得到 ${deduped} 条线索。能拿到原文正文、并完成中文译笔的 ${stats.itemCount} 条线索进入今天版面：爆料 ${stats.categoryCounts.leak} 条、八卦 ${stats.categoryCounts.gossip} 条、技术变化 ${stats.categoryCounts.tech} 条。其中 ${stats.verifiedCount} 条有官方发布或多源对读。外电标题为机器初译、产品名从原文，事实仍以文末信源与原文为准。`;
}

function buildTakeaways({ lead, leak, gossip, tech, nextEvent }) {
  const list = [];
  if (lead) {
    list.push({
      index: "01",
      label: "头版",
      text: itemSummary(lead).length > 8 ? itemSummary(lead) : itemTitle(lead),
      itemId: lead.id,
    });
  }
  if (leak) {
    list.push({
      index: "02",
      label: "风声",
      text: `${itemTitle(leak)}${leak.confidenceLabel ? `（${leak.confidenceLabel}）` : ""}`,
      itemId: leak.id,
    });
  }
  if (gossip) {
    list.push({
      index: "03",
      label: "茶水间",
      text: itemTitle(gossip),
      itemId: gossip.id,
    });
  }
  if (tech) {
    list.push({
      index: "04",
      label: "技术侧",
      text: itemTitle(tech),
      itemId: tech.id,
    });
  }
  if (nextEvent) {
    list.push({
      index: String(list.length + 1).padStart(2, "0"),
      label: "下一站",
      text: `${nextEvent.date} · ${nextEvent.title}`,
      itemId: null,
    });
  }
  return list.slice(0, 5);
}

function mdEscape(text) {
  return String(text ?? "").replace(/\|/g, "\\|");
}

function linkMarkdown(source) {
  if (!source.url) return source.name;
  return `[${mdEscape(source.name)}](${source.url})`;
}

function itemToMarkdown(item, index) {
  const lines = [];
  lines.push(`### ${index}. ${itemTitle(item)}`);
  if (item.titleZh) lines.push(`> 原题：${item.title}`);
  lines.push("");
  lines.push(`- **发生了什么**：${itemSummary(item)}`);
  lines.push(`- **老友怎么说**：${item.analysis}`);
  lines.push(`- **可信度**：${item.confidenceLabel}（${item.sourceCount} 个信源${item.official ? "，含第一方" : ""}）`);
  if (item.fullText?.available) {
    lines.push(`- **全文**：已读取 ${item.fullText.chars} 字符（${item.fullText.engine}）`);
  }
  if (item.tags?.length) lines.push(`- **标签**：${item.tags.join(" / ")}`);
  if (item.entities?.length) lines.push(`- **名字**：${item.entities.join(" / ")}`);
  lines.push(`- **信源**：${item.sources.map(linkMarkdown).join(" · ")}`);
  lines.push(`- **时间**：${item.publishedAt || "未给出"}`);
  lines.push("");
  return lines.join("\n");
}

function buildReport({ issue, categoryItems, lead, calendar, todayEvents }) {
  const lines = [];
  lines.push(`# ${BRAND.name} · 日报`);
  lines.push("");
  lines.push(`**${dateLabel(issue.meta.date)} · 第 ${issue.meta.edition} 期 · ${issue.meta.date}**`);
  lines.push("");
  lines.push(`> ${BRAND.tagline}`);
  lines.push("");
  lines.push("## 老友开篇");
  lines.push("");
  lines.push(issue.hero.intro);
  lines.push("");
  lines.push(`今日关键词：${issue.meta.keywords.join("、")}`);
  lines.push("");

  if (lead) {
    lines.push("## 今日头条");
    lines.push("");
    lines.push(itemToMarkdown(lead, 1));
  }

  const translated = (issue.items || []).filter((item) => item.titleZh).slice(0, 6);
  if (translated.length) {
    lines.push("## 外电译笔");
    lines.push("");
    for (const item of translated) {
      lines.push(`- **${item.titleZh}**`);
      lines.push(`  - 原题：${item.title}`);
      lines.push(`  - 信源：${item.sourceName}　·　译笔：${item.translation?.engine || "机器初译"}`);
    }
    lines.push("");
  }

  const sectionTitles = {
    leak: "行业爆料",
    gossip: "行业八卦",
    tech: "技术细节变化",
  };
  for (const category of CATEGORY_ORDER) {
    const list = categoryItems[category] || [];
    lines.push(`## ${sectionTitles[category]}`);
    lines.push("");
    if (!list.length) {
      lines.push("这一栏今天没捞到足够扎的新线索，老友不硬凑。");
      lines.push("");
      continue;
    }
    list.forEach((item, idx) => lines.push(itemToMarkdown(item, idx + 1)));
  }

  lines.push("## 圈内日程");
  lines.push("");
  for (const event of calendar.filter((entry) => entry.status !== "past").slice(0, 6)) {
    lines.push(`- **${event.date}${event.time ? ` ${event.time}` : ""}** · ${event.title}（${event.kind}）`);
    lines.push(`  - ${event.note}`);
    if (event.sourceUrl) lines.push(`  - 信源：${linkMarkdown({ name: event.sourceName || "信源", url: event.sourceUrl })}`);
  }
  lines.push("");
  lines.push("### 今日自动日程");
  lines.push("");
  for (const event of todayEvents) {
    lines.push(`- ${event.time} · ${event.title}（${event.status === "done" ? "已完成" : "待执行"}）`);
  }
  lines.push("");
  lines.push("## 信源簿");
  lines.push("");
  for (const source of issue.sources) {
    lines.push(
      `- ${source.status === "ok" ? "✅" : "⚠️"} ${source.name} · ${source.type} · ${source.count ?? 0} 条${source.error ? ` · ${source.error}` : ""}`,
    );
  }
  lines.push("");
  lines.push("## 方法与边界");
  lines.push("");
  for (const note of issue.methodology) lines.push(`- ${note}`);
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push(`由 ${BRAND.name} 自动采集、读取原文与成刊。上版条目均取得原文正文；标题译笔为机器初译、产品名从原文，事实以信源原文为准。`);
  lines.push("");
  return lines.join("\n");
}

/**
 * 用“已读完全文、完成译笔”的条目成刊。pipeline 会先聚簇和筛选候选，再调用这里。
 */
export function buildIssueFromItems({
  items,
  collected,
  now = new Date(),
  totalClustered = items.length,
  enrichmentStats = null,
}) {
  const date = shanghaiDateKey(now);
  const tidyZh = (text) =>
    String(text || "")
      .replace(/\s+/g, " ")
      .replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, "$1 $2")
      .replace(/([A-Za-z0-9])([\u4e00-\u9fff])/g, "$1 $2")
      .trim();
  for (const item of items) {
    if (item.titleZh) item.titleZh = tidyZh(item.titleZh);
    if (item.summaryZh) item.summaryZh = tidyZh(item.summaryZh);
  }
  const ranked = sortForEditorial(items);
  const lead = pickLead(items) || ranked[0] || null;
  const categoryItems = { leak: [], gossip: [], tech: [] };
  for (const category of CATEGORY_ORDER) {
    categoryItems[category] = ranked
      .filter((item) => item.category === category && item.id !== lead?.id)
      .slice(0, SECTION_LIMITS[category]);
  }
  const visible = [lead, ...CATEGORY_ORDER.flatMap((category) => categoryItems[category])].filter(Boolean);
  const officialCount = items.filter((item) => item.official).length;
  const multiCount = items.filter((item) => !item.official && item.distinctSources >= 2).length;
  const singleCount = items.filter((item) => !item.official && item.distinctSources < 2).length;
  const verifiedCount = officialCount + multiCount;
  const rumorCount = items.filter((item) => item.confidence === "rumor").length;
  const translatedCount = items.filter((item) => item.titleZh || item.summaryZh).length;
  const fullTextCount = items.filter((item) => item.fullText?.available).length;
  const categoryCounts = {
    leak: items.filter((item) => item.category === "leak").length,
    gossip: items.filter((item) => item.category === "gossip").length,
    tech: items.filter((item) => item.category === "tech").length,
  };
  const topEntity = topEntities(items)[0] || null;
  const stats = {
    sourceTotal: collected.sources?.length || 0,
    sourceOk: collected.stats?.sourceOk || 0,
    sourceError: collected.stats?.sourceError || 0,
    rawCount: collected.stats?.rawCount || 0,
    dedupedCount: totalClustered,
    candidateCount: enrichmentStats?.candidateCount ?? items.length,
    fullTextCount,
    droppedCount: enrichmentStats?.droppedCount ?? 0,
    translatedCount,
    itemCount: items.length,
    visibleCount: visible.length,
    verifiedCount,
    officialCount,
    multiCount,
    singleCount,
    rumorCount,
    categoryCounts,
    sourceCount: new Set(items.flatMap((item) => (item.sources || []).map((source) => source.name.toLowerCase()))).size,
    elapsedMs: collected.stats?.elapsedMs || 0,
    enrichmentElapsedMs: enrichmentStats?.elapsedMs || 0,
  };

  const calendar = decorateCalendar(CALENDAR_SEED, now);
  const nextEvent = calendar.find((event) => event.status === "today") || calendar.find((event) => event.status === "upcoming") || null;
  const todayEvents = recurringDayEvents(date, now);
  const nextRun = nextSlot(now, BRAND.collectTimes);
  const edition = editionNumber(date, BRAND.editionEpoch);
  const leadItem = lead || null;

  const takeLeak = categoryItems.leak[0] || (lead?.category === "leak" ? lead : null);
  const takeGossip = categoryItems.gossip[0] || (lead?.category === "gossip" ? lead : null);
  const takeTech = categoryItems.tech[0] || (lead?.category === "tech" ? lead : null);

  const meta = {
    service: "AI老友爆料人",
    date,
    dateLabel: dateLabel(date),
    edition,
    generatedAt: now.toISOString(),
    generatedAtLabel: shanghaiDateTimeLabel(now),
    collectedAt: collected.collectedAt,
    timezone: BRAND.timezone,
    windowHours: BRAND.windowHours,
    keywords: topEntities(items).map((entity) => entity.name),
    stats,
  };

  const hero = {
    kicker: "雪窗报房 · 每日一刊",
    title: BRAND.name,
    tagline: BRAND.tagline,
    epigraph: "世事洞明皆学问，人情练达即文章。",
    epigraphCite: "《红楼梦》",
    intro: buildIntro(stats, topEntity, date.slice(5).replace("-", "月") + "日"),
    takeaways: buildTakeaways({
      lead: leadItem,
      leak: takeLeak,
      gossip: takeGossip,
      tech: takeTech,
      nextEvent,
    }),
    stats: [
      { label: "读完全文", value: stats.itemCount, unit: "条", note: `去重 ${stats.dedupedCount} 条中入选` },
      { label: "官方 / 多源", value: stats.verifiedCount, unit: "条", note: `官方 ${stats.officialCount} · 多源 ${stats.multiCount}` },
      { label: "外电译笔", value: stats.translatedCount, unit: "条", note: "产品名从原文" },
      { label: "技术变化", value: stats.categoryCounts.tech, unit: "条", note: "会落到工程里的" },
    ],
  };

  const issue = {
    meta,
    hero,
    lead: leadItem,
    sections: {
      leak: { ...CATEGORIES.leak, items: categoryItems.leak },
      gossip: { ...CATEGORIES.gossip, items: categoryItems.gossip },
      tech: { ...CATEGORIES.tech, items: categoryItems.tech },
    },
    items: ranked,
    schedule: {
      timezone: BRAND.timezone,
      collectTimes: BRAND.collectTimes,
      reportTime: BRAND.reportTime,
      nextRun,
      lastCollectedAt: collected.collectedAt,
      todayEvents,
      calendar,
    },
    sources: (collected.sources || []).map((source) => ({
      ...source,
      description: SOURCE_LEDGER_COPY[source.type] || source.type,
    })),
    methodology: [
      "上版条目均先还原原文地址、抓取正文并完成校对；拿不到正文的线索不硬塞进版面。",
      "非中文条目的标题与摘要由机器初译、老友轻度润色；产品名、模型名与缩写保留原文，详情中同时保留原题与原文全文。",
      "“官方发布”指第一方博客、官方发布页或项目 Releases；“多源对读”指至少两家独立来源出现同一事件；“单一信源”只说明出处数量，不是质量评级。",
      "分类与按语由规则生成，可能犯错；每条都保留原始链接、完整正文入口与抓取时间。",
      "“线索强度”是按来源级别、时效、标签与公开讨论度计算的站内排序，不是全网热度，也不是投资建议。",
      "头条优先从行业爆料与行业八卦中选，中文线索在分差不大时优先；没有足够扎实的料时，由技术变化顶上。",
    ],
  };

  const report = {
    title: `${BRAND.name} · ${dateLabel(date)} · 第 ${edition} 期`,
    summary: hero.intro,
    keywords: meta.keywords,
    markdown: "",
  };
  report.markdown = buildReport({ issue, categoryItems, lead, calendar, todayEvents });
  issue.report = report;
  return issue;
}

/**
 * 兼容离线测试：不做全文抓取，直接把聚簇后的条目成刊。
 */
export function buildIssue({ collected, now = new Date() }) {
  const items = clusterItems(collected.items || []);
  return buildIssueFromItems({ items, collected, now, totalClustered: items.length });
}

/**
 * 初始快照为空时，生成一份诚实的空刊，页面不会白屏。
 */
export function emptyIssue({ now = new Date() } = {}) {
  const date = shanghaiDateKey(now);
  const stats = {
    sourceTotal: 0,
    sourceOk: 0,
    sourceError: 0,
    rawCount: 0,
    dedupedCount: 0,
    candidateCount: 0,
    fullTextCount: 0,
    droppedCount: 0,
    translatedCount: 0,
    itemCount: 0,
    visibleCount: 0,
    verifiedCount: 0,
    officialCount: 0,
    multiCount: 0,
    singleCount: 0,
    rumorCount: 0,
    categoryCounts: { leak: 0, gossip: 0, tech: 0 },
    sourceCount: 0,
    elapsedMs: 0,
  };
  const calendar = decorateCalendar(CALENDAR_SEED, now);
  const todayEvents = recurringDayEvents(date, now);
  const edition = editionNumber(date, BRAND.editionEpoch);
  return {
    meta: {
      service: BRAND.name,
      date,
      dateLabel: dateLabel(date),
      edition,
      generatedAt: now.toISOString(),
      generatedAtLabel: shanghaiDateTimeLabel(now),
      windowHours: BRAND.windowHours,
      timezone: BRAND.timezone,
      keywords: [],
      stats,
      empty: true,
    },
    hero: {
      kicker: "雪窗报房 · 每日一刊",
      title: BRAND.name,
      tagline: BRAND.tagline,
      epigraph: "世事洞明皆学问，人情练达即文章。",
      epigraphCite: "《红楼梦》",
      intro: "今天还没有采到线索。老友已经出门打听，稍后回来。",
      takeaways: [],
      stats: [
        { label: "读完全文", value: 0, unit: "条", note: "等待首次采集" },
        { label: "官方 / 多源", value: 0, unit: "条", note: "—" },
        { label: "外电译笔", value: 0, unit: "条", note: "—" },
        { label: "技术变化", value: 0, unit: "条", note: "—" },
      ],
    },
    lead: null,
    sections: Object.fromEntries(
      CATEGORY_ORDER.map((key) => [key, { ...CATEGORIES[key], items: [] }]),
    ),
    items: [],
    schedule: {
      timezone: BRAND.timezone,
      collectTimes: BRAND.collectTimes,
      reportTime: BRAND.reportTime,
      nextRun: nextSlot(now, BRAND.collectTimes),
      lastCollectedAt: null,
      todayEvents,
      calendar,
    },
    sources: [],
    methodology: [],
    report: { title: `${BRAND.name} · 等待首轮采集`, summary: "", keywords: [], markdown: "" },
  };
}
