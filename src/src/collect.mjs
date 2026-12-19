import {
  BRAND,
  GITHUB_REPOS,
  HN_QUERIES,
  NEWS_QUERIES,
  RSS_SOURCES,
} from "./config.mjs";
import {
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
} from "./classify.mjs";
import { dedupeFeedItems, fetchJson, fetchText, parseFeed, stripHtml, truncate } from "./rss.mjs";

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor++;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        results[index] = { error };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function stripSourceSuffix(title, sourceName) {
  const clean = String(title || "").trim();
  if (!sourceName) return clean;
  const suffix = ` - ${sourceName}`;
  return clean.endsWith(suffix) ? clean.slice(0, -suffix.length).trim() : clean;
}

function cleanupTitle(title) {
  return String(title || "")
    .replace(/[?_｜|]\s*(滚动新闻|滚动|财经|科技|热点|要闻)(?:_[^。！？!?]*)?$/i, "")
    .replace(/(?:财经新闻Financial News|Financial News)$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function inWindow(publishedAt, now, hours) {
  if (!publishedAt) return true;
  const time = new Date(publishedAt).getTime();
  if (!Number.isFinite(time)) return true;
  return now.getTime() - time <= hours * 3600 * 1000;
}

function buildItem(raw, source, now) {
  const rssContent = String(raw.contentText || "");
  const rssDescription = String(raw.description || "");
  const rssText =
    rssContent.length >= 400 && rssContent.length > rssDescription.length * 1.25 ? rssContent : "";
  const base = {
    title: cleanupTitle(raw.title || ""),
    url: canonicalUrl(raw.url || ""),
    sourceId: source.id,
    sourceName: raw.sourceName || source.name,
    sourceType: source.type,
    sourceUrl: raw.sourceUrl || source.url,
    publishedAt: raw.publishedAt || null,
    fetchedAt: now.toISOString(),
    summary: raw.summary || "",
    description: raw.description || "",
    rssText,
    points: raw.points || 0,
    comments: raw.comments || 0,
    weight: source.weight || 3,
    language: raw.language || (/[一-龥]/.test(raw.title || "") ? "zh" : "en"),
    discussionUrl: raw.discussionUrl || "",
  };
  if (!base.title || base.title.length < 8) return null;
  if (shouldSkipItem(base)) return null;

  const { category, scores } = classifyCategory(base);
  base.category = category;
  base.scoreSignals = scores;
  base.tags = extractTags(base);
  base.entities = extractEntities(base);
  base.confidence = confidenceFor(base).key;
  base.score = signalScore(base, { weight: base.weight });
  base.id = makeId(category, `${base.url}|${base.title}`);
  return base;
}

async function collectRssSource(source, context) {
  const started = Date.now();
  try {
    const xml = await fetchText(source.feed, { timeoutMs: 18000, retries: 1 });
    const parsed = dedupeFeedItems(parseFeed(xml));
    const recent = parsed
      .filter((item) => inWindow(item.publishedAt, context.now, BRAND.windowHours + 24))
      .filter((item) => !source.requireAI || isAIRelevant(item.title))
      .sort((a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0))
      .slice(0, source.max);

    const items = [];
    for (const feedItem of recent) {
      const summary = cleanSummary(feedItem.title, feedItem.description, feedItem.sourceName);
      const item = buildItem(
        {
          ...feedItem,
          url: feedItem.link,
          summary,
          description: feedItem.description,
          language: /[一-龥]/.test(feedItem.title) ? "zh" : "en",
        },
        { ...source, url: source.feed },
        context.now,
      );
      if (item) items.push(item);
    }
    return {
      items,
      source: {
        id: source.id,
        name: source.name,
        type: source.type,
        kind: "rss",
        url: source.feed,
        status: "ok",
        count: items.length,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: null,
      },
    };
  } catch (error) {
    return {
      items: [],
      source: {
        id: source.id,
        name: source.name,
        type: source.type,
        kind: "rss",
        url: source.feed,
        status: "error",
        count: 0,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: truncate(error.message, 180),
      },
    };
  }
}

function googleNewsUrl(query, lang) {
  const params = new URLSearchParams({
    q: query,
    hl: lang === "zh" ? "zh-CN" : "en-US",
    gl: lang === "zh" ? "CN" : "US",
    ceid: lang === "zh" ? "CN:zh-Hans" : "US:en",
  });
  return `https://news.google.com/rss/search?${params.toString()}`;
}

async function collectNewsQuery(query, context) {
  const started = Date.now();
  const feedUrl = googleNewsUrl(query.query, query.lang);
  try {
    const xml = await fetchText(feedUrl, { timeoutMs: 18000, retries: 1 });
    const parsed = dedupeFeedItems(parseFeed(xml));
    const items = [];
    for (const entry of parsed) {
      if (items.length >= query.max) break;
      if (!inWindow(entry.publishedAt, context.now, BRAND.windowHours + 12)) continue;
      const sourceName = entry.sourceName || "";
      const title = stripSourceSuffix(entry.title, sourceName);
      if (!isAIRelevant(title)) continue;
      const summary = cleanSummary(title, entry.description, sourceName);
      const item = buildItem(
        {
          title,
          url: entry.link,
          description: entry.description,
          summary,
          sourceName: sourceName || "Google News",
          sourceUrl: entry.sourceUrl || "https://news.google.com/",
          publishedAt: entry.publishedAt,
          language: query.lang === "zh" ? "zh" : /[一-龥]/.test(title) ? "zh" : "en",
        },
        {
          id: `gnews-${query.id}`,
          name: `Google News · ${query.label}`,
          type: "media",
          url: feedUrl,
          weight: 3,
        },
        context.now,
      );
      if (item) items.push(item);
    }
    return {
      items,
      source: {
        id: `gnews-${query.id}`,
        name: `Google News · ${query.label}`,
        type: "media",
        kind: "search",
        url: feedUrl,
        status: "ok",
        count: items.length,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: null,
      },
    };
  } catch (error) {
    return {
      items: [],
      source: {
        id: `gnews-${query.id}`,
        name: `Google News · ${query.label}`,
        type: "media",
        kind: "search",
        url: feedUrl,
        status: "error",
        count: 0,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: truncate(error.message, 180),
      },
    };
  }
}

async function collectGithubRelease(repo, context) {
  const started = Date.now();
  const feedUrl = `https://github.com/${repo.repo}/releases.atom`;
  try {
    const xml = await fetchText(feedUrl, { timeoutMs: 15000, retries: 1 });
    const entries = dedupeFeedItems(parseFeed(xml))
      .filter((entry) => inWindow(entry.publishedAt, context.now, BRAND.windowHours + 48))
      .slice(0, 2);
    const items = [];
    for (const entry of entries) {
      const summary = truncate(entry.description.replace(/\s+/g, " "), 180) || `${repo.name} 发布了新的版本。`;
      const item = buildItem(
        {
          title: `${repo.name} 发布 ${entry.title}`,
          url: entry.link,
          description: entry.description,
          summary,
          publishedAt: entry.publishedAt,
          sourceName: `${repo.name} Releases`,
          sourceUrl: feedUrl,
          language: /[一-龥]/.test(entry.description) ? "zh" : "en",
        },
        {
          id: `github-${repo.repo.replace(/\W+/g, "-")}`,
          name: `${repo.name} Releases`,
          type: "code",
          url: feedUrl,
          weight: repo.weight,
        },
        context.now,
      );
      if (item) {
        item.tags = Array.from(new Set(["推理部署", "开源权重", ...item.tags])).slice(0, 4);
        item.confidence = "confirmed";
        items.push(item);
      }
    }
    return {
      items,
      source: {
        id: `github-${repo.repo.replace(/\W+/g, "-")}`,
        name: `${repo.name} Releases`,
        type: "code",
        kind: "code",
        url: feedUrl,
        status: "ok",
        count: items.length,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: null,
      },
    };
  } catch (error) {
    return {
      items: [],
      source: {
        id: `github-${repo.repo.replace(/\W+/g, "-")}`,
        name: `${repo.name} Releases`,
        type: "code",
        kind: "code",
        url: feedUrl,
        status: "error",
        count: 0,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: truncate(error.message, 180),
      },
    };
  }
}

async function collectHnQuery(query, context) {
  const started = Date.now();
  const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query.query)}&tags=story&hitsPerPage=30`;
  try {
    const payload = await fetchJson(url, { timeoutMs: 15000, retries: 1 });
    const hits = Array.isArray(payload.hits) ? payload.hits : [];
    const items = [];
    const seen = new Set();
    for (const hit of hits) {
      if (items.length >= query.max) break;
      const title = String(hit.title || "").trim();
      const objectId = hit.objectID;
      const hnUrl = `https://news.ycombinator.com/item?id=${objectId}`;
      const externalUrl = hit.url || hnUrl;
      if (!title || seen.has(canonicalUrl(externalUrl))) continue;
      const publishedAt = hit.created_at || (hit.created_at_i ? new Date(hit.created_at_i * 1000).toISOString() : null);
      if (!inWindow(publishedAt, context.now, BRAND.windowHours)) continue;
      if (!isAIRelevant(title)) continue;
      const points = Number(hit.points || 0);
      const comments = Number(hit.num_comments || 0);
      const summary = `Hacker News 上已有 ${points} 分、${comments} 条讨论，正在聊「${title}」。`;
      const item = buildItem(
        {
          title,
          url: externalUrl,
          summary,
          description: stripHtml(hit.story_text || "").slice(0, 400),
          publishedAt,
          sourceName: "Hacker News",
          sourceUrl: hnUrl,
          discussionUrl: hnUrl,
          points,
          comments,
          language: /[一-龥]/.test(title) ? "zh" : "en",
        },
        {
          id: "hacker-news",
          name: "Hacker News",
          type: "community",
          url: hnUrl,
          weight: 3,
        },
        context.now,
      );
      if (item) {
        seen.add(canonicalUrl(externalUrl));
        items.push(item);
      }
    }
    return {
      items,
      source: {
        id: `hn-${query.id}`,
        name: query.label,
        type: "community",
        kind: "community",
        url,
        status: "ok",
        count: items.length,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: null,
      },
    };
  } catch (error) {
    return {
      items: [],
      source: {
        id: `hn-${query.id}`,
        name: query.label,
        type: "community",
        kind: "community",
        url,
        status: "error",
        count: 0,
        fetchedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        error: truncate(error.message, 180),
      },
    };
  }
}

