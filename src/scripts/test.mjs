import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AI_RELEVANCE,
  BRAND,
  CATEGORY_ORDER,
  CONFIDENCE,
  LEAK_KEYWORDS,
  SENSITIVE_KEYWORDS,
} from "../src/config.mjs";
import {
  analysisFor,
  canonicalUrl,
  classifyCategory,
  cleanSummary,
  confidenceFor,
  extractEntities,
  extractTags,
  isAIRelevant,
  makeId,
  shouldSkipItem,
  signalScore,
} from "../src/classify.mjs";
import { buildIssue, clusterItems, titleSimilarity } from "../src/daily.mjs";
import { qualityGateReason } from "../src/pipeline.mjs";
import {
  htmlToText,
  maskProtectedTerms,
  normalizeChinese,
  polishTitle,
} from "../src/enrich.mjs";
import {
  decodeEntities,
  parseFeed,
  stripHtml,
  truncate,
} from "../src/rss.mjs";
import {
  decorateCalendar,
  editionNumber,
  nextSlot,
  recurringDayEvents,
  shanghaiDateKey,
} from "../src/time.mjs";
import { CALENDAR_SEED } from "../src/config.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`fail  ${name}\n      ${error.message}`);
  }
}

function makeItem(title, overrides = {}) {
  const base = {
    title,
    url: overrides.url || `https://example.com/${encodeURIComponent(title)}`,
    sourceId: overrides.sourceId || "test-source",
    sourceName: overrides.sourceName || "测试信源",
    sourceType: overrides.sourceType || "media",
    sourceUrl: "https://example.com/feed",
    publishedAt: overrides.publishedAt || new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    summary: overrides.summary || "",
    description: overrides.description || overrides.summary || "",
    points: 0,
    comments: 0,
    weight: 3,
    language: /[一-龥]/.test(title) ? "zh" : "en",
    ...overrides,
  };
  const { category, scores } = classifyCategory(base);
  base.category = category;
  base.scoreSignals = scores;
  base.tags = extractTags(base);
  base.entities = extractEntities(base);
  base.confidence = overrides.confidence || confidenceFor(base).key;
  base.score = overrides.score || signalScore(base, { weight: base.weight }) || 45;
  base.id = overrides.id || makeId(category, `${base.url}|${base.title}`);
  return base;
}

console.log("AI老友爆料人 · 离线测试");

await test("RSS 解析：实体、CDATA、来源与日期", () => {
  const xml = `<?xml version="1.0"?><rss><channel><item>
    <title><![CDATA[OpenAI 发布 GPT-6.3 Astra &amp; 新工具]]></title>
    <link>https://example.com/a?utm_source=x</link>
    <description><![CDATA[<p>第一行 &amp; 第二行</p>]]></description>
    <pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate>
    <source url="https://example.com">测试媒体</source>
  </item></channel></rss>`;
  const items = parseFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "OpenAI 发布 GPT-6.3 Astra & 新工具");
  assert.equal(items[0].link, "https://example.com/a?utm_source=x");
  assert.equal(items[0].description, "第一行 & 第二行");
  assert.equal(items[0].sourceName, "测试媒体");
  assert.equal(items[0].publishedAt, "2026-12-18T10:00:00.000Z");
  assert.equal(items[0].contentText, "");
});

await test("RSS content:encoded 才作为全文候选，description 只是摘要", () => {
  const xml = `<rss><channel><item>
    <title>一篇完整文章</title>
    <link>https://example.com/long</link>
    <description>这是摘要，不是全文。</description>
    <content:encoded><![CDATA[<p>这是来自 content:encoded 的正文第一段。</p><p>第二段也在这里。</p>]]></content:encoded>
  </item></channel></rss>`;
  const items = parseFeed(xml);
  assert.equal(items.length, 1);
  assert.match(items[0].description, /摘要/);
  assert.match(items[0].contentText, /正文第一段/);
  assert.match(items[0].contentText, /第二段/);
});

await test("Atom 解析：link href 与 updated", () => {
  const xml = `<feed><entry><title>Gemini Helium</title>
    <link rel="alternate" href="https://example.com/helium" />
    <updated>2026-12-18T08:00:00Z</updated>
    <summary>Google launches Gemini Helium.</summary>
    <category>AI</category>
  </entry></feed>`;
  const items = parseFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].link, "https://example.com/helium");
  assert.equal(items[0].publishedAt, "2026-12-18T08:00:00.000Z");
  assert.deepEqual(items[0].categories, ["AI"]);
});

