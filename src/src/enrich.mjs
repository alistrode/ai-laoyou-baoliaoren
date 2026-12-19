import crypto from "node:crypto";
import path from "node:path";
import { translate as googleTranslate } from "node-google-translator";
import { GoogleDecoder } from "google-news-url-decoder";
import { extract } from "@extractus/article-extractor";
import {
  DATA_DIR,
  readJson,
  saveArticle,
  writeJsonAtomic,
} from "./store.mjs";
import { decodeEntities, sleep, truncate } from "./rss.mjs";

const URL_CACHE_PATH = path.join(DATA_DIR, "url-cache.json");
const ARTICLE_CACHE_PATH = path.join(DATA_DIR, "article-cache.json");
const TRANSLATE_CACHE_PATH = path.join(DATA_DIR, "translate-cache.json");

const MIN_CHARS = Number(process.env.ENRICH_MIN_CHARS || 180);
const ARTICLE_CACHE_HOURS = Number(process.env.ARTICLE_CACHE_HOURS || 6);
const URL_CACHE_DAYS = 30;
const TRANSLATE_CACHE_DAYS = 30;
const MYMEMORY_EMAIL = process.env.MYMEMORY_EMAIL || "";
const googleNewsDecoder = new GoogleDecoder();

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const PROTECTED_TERMS = [
  "Gemini Helium",
  "Gemini Titanium",
  "Gemini Neon",
  "Gemini Carbon",
  "Gemini Argon",
  "Gemini Hydrogen",
  "Gemini Live Duplex 1",
  "Gemini Live 1",
  "Gemini Live",
  "GPT-Live-1.2",
  "GPT Image 3",
  "GPT Image 2",
  "GPT-6.3 Astra",
  "GPT-6.3",
  "GPT-6.2 Sol",
  "GPT-6.2",
  "Claude Model 7",
  "Claude Fable Next",
  "Fable Next",
  "Claude",
  "OpenAI",
  "ChatGPT",
  "Anthropic",
  "DeepSeek-V4.1-Flash",
  "DeepSeek-V4-Flash",
  "DeepSeek",
  "Kimi K3.2",
  "Kimi K3",
  "Moonshot",
  "Qwen4",
  "Qwen3.6",
  "Qwen3",
  "Qwen",
  "Alibaba",
  "Mistral 5",
  "Mistral",
  "Llama",
  "Meta",
  "Muse",
  "Microsoft",
  "Copilot",
  "Azure",
  "NVIDIA",
  "Nvidia",
  "RTX PRO 6000",
  "RTX 5090",
  "RTX 4060",
  "H100",
  "H200",
  "B200",
  "Blackwell",
  "AMD",
  "TSMC",
  "Apple",
  "Amazon",
  "AWS",
  "Grok 4.8",
  "Grok",
  "xAI",
  "Tesla",
  "Optimus",
  "Seedance 3.0",
  "Seedance 2.6",
  "Seedance",
  "Seed-World 1.0",
  "Seed-World",
  "ByteDance",
  "Hunyuan",
  "Tencent",
  "Baidu",
  "Ernie",
  "Perplexity",
  "Cursor",
  "Replit",
  "Cline",
  "Codex",
  "Sora",
  "Ollama",
  "vLLM",
  "llama.cpp",
  "ComfyUI",
  "Hugging Face",
  "Transformers",
  "EmbeddingGemma",
  "Nemotron 3.5 Transcribe",
  "Nemotron",
  "PyTorch",
  "TensorFlow",
  "ONNX",
  "CUDA",
  "API",
  "SDK",
  "GPU",
  "TPU",
  "ASIC",
  "LLM",
  "MoE",
  "LoRA",
  "RAG",
  "MCP",
  "ASR",
  "Helium",
  "Titanium",
  "Helix",
  "Nano",
  "Flash",
  "Sol",
  "Astra",
  "GPT",
  "GLM",
].sort((a, b) => b.length - a.length);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const PROTECTED_RE = new RegExp(`\\b(?:${PROTECTED_TERMS.map(escapeRegex).join("|")})\\b`, "gi");

function hasChinese(text) {
  return /[\u4e00-\u9fff]/.test(String(text || ""));
}

