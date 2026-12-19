import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND, CALENDAR_SEED } from "./src/config.mjs";
import { nextSlot, recurringDayEvents, shanghaiDateKey, shanghaiDateTimeLabel, shanghaiTimeKey, decorateCalendar, localDateTimeToUtc } from "./src/time.mjs";
import { runDaily } from "./src/pipeline.mjs";
import {
  ROOT,
  PUBLIC_DIR,
  ISSUE_PATH,
  loadIssue,
  loadArticle,
  listIssues,
  loadReport,
  loadRuns,
} from "./src/store.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = BRAND.port;
const HOST = process.env.HOST || "127.0.0.1";
const SCHEDULER_ENABLED = process.env.DISABLE_SCHEDULER !== "1";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

let issue = null;
let issueMtimeMs = 0;
let collectInFlight = null;
let lastError = null;
let lastRun = null;
let schedulerTimer = null;
const attemptedSlots = new Set();

function json(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...extraHeaders,
  });
  res.end(body);
}

function errorJson(res, status, message, detail = null) {
  json(res, status, { ok: false, error: message, detail });
}

function liveIssue(source) {
  if (!source) return null;
  const now = new Date();
  const today = shanghaiDateKey(now);
  if (source.meta?.date !== today) return source;
  return {
    ...source,
    schedule: {
      ...source.schedule,
      nextRun: nextSlot(now, BRAND.collectTimes),
      todayEvents: recurringDayEvents(today, now),
      calendar: decorateCalendar(CALENDAR_SEED, now),
      serverNow: now.toISOString(),
    },
  };
}

/**
 * Windows 计划任务 / 命令行采集会绕过当前进程直接改写 data/issue.json。
 * 每次 API 请求前对一下 mtime，若外部已更新就重新读入，避免页面一直看旧内存副本。
 */
async function syncIssueFromDisk() {
  try {
    const stat = await fs.stat(ISSUE_PATH);
    if (!issue || stat.mtimeMs > issueMtimeMs) {
      const latest = await loadIssue();
      if (latest) {
        issue = latest;
        issueMtimeMs = stat.mtimeMs;
      }
    }
  } catch {
    // 文件暂时不存在时保留当前内存状态。
  }
}

function issueDigest(source) {
  if (!source) return null;
  return {
    date: source.meta.date,
    edition: source.meta.edition,
    generatedAt: source.meta.generatedAt,
    itemCount: source.meta.stats?.itemCount || 0,
    verifiedCount: source.meta.stats?.verifiedCount || 0,
    rumorCount: source.meta.stats?.rumorCount || 0,
    leadTitle: source.lead?.title || null,
  };
}

function startCollection(trigger = "manual", { force = false } = {}) {
  if (collectInFlight) return collectInFlight;
  lastError = null;
  collectInFlight = (async () => {
    const log = (line) => console.log(`[collect:${trigger}] ${line}`);
    const result = await runDaily({ trigger, log, force });
    issue = result.issue;
    lastRun = result.run;
    try {
      issueMtimeMs = (await fs.stat(ISSUE_PATH)).mtimeMs;
    } catch {
      issueMtimeMs = Date.now();
    }
    return result;
  })();
  collectInFlight
    .catch((error) => {
      lastError = error.message;
      console.error(`[collect:${trigger}] 失败：${error.message}`);
    })
    .finally(() => {
      collectInFlight = null;
    });
  return collectInFlight;
}