await test("HTML 清洗与截断", () => {
  assert.equal(stripHtml("<p>Hello &amp; <b>world</b></p>"), "Hello & world");
  assert.equal(decodeEntities("&#x4e2d;&#25991;"), "中文");
  assert.ok(truncate("一".repeat(300), 120).endsWith("…"));
  assert.equal(cleanSummary("标题", "标题"), "");
  assert.equal(cleanSummary("标题", "标题 - 来源", "来源"), "");
  assert.equal(cleanSummary("标题", "这是正文摘要，长度足够用于展示。", "来源"), "这是正文摘要，长度足够用于展示。");
});

await test("AI 相关性、敏感内容与营销稿过滤", () => {
  assert.equal(isAIRelevant("OpenAI 发布新模型"), true);
  assert.equal(isAIRelevant("今天天气不错"), false);
  assert.equal(SENSITIVE_KEYWORDS.test("Grok offered suicide advice, lawsuit says"), true);
  assert.equal(shouldSkipItem({ title: "Grok offered suicide advice", description: "", url: "" }), true);
  assert.equal(
    shouldSkipItem({
      title: "PerfectTed is making AI everyone’s advantage",
      description: "",
      url: "https://openai.com/business/customer-stories/perfectted",
    }),
    true,
  );
  assert.equal(
    shouldSkipItem({ title: "Try the new Google Finance app on iOS", description: "", url: "https://blog.google/a" }),
    true,
  );
  assert.equal(shouldSkipItem({ title: "Market beyond your means", description: "", url: "https://openai.com/a" }), true);
});

await test("分类：爆料、八卦、技术与关键词误报", () => {
  const leak = classifyCategory({
    title: "OpenAI智能音箱据悉遭供应商拒绝合作 发布时间或将推迟",
    description: "",
    sourceType: "media",
  });
  assert.equal(leak.category, "leak");

  const gossip = classifyCategory({
    title: "Replit 收购开源 AI 编程工具 Cline，斥资近亿美元买下 17 人团队",
    description: "",
    sourceType: "media",
  });
  assert.equal(gossip.category, "gossip");

  const tech = classifyCategory({
    title: "Ollama 发布 v0.40.24",
    description: "This release adds support for local open-weight models.",
    sourceType: "code",
  });
  assert.equal(tech.category, "tech");

  const dataLeak = classifyCategory({
    title: "What you type can leak when AI agents train on your device",
    description: "",
    sourceType: "media",
  });
  assert.equal(dataLeak.category, "tech");
  assert.equal(dataLeak.scores.leak, 0);

  const duv = classifyCategory({
    title: "中国手握343台DUV曝光机 美国警告AI算力优势恐遭反超",
    description: "",
    sourceType: "media",
  });
  assert.equal(duv.scores.leak, 0);

  const official = classifyCategory({
    title: "Introducing GPT-Live-1.2 with full-duplex video",
    description: "GPT-Live-1.2 brings real-time video to ChatGPT and the API.",
    sourceType: "official",
  });
  assert.equal(official.category, "tech");

  const raiseThreshold = classifyCategory({
    title: "Clean mentions of a trigger raise LLM poisoning threshold but leave backdoors",
    description: "",
    sourceType: "official",
  });
  assert.equal(raiseThreshold.category, "tech");

  const fineTuning = classifyCategory({
    title: "Fine-tuning LLMs with LoRA on consumer GPUs",
    description: "",
    sourceType: "official",
  });
  assert.equal(fineTuning.category, "tech");

  const funding = classifyCategory({
    title: "AI startup raises $40 million to build agents",
    description: "",
    sourceType: "media",
  });
  assert.equal(funding.category, "gossip");
});

await test("标签：标题里的“发布时间”不应误判为模型发布", () => {
  const item = makeItem("OpenAI智能音箱据悉遭供应商拒绝合作 发布时间或将推迟");
  assert.equal(item.category, "leak");
  assert.ok(!item.tags.includes("模型发布"));
  assert.ok(item.tags.includes("行业爆料"));
  const release = makeItem("Introducing GPT-Live-1.2 with full-duplex video", { sourceType: "official" });
  assert.ok(release.tags.includes("模型发布"));
});

await test("分析文案：带出对应的行动建议与可信度提醒", () => {
  const item = makeItem("OpenAI智能音箱据悉遭供应商拒绝合作 发布时间或将推迟");
  const text = analysisFor(item);
  assert.match(text, /(最值钱的是时间差|料先记在采访本|一则风声)/);
  assert.match(text, /(只见一处出处|第二家|出处目前只有一处)/);
  const techItem = makeItem("vLLM 发布 v0.36.0rc1", { sourceType: "code", description: "推理部署更新，支持新模型。" });
  assert.match(analysisFor(techItem), /显存|推理部署|权重/);
});

