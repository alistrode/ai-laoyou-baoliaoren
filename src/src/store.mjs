import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = path.join(ROOT, "data");
export const PUBLIC_DIR = path.join(ROOT, "public");
export const ARCHIVE_DIR = path.join(DATA_DIR, "archive");
export const REPORTS_DIR = path.join(DATA_DIR, "reports");
export const RAW_DIR = path.join(DATA_DIR, "raw");
export const ARTICLES_DIR = path.join(DATA_DIR, "articles");
export const ISSUE_PATH = path.join(DATA_DIR, "issue.json");
export const ISSUE_BACKUP_PATH = path.join(DATA_DIR, "issue.last-good.json");
export const PUBLIC_ISSUE_PATH = path.join(PUBLIC_DIR, "data", "issue.json");
export const RUNS_PATH = path.join(DATA_DIR, "collect-runs.json");

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

export async function readJson(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function writeTextAtomic(filePath, text) {
  await ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, text, "utf8");
  try {
    await fs.rename(tmp, filePath);
  } catch {
    await fs.rm(filePath, { force: true });
    await fs.rename(tmp, filePath);
  }
}

export async function writeJsonAtomic(filePath, value) {
  await writeTextAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

export function issueCoreIssues(issue) {
  const problems = [];
  if (!issue || typeof issue !== "object") return ["缺少 issue 对象"];
  if (!issue.meta?.date) problems.push("缺少日期");
  if (!issue.hero?.title) problems.push("缺少刊头");
  if (!issue.sections?.leak || !issue.sections?.gossip || !issue.sections?.tech) problems.push("缺少三栏");
  if (!Array.isArray(issue.items)) problems.push("缺少条目数组");
  if (!issue.schedule) problems.push("缺少日程");
  return problems;
}

export async function loadIssue(date = "") {
  if (date) {
    const archive = await readJson(path.join(ARCHIVE_DIR, `${date}.json`));
    if (archive && !issueCoreIssues(archive).length) return archive;
    return null;
  }
  const issue = await readJson(ISSUE_PATH);
  if (issue && !issueCoreIssues(issue).length) return issue;
  const backup = await readJson(ISSUE_BACKUP_PATH);
  if (backup && !issueCoreIssues(backup).length) return backup;
  return null;
}

export async function saveIssue(issue) {
  const problems = issueCoreIssues(issue);
  if (problems.length) throw new Error(`issue 完整性检查失败：${problems.join("、")}`);
  const date = issue.meta.date;
  const previous = await readJson(ISSUE_PATH);
  if (previous && !issueCoreIssues(previous).length && previous.meta?.date) {
    await writeJsonAtomic(ISSUE_BACKUP_PATH, previous);
  }
  await writeJsonAtomic(ISSUE_PATH, issue);
  await writeJsonAtomic(path.join(ARCHIVE_DIR, `${date}.json`), issue);
  await writeTextAtomic(path.join(REPORTS_DIR, `${date}.md`), issue.report?.markdown || "");
  await writeJsonAtomic(PUBLIC_ISSUE_PATH, issue);
  return issue;
}

export async function saveRawCollected(collected, date, nowIso) {
  const payload = {
    date,
    savedAt: nowIso,
    collectedAt: collected.collectedAt,
    stats: collected.stats,
    sources: collected.sources,
    items: collected.items,
  };
  await writeJsonAtomic(path.join(RAW_DIR, `${date}.json`), payload);
}

export async function listIssues() {
  const names = await fs.readdir(ARCHIVE_DIR).catch(() => []);
  const rows = [];
  for (const name of names.filter((entry) => entry.endsWith(".json"))) {
    const issue = await readJson(path.join(ARCHIVE_DIR, name));
    if (!issue || issueCoreIssues(issue).length) continue;
    rows.push({
      date: issue.meta.date,
      edition: issue.meta.edition,
      dateLabel: issue.meta.dateLabel,
      generatedAt: issue.meta.generatedAt,
      generatedAtLabel: issue.meta.generatedAtLabel,
      leadTitle: issue.lead?.title || "等待首轮采集",
      leadSummary: issue.lead?.summary || "",
      itemCount: issue.meta.stats?.itemCount || 0,
      verifiedCount: issue.meta.stats?.verifiedCount || 0,
      rumorCount: issue.meta.stats?.rumorCount || 0,
      keywords: issue.meta.keywords || [],
    });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return rows;
}

export async function loadReport(date) {
  const file = path.join(REPORTS_DIR, `${date}.md`);
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return null;
  }
}

export async function appendRun(run) {
  const runs = (await readJson(RUNS_PATH, [])) || [];
  runs.unshift(run);
  const trimmed = runs.slice(0, 60);
  await writeJsonAtomic(RUNS_PATH, trimmed);
  return trimmed;
}

export async function loadRuns() {
  return (await readJson(RUNS_PATH, [])) || [];
}

function safeArticleId(id) {
  return /^[a-z0-9_-]{3,90}$/i.test(String(id || ""));
}

export async function saveArticle(id, article) {
  if (!safeArticleId(id)) throw new Error("invalid article id");
  await writeJsonAtomic(path.join(ARTICLES_DIR, `${id}.json`), article);
  return id;
}

export async function loadArticle(id) {
  if (!safeArticleId(id)) return null;
  return readJson(path.join(ARTICLES_DIR, `${id}.json`));
}

export { ROOT };