function checkScheduler(startup = false) {
  if (!SCHEDULER_ENABLED) return;
  const now = new Date();
  const today = shanghaiDateKey(now);
  const slots = BRAND.collectTimes
    .map((time) => ({
      key: `${today} ${time}`,
      time,
      at: localDateTimeToUtc(today, time),
    }))
    .sort((a, b) => a.at - b.at);

  if (!issue) {
    if (startup && !attemptedSlots.has("startup-no-issue")) {
      attemptedSlots.add("startup-no-issue");
      startCollection("startup");
    }
    return;
  }

  if (!startup) {
    for (const slot of slots) {
      const delta = now.getTime() - slot.at.getTime();
      if (delta >= 0 && delta < 5 * 60 * 1000 && !attemptedSlots.has(slot.key) && !collectInFlight) {
        attemptedSlots.add(slot.key);
        startCollection(`schedule-${slot.time}`);
      }
    }
    return;
  }

  // 启动时补跑：服务在采集时点之后才启动，或本地数据还停留在昨天。
  const latestPassed = [...slots].reverse().find((slot) => slot.at.getTime() <= now.getTime());
  const issueDate = issue.meta?.date;
  const lastCollected = issue.schedule?.lastCollectedAt ? new Date(issue.schedule.lastCollectedAt) : null;
  const needsCatchup =
    issueDate !== today || (latestPassed && lastCollected && lastCollected.getTime() < latestPassed.at.getTime());
  if (needsCatchup && latestPassed) {
    const key = `startup-${latestPassed.key}`;
    if (!attemptedSlots.has(key)) {
      attemptedSlots.add(key);
      console.log(`[scheduler] 检测到今日采集尚未完成（${latestPassed.time}），开始补跑`);
      startCollection("catch-up");
    }
  }
}

function staticPathFor(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const resolved = path.resolve(PUBLIC_DIR, relative);
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) return null;
  return resolved;
}