function hashText(text) {
  return crypto.createHash("sha1").update(String(text)).digest("hex");
}

/**
 * 保留产品名、模型名、公司名与常见技术缩写，避免被机器译成“双子座氦气”“奥拉玛”之类。
 */
export function maskProtectedTerms(text) {
  const map = new Map();
  const masked = String(text || "").replace(PROTECTED_RE, (match) => {
    const existing = map.get(match);
    if (existing) return existing;
    // 稀有字母数字 token：在线翻译、Argos、transformers.js 都能原样保留，避免下划线被 NMT 改坏。
    const placeholder = `QZXP${map.size}QZX`;
    map.set(match, placeholder);
    return placeholder;
  });
  return { masked, map };
}

function restoreProtectedTerms(text, map) {
  let restored = String(text || "");
  let missing = false;
  for (const [term, placeholder] of map) {
    if (restored.includes(placeholder)) restored = restored.split(placeholder).join(term);
    else missing = true;
  }
  return { restored, missing };
}

/**
 * 把 HTML 正文变成带段落结构的纯文本；用于文章全文入库与详情阅读。
 */
export function htmlToText(input) {
  let text = String(input || "").replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  text = text.replace(/<\/(p|div|section|article|h[1-6]|li|blockquote|tr|figcaption)>/gi, "\n\n");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  // 行内标签不插入空格，避免把 you’re 拆成 “you’ re”。
  text = text.replace(/<\/?(?:span|strong|em|b|i|u|a|mark|small|sup|sub|code|abbr|time|font|label)\b[^>]*>/gi, "");
  text = decodeEntities(text);
  text = text.replace(/<[^>]+>/g, " ");
  text = decodeEntities(text);
  return text
    .split(/\n+/)
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

/**
 * 中文排版收束：中文标点前后不留空格，中文与拉丁字母之间保留一个空格。
 */
export function normalizeChinese(text) {
  return decodeEntities(String(text || ""))
    .replace(/\u200b/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([，。！？；：、])/g, "$1")
    .replace(/([，。！？；：、])\s*/g, "$1")
    .replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, "$1 $2")
    .replace(/([A-Za-z0-9])([\u4e00-\u9fff])/g, "$1 $2")
    .replace(/(\d)\.(?=[A-Z][a-z])/g, "$1. ")
    .trim();
}

/**
 * 机器初译 → 报纸标题的轻度润色；不改产品名，也不编造原文之外的事实。
 */
export function polishTitle(text) {
  let title = normalizeChinese(text);
  title = title.replace(/(\d+)。/g, "$1. ");
  title = title.replace(/^(隆重推出|隆重介绍|推出|介绍)\s*/, "发布 ");
  const supported = title.match(/^发布\s*(?:带有|拥有|配备|支持|具有)(.+?)的\s*(.+)$/);
  if (supported) title = `${supported[2]} 发布：支持${supported[1]}`;
  const bio = title.match(/^发布用于(.+?)的\s*(.+)$/);
  if (bio) title = `${bio[2]} ${bio[1]}版发布`;
  title = title.replace(/^发布\s+/, "发布");
  title = title.replace(/线束适配器/g, "适配器");
  title = title.replace(/代理式?编码/g, "智能体编程");
  title = title.replace(/合法人工智能/g, "法律 AI");
  title = title.replace(/最好的/g, "最佳");
  title = title.replace(/^生物医学介绍\s*(.+)$/g, "$1 生物医学版发布");
  title = title.replace(/\s*[。.]\s*$/, "");
  return title.trim();
}

export function snippetForSummary(text, max = 230) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return truncate(clean, max);
}

function publicHttpUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href;
  } catch {
    return "";
  }
}