await test("URL 规范化与标题相似度", () => {
  assert.equal(canonicalUrl("https://www.example.com/a/?utm_source=x&x=1#top"), "https://example.com/a?x=1");
  assert.ok(titleSimilarity("OpenAI releases GPT-6.3 Astra", "OpenAI Releases New GPT-6.3 Astra AI Model") > 0.45);
  assert.equal(titleSimilarity("OpenAI releases GPT-6.3 Astra", "OpenAI releases GPT-6.3 Astra"), 1);
});

await test("同事件聚簇：多源合并并升级可信度", () => {
  const title = "OpenAI releases GPT-6.3 Astra with persistent mode";
  const a = makeItem(title, { sourceName: "Media A", sourceId: "a", score: 40 });
  const b = makeItem(title, { sourceName: "Media B", sourceId: "b", score: 50 });
  const c = makeItem("Anthropic hires a new policy lead", { sourceName: "Media C", sourceId: "c", score: 20 });
  const merged = clusterItems([a, b, c]);
  const story = merged.find((item) => item.title === title);
  assert.ok(story);
  assert.ok(story.sourceCount >= 2);
  assert.equal(story.confidence, "confirmed");
  assert.match(story.confidenceLabel, /多源对读/);
});

await test("全文清洗：保留段落结构并去掉标签", () => {
  const text = htmlToText("<p>第一段</p><p>第二段<br>换行</p><script>alert(1)</script>");
  assert.match(text, /第一段/);
  assert.match(text, /第二段/);
  assert.match(text, /换行/);
  assert.ok(!text.includes("<"));
  assert.ok(!text.includes("alert"));
  assert.equal(htmlToText("<p>you’<em>re</em> here</p>"), "you’re here");
});

await test("译笔：产品名保护、中文排版与标题润色", () => {
  const { masked } = maskProtectedTerms("Gemini Helium and Mistral 5. Nano launch with OpenAI");
  assert.ok(!masked.includes("Gemini Helium"));
  assert.ok(!masked.includes("Mistral 5"));
  assert.ok(!masked.includes("OpenAI"));
  assert.match(masked, /QZXP\d+QZX/);
  assert.equal(polishTitle("发布 带有全双工视频的 GPT-Live-1.2"), "GPT-Live-1.2 发布：支持全双工视频");
  assert.equal(polishTitle("Mistral 5。Nano 和 Flash"), "Mistral 5. Nano 和 Flash");
  assert.match(normalizeChinese("法律 AI初创公司"), /法律 AI 初创公司/);
  assert.equal(polishTitle("生物医学介绍 EmbeddingGemma"), "EmbeddingGemma 生物医学版发布");
});

await test("时间窗口：下一次采集、期号、日程状态", () => {
  const now = new Date("2026-12-18T16:10:00.000Z"); // 上海 12 月 19 日 00:10
  const slot = nextSlot(now, BRAND.collectTimes);
  assert.equal(slot.date, "2026-12-19");
  assert.equal(slot.time, "08:00");
  assert.equal(editionNumber("2026-12-19", "2026-12-19"), 1);
  assert.equal(editionNumber("2026-12-20", "2026-12-19"), 2);
  assert.equal(shanghaiDateKey(now), "2026-12-19");
  const events = recurringDayEvents("2026-12-19", now);
  assert.ok(events.length >= 4);
  assert.equal(events.find((event) => event.time === "08:00").status, "upcoming");
  const calendar = decorateCalendar(CALENDAR_SEED, now);
  assert.ok(calendar.some((event) => event.id === "seedance-3" && event.status === "upcoming"));
});