async function serveStatic(req, res, urlPathname) {
  const filePath = staticPathFor(urlPathname);
  if (!filePath) return errorJson(res, 403, "forbidden");
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return errorJson(res, 404, "not found");
    const ext = path.extname(filePath).toLowerCase();
    const data = await fs.readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": ext === ".html" || ext === ".json" || ext === ".js" || ext === ".css" ? "no-store" : "public, max-age=120",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    });
    res.end(data);
  } catch {
    errorJson(res, 404, "not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = requestUrl.pathname;

    if (pathname.startsWith("/api/") && !collectInFlight) {
      await syncIssueFromDisk();
    }

    if (pathname === "/api/health" && req.method === "GET") {
      const now = new Date();
      const latestRun = (await loadRuns())[0] || lastRun || null;
      return json(res, 200, {
        ok: true,
        service: BRAND.name,
        date: issue?.meta?.date || null,
        edition: issue?.meta?.edition || null,
        generatedAt: issue?.meta?.generatedAt || null,
        lastCollectedAt: issue?.meta?.collectedAt || null,
        collecting: Boolean(collectInFlight),
        lastError,
        issueReady: Boolean(issue),
        nextRun: nextSlot(now, BRAND.collectTimes),
        currentTime: now.toISOString(),
        scheduler: {
          enabled: SCHEDULER_ENABLED,
          times: BRAND.collectTimes,
          reportTime: BRAND.reportTime,
          timezone: BRAND.timezone,
          today: shanghaiDateKey(now),
          clock: shanghaiTimeKey(now),
        },
        lastRun: latestRun
          ? {
              id: latestRun.id,
              status: latestRun.status,
              trigger: latestRun.trigger,
              finishedAt: latestRun.finishedAt,
              stats: latestRun.stats,
              error: latestRun.error,
            }
          : null,
      });
    }

    if (pathname === "/api/issue" && req.method === "GET") {
      const date = requestUrl.searchParams.get("date");
      if (date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return errorJson(res, 400, "日期格式应为 YYYY-MM-DD");
        const archived = await loadIssue(date);
        if (!archived) return errorJson(res, 404, "没有找到这一期的日报");
        return json(res, 200, archived);
      }
      if (!issue) return errorJson(res, 503, "第一期还在路上，请稍后再试");
      return json(res, 200, liveIssue(issue));
    }

    if (pathname === "/api/issues" && req.method === "GET") {
      return json(res, 200, { ok: true, issues: await listIssues() });
    }

    if (pathname === "/api/runs" && req.method === "GET") {
      const runs = (await loadRuns()).slice(0, 20);
      return json(res, 200, { ok: true, runs });
    }

    if (pathname === "/api/schedule" && req.method === "GET") {
      const now = new Date();
      return json(res, 200, {
        ok: true,
        now: now.toISOString(),
        scheduler: {
          enabled: SCHEDULER_ENABLED,
          times: BRAND.collectTimes,
          reportTime: BRAND.reportTime,
          timezone: BRAND.timezone,
          nextRun: nextSlot(now, BRAND.collectTimes),
        },
        today: recurringDayEvents(shanghaiDateKey(now), now),
        calendar: decorateCalendar(CALENDAR_SEED, now),
        lastCollectedAt: issue?.schedule?.lastCollectedAt || null,
      });
    }

    if (pathname === "/api/report" && req.method === "GET") {
      const date = requestUrl.searchParams.get("date") || issue?.meta?.date;
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return errorJson(res, 400, "缺少合法的日期");
      const markdown = await loadReport(date);
      if (!markdown) return errorJson(res, 404, "这一期还没有生成日报");
      const download = requestUrl.searchParams.get("download") === "1";
      res.writeHead(200, {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Length": Buffer.byteLength(markdown),
        "Cache-Control": "no-store",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="ai-laoyou-${date}.md"`,
        "X-Content-Type-Options": "nosniff",
      });
      return res.end(markdown);
    }

    if (pathname === "/api/article" && req.method === "GET") {
      const id = requestUrl.searchParams.get("id") || "";
      const article = await loadArticle(id);
      if (!article) return errorJson(res, 404, "这篇原文尚未入库");
      return json(res, 200, { ok: true, article });
    }

    if (pathname === "/api/collect" && req.method === "POST") {
      const wait = requestUrl.searchParams.get("wait") === "1";
      const force = requestUrl.searchParams.get("force") === "1";
      const existing = Boolean(collectInFlight);
      const promise = startCollection("manual", { force });
      if (!wait) {
        return json(res, 202, {
          ok: true,
          started: true,
          alreadyRunning: existing,
          message: "老友已经出门打听，采集完成后页面会自动更新。",
        });
      }
      try {
        const result = await promise;
        return json(res, 200, { ok: true, ...issueDigest(result.issue), run: result.run });
      } catch (error) {
        return errorJson(res, 500, error.message);
      }
    }

    if (pathname.startsWith("/api/")) {
      return errorJson(res, 404, "没有这个接口");
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return errorJson(res, 405, "method not allowed");
    }
    return serveStatic(req, res, pathname);
  } catch (error) {
    console.error("[server] 未处理异常", error);
    return errorJson(res, 500, "服务器内部错误", error.message);
  }
});

async function boot() {
  issue = await loadIssue();
  try {
    issueMtimeMs = (await fs.stat(ISSUE_PATH)).mtimeMs;
  } catch {
    issueMtimeMs = 0;
  }
  const runs = await loadRuns();
  lastRun = runs[0] || null;
  if (issue) {
    console.log(`[boot] 已加载 ${issue.meta.date} 第 ${issue.meta.edition} 期，${issue.meta.stats?.itemCount || 0} 条线索`);
  } else {
    console.log("[boot] 尚未生成内参，启动后会自动采集");
  }
  server.listen(PORT, HOST, () => {
    console.log(`${BRAND.name} 已上线：http://${HOST}:${PORT}`);
    console.log(`[scheduler] 每日采集 ${BRAND.collectTimes.join(" / ")}（${BRAND.timezone}），状态：${SCHEDULER_ENABLED ? "开启" : "关闭"}`);
    setTimeout(() => checkScheduler(true), 1200);
    schedulerTimer = setInterval(() => checkScheduler(false), 30 * 1000);
  });
}

boot().catch((error) => {
  console.error("[boot] 启动失败", error);
  process.exitCode = 1;
});

process.on("SIGINT", () => {
  if (schedulerTimer) clearInterval(schedulerTimer);
  server.close(() => process.exit(0));
});
process.on("SIGTERM", () => {
  if (schedulerTimer) clearInterval(schedulerTimer);
  server.close(() => process.exit(0));
});