function unescapeUnicodeEscapes(value) {
  return String(value || "").replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function isGoogleNewsUrl(value) {
  return /^https?:\/\/news\.google\.com\//i.test(String(value || ""));
}

function makeFetcher(referer) {
  return (url) =>
    fetch(url, {
      redirect: "follow",
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        ...(referer ? { Referer: referer } : {}),
      },
      signal: AbortSignal.timeout(25000),
    });
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor++;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        results[index] = { __error: error };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function resolveOneUrl(item, urlCache, log) {
  const original = item.url;
  if (!isGoogleNewsUrl(original)) {
    return { resolvedUrl: original, originalUrl: original, cache: "direct" };
  }
  const existing = urlCache[original];
  if (existing) {
    const age = Date.now() - new Date(existing.at).getTime();
    const ttl = existing.url ? URL_CACHE_DAYS * 86400000 : 6 * 3600000;
    if (age < ttl) return { resolvedUrl: existing.url || "", originalUrl: original, cache: "hit" };
  }
  try {
    const decoded = await googleNewsDecoder.decode(original);
    if (!decoded?.status || !decoded.decoded_url) {
      throw new Error(decoded?.message || "decoder returned empty URL");
    }
    const resolved = publicHttpUrl(unescapeUnicodeEscapes(decoded.decoded_url));
    if (!resolved) throw new Error("decoder returned invalid URL");
    urlCache[original] = { url: resolved, at: new Date().toISOString() };
    return { resolvedUrl: resolved, originalUrl: original, cache: "decoded" };
  } catch (error) {
    urlCache[original] = { url: "", at: new Date().toISOString(), error: truncate(error.message, 120) };
    log(`  [url] 解析失败：${truncate(item.title, 28)} · ${truncate(error.message, 80)}`);
    return { resolvedUrl: "", originalUrl: original, cache: "error" };
  }
}

async function extractOne(item, articleCache, log) {
  const url = item.url;
  if (!url) return { ok: false, error: "没有可解析的原文地址" };
  const hit = articleCache[url];
  if (hit && Date.now() - hit.fetchedAtMs < ARTICLE_CACHE_HOURS * 3600000) {
    if (hit.ok) return { ...hit, cache: "hit" };
  }
  const fetcher = makeFetcher(isGoogleNewsUrl(item.originalUrl) ? "https://www.google.com/" : "");
  let article = null;
  let errorMessage = "";
  try {
    article = await extract(url, {}, fetcher);
  } catch (error) {
    errorMessage = error.message || String(error);
  }

  let text = htmlToText(article?.content || "");
  let engine = "article-extractor";
  const rssFallbackMin = Math.max(MIN_CHARS, 400);
  if (text.length < MIN_CHARS) {
    const fallback = htmlToText(item.rssText || "");
    if (fallback.length >= rssFallbackMin) {
      text = fallback;
      engine = "rss-fallback";
    }
  }
  if (text.length < MIN_CHARS) {
    const result = {
      ok: false,
      fetchedAt: new Date().toISOString(),
      fetchedAtMs: Date.now(),
      error: errorMessage || `正文过短（${text.length} 字符）`,
    };
    articleCache[url] = result;
    log(`  [全文] 跳过：${truncate(item.title, 30)} · ${truncate(result.error, 70)}`);
    return result;
  }

  const result = {
    ok: true,
    fetchedAt: new Date().toISOString(),
    fetchedAtMs: Date.now(),
    engine,
    fullText: text,
    chars: text.length,
    articleTitle: article?.title || "",
    author: article?.author || "",
    publishedAt: article?.published || "",
    siteName: article?.siteName || "",
    cache: "fresh",
  };
  articleCache[url] = result;
  return result;
}

let lastTranslateAt = 0;

async function politeWait(ms = 650) {
  const wait = Math.max(0, ms - (Date.now() - lastTranslateAt));
  if (wait) await sleep(wait);
  lastTranslateAt = Date.now();
}

async function myMemoryTranslate(text) {
  const emailParam = MYMEMORY_EMAIL ? `&de=${encodeURIComponent(MYMEMORY_EMAIL)}` : "";
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|zh-CN${emailParam}`;
  const response = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`MyMemory HTTP ${response.status}`);
  const payload = await response.json();
  const translated = payload?.responseData?.translatedText;
  if (!translated || /MYMEMORY WARNING/i.test(translated) || payload?.quotaFinished) {
    throw new Error("MyMemory quota exhausted");
  }
  return decodeEntities(translated);
}

async function googleApiTranslate(text) {
  const result = await googleTranslate(text, { from: "en", to: "zh-CN" });
  if (!result?.text) throw new Error("Google translate returned empty result");
  return result.text;
}

async function translateCached(text, cache) {
  const key = hashText(text);
  const hit = cache[key];
  if (hit && Date.now() - new Date(hit.at).getTime() < TRANSLATE_CACHE_DAYS * 86400000) {
    return { text: hit.text, engine: hit.engine, cached: true };
  }
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    await politeWait(650);
    try {
      const translated = await googleApiTranslate(text);
      cache[key] = { text: translated, engine: "node-google-translator", at: new Date().toISOString() };
      return { text: translated, engine: "node-google-translator", cached: false };
    } catch (error) {
      lastError = error;
    }
    await politeWait(650);
    try {
      const translated = await myMemoryTranslate(text);
      cache[key] = { text: translated, engine: "mymemory", at: new Date().toISOString() };
      return { text: translated, engine: "mymemory", cached: false };
    } catch (error) {
      lastError = error;
    }
    await sleep(1200 * (attempt + 1));
  }
  throw new Error(`翻译失败：${lastError?.message || "unknown"}`);
}

/**
 * 保留产品名 → 机器初译 → 还原产品名；如果占位符被翻坏，则退回不保护的产品名直译。
 */
export async function translateProtected(text, cache) {
  const { masked, map } = maskProtectedTerms(text);
  const first = await translateCached(masked, cache);
  const { restored, missing } = restoreProtectedTerms(first.text, map);
  if (!missing) return { text: restored, engine: first.engine };
  const fallback = await translateCached(text, cache);
  return { text: fallback.text, engine: fallback.engine };
}

function pruneCache(cache, ttlMs, timestampKey) {
  const now = Date.now();
  const result = {};
  for (const [key, value] of Object.entries(cache || {})) {
    const stamp = value?.at || value?.fetchedAt;
    if (!stamp) continue;
    if (now - new Date(stamp).getTime() <= ttlMs) result[key] = value;
  }
  return result;
}

/**
 * 对候选线索做完整流程：Google News 还原 → 原文抓取/正文抽取 → 保留产品名的翻译。
 * 任何拿不到正文或翻不出来的条目都返回在 dropped 中，不进入版面。
 */
export async function enrichCandidates({ items, now = new Date(), log = () => {} } = {}) {
  const urlCache = (await readJson(URL_CACHE_PATH, {})) || {};
  const articleCache = (await readJson(ARTICLE_CACHE_PATH, {})) || {};
  const translateCache = (await readJson(TRANSLATE_CACHE_PATH, {})) || {};

  log(`开始读原文：${items.length} 条候选，Google News 链接先还原，再抽取正文。`);

  const resolved = await mapLimit(items, 4, async (item) => {
    const resolution = await resolveOneUrl(item, urlCache, log);
    item.resolvedUrl = resolution.resolvedUrl;
    item.originalUrl = resolution.originalUrl;
    if (resolution.resolvedUrl && resolution.resolvedUrl !== resolution.originalUrl) {
      item.url = resolution.resolvedUrl;
      item.sourcePageUrl = resolution.resolvedUrl;
      for (const source of item.sources || []) {
        if (source.url === resolution.originalUrl) source.url = resolution.resolvedUrl;
      }
    }
    return item;
  });

  const extracted = await mapLimit(resolved, 4, async (item) => {
    if (!item?.resolvedUrl) {
      return { item, result: { ok: false, error: "原文地址解析失败" } };
    }
    const result = await extractOne(item, articleCache, log);
    return { item, result };
  });

  const fullTexts = [];
  const dropped = [];
  for (const entry of extracted) {
    if (!entry?.item) continue;
    if (!entry.result?.ok) {
      dropped.push({
        id: entry.item.id,
        title: entry.item.title,
        sourceName: entry.item.sourceName,
        reason: truncate(entry.result?.error || "正文抓取失败", 120),
      });
      continue;
    }
    const item = entry.item;
    item.fullTextText = entry.result.fullText;
    item.fullTextMeta = {
      chars: entry.result.chars,
      engine: entry.result.engine,
      fetchedAt: entry.result.fetchedAt,
      author: entry.result.author || "",
      articleTitle: entry.result.articleTitle || "",
      siteName: entry.result.siteName || "",
      publishedAt: entry.result.publishedAt || "",
    };
    if (item.summaryIsFallback || !item.summary) {
      item.summary = snippetForSummary(entry.result.fullText, 240);
    }
    fullTexts.push(item);
  }

  log(`原文抽取完成：${fullTexts.length}/${items.length} 条有完整正文，${dropped.length} 条未过关。`);
  log(`开始译笔：非中文标题/摘要会逐条翻译，产品名、模型名与常见缩写按原文保留。`);

  const committed = [];
  let translatedCount = 0;
  for (const item of fullTexts) {
    try {
      const titleNeedsTranslation = !hasChinese(item.title);
      const summaryNeedsTranslation = item.summary && !hasChinese(item.summary);
      let titleZh = "";
      let summaryZh = "";
      let titleEngine = "";
      let summaryEngine = "";
      if (titleNeedsTranslation) {
        const translated = await translateProtected(item.title, translateCache);
        titleZh = polishTitle(translated.text);
        titleEngine = translated.engine;
        if (!titleZh) throw new Error("标题翻译为空");
        if (titleZh === item.title) titleZh = "";
      }
      if (summaryNeedsTranslation) {
        const translated = await translateProtected(snippetForSummary(item.summary, 420), translateCache);
        summaryZh = normalizeChinese(translated.text);
        summaryEngine = translated.engine;
        if (!summaryZh) throw new Error("摘要翻译为空");
      }
      if (titleNeedsTranslation || summaryNeedsTranslation) {
        translatedCount += 1;
        item.titleZh = titleZh;
        item.summaryZh = summaryZh;
        item.translation = {
          engine: titleEngine || summaryEngine,
          titleEngine,
          summaryEngine,
          translatedAt: new Date().toISOString(),
          policy: "产品名、模型名与缩写从原文；标题经报纸式轻度润色",
        };
      }
      item.fullText = {
        available: true,
        chars: item.fullTextMeta.chars,
        engine: item.fullTextMeta.engine,
        fetchedAt: item.fullTextMeta.fetchedAt,
        articleId: item.id,
        preview: truncate(item.fullTextText, 1400),
      };
      committed.push(item);
    } catch (error) {
      dropped.push({
        id: item.id,
        title: item.title,
        sourceName: item.sourceName,
        reason: `翻译未完成：${truncate(error.message, 90)}`,
      });
      log(`  [译笔] 跳过：${truncate(item.title, 30)} · ${truncate(error.message, 70)}`);
    }
  }

  // 文章全文与缓存分开保存：issue 只拿预览，完整正文按需从 /api/article 读取。
  for (const item of committed) {
    const article = {
      id: item.id,
      title: item.title,
      titleZh: item.titleZh || "",
      summary: item.summary,
      summaryZh: item.summaryZh || "",
      url: item.url,
      sourceName: item.sourceName,
      sourceType: item.sourceType,
      publishedAt: item.publishedAt,
      language: item.language,
      fullText: item.fullTextText,
      chars: item.fullTextMeta.chars,
      engine: item.fullTextMeta.engine,
      fetchedAt: item.fullTextMeta.fetchedAt,
      author: item.fullTextMeta.author,
      siteName: item.fullTextMeta.siteName,
      translation: item.translation || null,
    };
    await saveArticle(item.id, article);
    delete item.fullTextText;
    delete item.fullTextMeta;
    delete item.rssText;
  }

  await writeJsonAtomic(URL_CACHE_PATH, pruneCache(urlCache, URL_CACHE_DAYS * 86400000, "at"));
  await writeJsonAtomic(ARTICLE_CACHE_PATH, pruneCache(articleCache, ARTICLE_CACHE_HOURS * 3600000, "fetchedAt"));
  await writeJsonAtomic(TRANSLATE_CACHE_PATH, pruneCache(translateCache, TRANSLATE_CACHE_DAYS * 86400000, "at"));

  log(`译笔完成：${translatedCount} 条外电完成中文标题/摘要，最终 ${committed.length} 条读完全文并进入版面。`);

  return {
    items: committed,
    dropped,
    stats: {
      candidateCount: items.length,
      fullTextCount: fullTexts.length,
      itemCount: committed.length,
      droppedCount: dropped.length,
      translatedCount,
      fetchedAt: new Date().toISOString(),
    },
  };
}