await test("成刊：头条优先爆料、三栏与完整线索池、日报 Markdown", () => {
  const now = new Date("2026-12-18T16:10:00.000Z");
  const leak = makeItem("OpenAI智能音箱据悉遭供应商拒绝合作 发布时间或将推迟", {
    sourceName: "财联社",
    sourceId: "cls",
    summary: "供应商合作出现变数，发布时间可能延后。",
    score: 55,
  });
  const gossip = makeItem("Replit 收购开源 AI 编程工具 Cline，斥资近亿美元买下 17 人团队", {
    sourceName: "OSCHINA",
    sourceId: "oschina",
    score: 50,
  });
  const tech = makeItem("Ollama 发布 v0.40.24", {
    sourceName: "Ollama Releases",
    sourceId: "gh",
    sourceType: "code",
    summary: "新版本支持本地浏览器智能体。",
    score: 60,
  });
  for (const item of [leak, gossip, tech]) item.categoryLabel = "";
  const collected = {
    collectedAt: now.toISOString(),
    stats: { sourceOk: 3, sourceError: 0, rawCount: 5, elapsedMs: 1234 },
    sources: [
      { id: "cls", name: "财联社", type: "media", status: "ok", count: 1 },
      { id: "oschina", name: "OSCHINA", type: "media", status: "ok", count: 1 },
      { id: "gh", name: "Ollama Releases", type: "code", status: "ok", count: 1 },
    ],
    items: [tech, gossip, leak, { ...leak, id: "extra-tech", title: "Gemini Helium 上线，编程成本下降", url: "https://example.com/helium", category: "tech", categoryLabel: "", sourceName: "Hacker News", score: 70 }],
  };
  const issue = buildIssue({ collected, now });
  assert.equal(issue.lead.title, leak.title);
  assert.equal(issue.lead.category, "leak");
  assert.equal(issue.sections.leak.items.some((item) => item.id === issue.lead.id), false);
  assert.ok(issue.sections.tech.items.some((item) => item.title === tech.title));
  assert.ok(issue.items.length >= 4);
  assert.ok(CATEGORY_ORDER.every((key) => issue.sections[key]));
  assert.match(issue.report.markdown, /^# AI老友爆料人 · 日报/);
  assert.match(issue.report.markdown, /今日头条/);
  assert.match(issue.report.markdown, /行业爆料/);
  assert.match(issue.report.markdown, /方法/);
  assert.ok(issue.schedule.calendar.length > 0);
  assert.ok(issue.schedule.todayEvents.length >= 4);
  assert.ok(issue.meta.stats.categoryCounts.leak >= 1);
});

await test("质量闸门：低成功率与断崖下降会保留上一份完整内参", () => {
  const previous = { meta: { stats: { itemCount: 34 } } };
  assert.equal(qualityGateReason({ previous: null, sourceOk: 0, sourceTotal: 27 }), null);
  assert.match(
    qualityGateReason({ previous, sourceOk: 9, sourceTotal: 27, collectedItems: 40 }),
    /来源成功率仅 33%/,
  );
  assert.match(
    qualityGateReason({ previous, sourceOk: 27, sourceTotal: 27, itemCount: 8 }),
    /只成刊 8 条/,
  );
  assert.equal(
    qualityGateReason({ previous, sourceOk: 27, sourceTotal: 27, itemCount: 8, force: true }),
    null,
  );
  assert.match(
    qualityGateReason({ previous, sourceOk: 9, sourceTotal: 27, force: true }),
    /来源成功率仅 33%/,
  );
});

await test("已生成快照：日期、三栏、完整字段、日报文件", async () => {
  const issuePath = path.join(ROOT, "data", "issue.json");
  let issue;
  try {
    issue = JSON.parse(await fs.readFile(issuePath, "utf8"));
  } catch {
    console.log("      （尚未运行 npm run collect，跳过快照检查）");
    return;
  }
  assert.equal(issue.meta.service, "AI老友爆料人");
  assert.match(issue.meta.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(issue.items.length > 0);
  assert.ok(issue.sources.length > 0);
  assert.ok(issue.meta.stats.itemCount === issue.items.length, "items 应保留完整线索池");
  for (const key of CATEGORY_ORDER) {
    assert.ok(Array.isArray(issue.sections[key].items));
    for (const item of issue.sections[key].items) {
      assert.ok(item.id && item.title && item.summary && item.analysis);
      assert.ok(item.confidence && CONFIDENCE[item.confidence]);
      assert.ok(Array.isArray(item.sources) && item.sources.length >= 1);
      assert.ok(item.sourceUrl || item.url);
      assert.ok(item.fullText?.available, `${item.title} 应具备原文全文入库标记`);
      assert.ok(item.fullText?.chars > 0, `${item.title} 的全文应非空`);
      assert.ok(!/待核实|未验证|未坐实|待交叉/.test(`${item.confidenceLabel} ${item.summary}`));
    }
  }
  assert.equal(issue.meta.stats.fullTextCount, issue.items.length);
  assert.ok(issue.meta.stats.translatedCount > 0);
  const raw = JSON.stringify(issue);
  assert.ok(!/待核实|未验证|未坐实|待交叉/.test(raw));
  assert.ok(issue.report.markdown.length > 500);
  const reportPath = path.join(ROOT, "data", "reports", `${issue.meta.date}.md`);
  const report = await fs.readFile(reportPath, "utf8");
  assert.equal(report, issue.report.markdown);
  const archivePath = path.join(ROOT, "data", "archive", `${issue.meta.date}.json`);
  const archived = JSON.parse(await fs.readFile(archivePath, "utf8"));
  assert.equal(archived.meta.generatedAt, issue.meta.generatedAt);
});

console.log("");
if (failures.length) {
  console.error(`失败 ${failures.length} 项，通过 ${passed} 项。`);
  for (const failure of failures) console.error(`- ${failure.name}: ${failure.error.stack || failure.error}`);
  process.exitCode = 1;
} else {
  console.log(`全部通过：${passed} 项。`);
}