/**
 * 采集所有公开来源。单个来源失败不会中断整轮。
 */
export async function collectSources({ now = new Date(), log = () => {} } = {}) {
  const context = { now };
  const jobs = [];

  for (const source of RSS_SOURCES) {
    jobs.push({
      id: source.id,
      run: async () => collectRssSource(source, context),
    });
  }
  for (const repo of GITHUB_REPOS) {
    jobs.push({
      id: `github-${repo.repo}`,
      run: async () => collectGithubRelease(repo, context),
    });
  }
  for (const query of NEWS_QUERIES) {
    jobs.push({
      id: `gnews-${query.id}`,
      run: async () => collectNewsQuery(query, context),
    });
  }
  for (const query of HN_QUERIES) {
    jobs.push({
      id: `hn-${query.id}`,
      run: async () => collectHnQuery(query, context),
    });
  }

  log(`开始采集：${jobs.length} 个公开来源，时间窗 ${BRAND.windowHours} 小时`);
  const started = Date.now();
  const results = await mapLimit(jobs, 6, async (job) => {
    const result = await job.run();
    const status = result?.source?.status === "ok" ? `ok ${result.source.count}` : `失败 ${result?.source?.error || "unknown"}`;
    log(`  [${job.id}] ${status}`);
    return result;
  });

  const items = [];
  const sources = [];
  for (const result of results) {
    if (!result) continue;
    if (result.error) {
      sources.push({
        id: "unknown",
        name: "unknown",
        type: "media",
        kind: "unknown",
        url: "",
        status: "error",
        count: 0,
        fetchedAt: new Date().toISOString(),
        durationMs: 0,
        error: truncate(result.error.message || String(result.error), 180),
      });
      continue;
    }
    if (Array.isArray(result.items)) items.push(...result.items);
    if (result.source) sources.push(result.source);
  }

  const success = sources.filter((source) => source.status === "ok");
  const failed = sources.filter((source) => source.status !== "ok");
  const stats = {
    jobCount: jobs.length,
    sourceOk: success.length,
    sourceError: failed.length,
    rawCount: items.length,
    elapsedMs: Date.now() - started,
  };
  log(`采集完成：${success.length}/${sources.length} 个来源成功，得到 ${items.length} 条原始线索，用时 ${(stats.elapsedMs / 1000).toFixed(1)}s`);
  return { items, sources, stats, collectedAt: now.toISOString() };
}
