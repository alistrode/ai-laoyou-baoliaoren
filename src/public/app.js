(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const state = {
    issue: null,
    itemMap: new Map(),
    archiveIssues: [],
    latestDate: null,
    requestedDate: new URLSearchParams(location.search).get("date") || "",
    health: null,
    nextRun: null,
    nextRunAt: null,
    isRefreshing: false,
    scheduledWatchKey: null,
    slotTimer: null,
    clockTimer: null,
    healthTimer: null,
    pollTimer: null,
    dialogItem: null,
    dialogArticle: null,
    dialogExpanded: false,
    theme: "light",
  };

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
      switch (character) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        case "'":
          return "&#39;";
        default:
          return character;
      }
    });
  }

  function safeUrl(value) {
    if (!value) return "";
    try {
      const url = new URL(String(value), location.origin);
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      return url.href;
    } catch {
      return "";
    }
  }

  function fmtDateTime(iso) {
    if (!iso) return "时间未标注";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "时间未标注";
    const parts = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .reduce((acc, part) => {
        acc[part.type] = part.value;
        return acc;
      }, {});
    return `${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
  }

  function isoDateInShanghai(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .reduce((acc, part) => {
        acc[part.type] = part.value;
        return acc;
      }, {});
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function dateKeyParts(dateKey) {
    const [year, month, day] = String(dateKey || "").split("-").map(Number);
    return { year, month, day };
  }

  function fmtClockTime(iso) {
    if (!iso) return "—";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
  }

  function itemTitle(item) {
    return item?.titleZh || item?.title || "";
  }

  function itemSummary(item) {
    return item?.summaryZh || item?.summary || "";
  }

  function confidenceClass(item) {
    return ["confirmed", "reported", "rumor"].includes(item?.confidence) ? item.confidence : "reported";
  }

  function confidenceLabel(item) {
    const fallback = {
      confirmed: "官方发布 / 多源对读",
      reported: "原文已阅",
      rumor: "单一信源",
    };
    return item?.confidenceLabel || fallback[confidenceClass(item)] || "原文已阅";
  }

  function stamp(item, extraClass = "") {
    return `<span class="stamp ${confidenceClass(item)} ${extraClass}">${esc(item?.confidenceShort || confidenceLabel(item))}</span>`;
  }

  function tagsHtml(tags, limit = 4, accentFirst = true) {
    return (tags || [])
      .slice(0, limit)
      .map((tag, index) => `<span class="tag-chip${accentFirst && index === 0 ? " accent" : ""}">${esc(tag)}</span>`)
      .join("");
  }

  function entitiesHtml(entities, className = "tag-chip") {
    return (entities || [])
      .slice(0, 5)
      .map((entity) => `<span class="${className}">${esc(entity)}</span>`)
      .join("");
  }

  function setText(selector, text) {
    const element = $(selector);
    if (element) element.textContent = text;
  }

  function formatCountdown(target, now = Date.now()) {
    if (!target) return "—";
    const delta = new Date(target).getTime() - now;
    if (delta <= 0) return "即将开始";
    const totalMinutes = Math.round(delta / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours >= 24) return `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`;
    return hours > 0 ? `${hours} 小时 ${minutes} 分` : `${minutes} 分钟`;
  }

  function engineLabel(engine) {
    if (!engine) return "机器初译";
    if (engine.includes("mymemory")) return "MyMemory 初译";
    if (engine.includes("google")) return "Google 初译";
    return "机器初译";
  }

  function fullTextEngineLabel(engine) {
    const value = String(engine || "");
    if (value.includes("article-extractor")) return "正文抽取器";
    if (value.includes("rss")) return "RSS 正文";
    return value || "原文";
  }

  function toast(message, isError = false) {
    const stack = $("#toastStack");
    if (!stack) return;
    const node = document.createElement("div");
    node.className = `toast${isError ? " is-error" : ""}`;
    node.textContent = message;
    stack.appendChild(node);
    window.setTimeout(() => {
      node.classList.add("is-out");
      window.setTimeout(() => node.remove(), 260);
    }, 4200);
  }

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, { cache: "no-store", ...options });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      throw new Error(payload?.error || `请求失败（HTTP ${response.status}）`);
    }
    return payload;
  }

  /* ------------------------------------------------------------------------
     Theme / clock
     ------------------------------------------------------------------------ */

  function applyTheme(theme) {
    state.theme = theme === "night" ? "night" : "light";
    document.documentElement.dataset.theme = state.theme;
    const button = $("#themeBtn");
    if (button) {
      button.textContent = state.theme === "night" ? "昼" : "夜";
      button.setAttribute("aria-label", state.theme === "night" ? "切换到昼读" : "切换到夜读");
    }
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", state.theme === "night" ? "#232a2e" : "#f0f5f7");
    try {
      localStorage.setItem("laoyou-theme", state.theme);
    } catch {
      // localStorage 不可用时不影响切换。
    }
  }

  function initTheme() {
    const requested = new URLSearchParams(location.search).get("theme");
    if (requested === "night" || requested === "light") {
      applyTheme(requested);
      return;
    }
    let saved = "";
    try {
      saved = localStorage.getItem("laoyou-theme") || "";
    } catch {
      saved = "";
    }
    applyTheme(saved === "night" ? "night" : "light");
  }

  function tickClock() {
    const now = new Date();
    const time = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(now);
    const date = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(now);
    setText("#deskClock", time);
    setText("#deskDate", date);
    const countdown = $("#nextRunCountdown");
    if (countdown && state.nextRunAt) setText("#nextRunCountdown", `还有 ${formatCountdown(state.nextRunAt, now.getTime())}`);
    updateScrollProgress();
  }

  function updateScrollProgress() {
    const bar = $("#scrollProgress");
    if (!bar) return;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    bar.style.width = `${(ratio * 100).toFixed(2)}%`;
  }

  /* ------------------------------------------------------------------------
     Masthead / front page
     ------------------------------------------------------------------------ */

  function renderIssue(issue) {
    state.issue = issue;
    state.itemMap = new Map((issue.items || []).map((item) => [item.id, item]));
    document.title = `${itemTitle(issue.lead) || "AI老友爆料人"} · ${String(issue.meta.dateLabel || issue.meta.date).split(" · ")[0]}`;
    document.body.dataset.issueDate = issue.meta.date;

    setText("#issueVolume", `VOL. ${String(issue.meta.edition || 1).padStart(2, "0")}`);
    setText("#issueEdition", `第 ${issue.meta.edition || 1} 期`);
    setText("#issueDateLabel", issue.meta.dateLabel || issue.meta.date);
    setText("#generatedAt", issue.meta.generatedAtLabel || fmtDateTime(issue.meta.generatedAt));
    setText("#sourceCount", `${issue.sources?.length || 0} 个公开来源`);
    setText("#letterDate", issue.meta.date?.slice(5).replace("-", " / ") || "—");
    setText("#footerGenerated", `第 ${issue.meta.edition || 1} 期 · 成刊于 ${issue.meta.generatedAtLabel || "—"}`);
    setText("#heroIntro", issue.hero?.intro || "老友正在整理今天的头版。");

    const epigraph = $("#mastheadEpigraph");
    if (epigraph) {
      const cite = issue.hero?.epigraphCite || "—— 老友编辑部";
      epigraph.innerHTML = `“${esc(issue.hero?.epigraph || "没有不透风的墙，只有还没对上的口径。")}”<cite>${esc(cite)}</cite>`;
    }

    const reportHref = `/api/report?date=${encodeURIComponent(issue.meta.date)}`;
    const downloadHref = `${reportHref}&download=1`;
    for (const selector of ["#heroDownload", "#downloadReportBtn"]) {
      const link = $(selector);
      if (link) link.setAttribute("href", downloadHref);
    }
    const rawLink = $("#rawReportLink");
    if (rawLink) rawLink.setAttribute("href", reportHref);
    setText("#reportSummary", issue.report?.summary || "日报会随每次采集自动重新生成。");

    renderStats(issue);
    renderTakeaways(issue);
    renderLead(issue);
    renderNotes(issue);
    renderSections(issue);
    renderReading(issue);
    renderScheduleData({
      todayEvents: issue.schedule?.todayEvents || [],
      calendar: issue.schedule?.calendar || [],
      lastCollectedAt: issue.schedule?.lastCollectedAt || issue.meta.collectedAt || null,
      nextRun: issue.schedule?.nextRun || state.nextRun,
    });
    renderSources(issue);
    if (issue.schedule?.nextRun) updateNextRun(issue.schedule.nextRun);
    updateArchiveBanner();
    updateArchiveList();
    restoreHashPosition();
  }

  function restoreHashPosition() {
    if (!location.hash) return;
    const id = decodeURIComponent(location.hash.slice(1));
    const target = document.getElementById(id);
    if (!target) return;
    requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
  }

  function renderStats(issue) {
    const host = $("#heroStats");
    if (!host) return;
    host.innerHTML = (issue.hero?.stats || [])
      .map(
        (stat) => `
        <div class="hero-stat">
          <div class="hero-stat-label">${esc(stat.label)}</div>
          <div class="hero-stat-value">${esc(stat.value)}<span class="hero-stat-unit">${esc(stat.unit || "")}</span></div>
          <div class="hero-stat-note">${esc(stat.note || "")}</div>
        </div>`,
      )
      .join("");
  }

  function renderTakeaways(issue) {
    const host = $("#heroTakeaways");
    if (!host) return;
    const list = issue.hero?.takeaways || [];
    if (!list.length) {
      host.innerHTML = `<p class="loading-line">今天还没有成型的提要，先看看头版。</p>`;
      return;
    }
    host.innerHTML = list
      .map((entry) => {
        const inner = `
          <span class="takeaway-index">${esc(entry.index)}</span>
          <span>
            <span class="takeaway-label">${esc(entry.label)}</span>
            <span class="takeaway-text">${esc(entry.text)}</span>
          </span>`;
        if (entry.itemId) return `<button type="button" class="takeaway" data-open-item="${esc(entry.itemId)}">${inner}</button>`;
        return `<div class="takeaway">${inner}</div>`;
      })
      .join("");
  }

  function renderLead(issue) {
    const host = $("#leadContent");
    if (!host) return;
    const item = issue.lead;
    if (!item) {
      host.innerHTML = `
        <div class="empty-state">
          <strong>今天的头版还在路上</strong>
          老友已经出门打听，等下一轮读完全文，再把最响的那条放上头版。
        </div>`;
      return;
    }
    const title = itemTitle(item);
    const originalTitle = item.titleZh && item.titleZh !== item.title ? item.title : "";
    const url = safeUrl(item.url);
    const headlineClass = title.length > 30 ? " is-long" : "";
    const footnotes = (item.sources || [])
      .slice(0, 4)
      .map((source, index) => {
        const href = safeUrl(source.url);
        return href
          ? `<a class="footnote-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer"><sup>[${index + 1}]</sup>${esc(source.name || "信源")}</a>`
          : `<span class="footnote-link"><sup>[${index + 1}]</sup>${esc(source.name || "信源")}</span>`;
      })
      .join("");
    const fullText = item.fullText || {};
    host.innerHTML = `
      <article class="lead-story">
        <div class="lead-kicker">
          ${stamp(item)}
          <span>${esc(item.categoryLabel || "今日头版")}</span>
          <span class="dot">·</span>
          <span>${item.sourceCount || 1} 个信源</span>
          <span class="dot">·</span>
          <span>${esc(fmtDateTime(item.publishedAt))}</span>
          ${item.translation ? `<span class="dot">·</span><span>${esc(engineLabel(item.translation.engine))}</span>` : ""}
        </div>
        <h2 class="lead-headline${headlineClass}">${esc(title)}</h2>
        ${originalTitle ? `<p class="lead-original"><span>原题</span>${esc(originalTitle)}</p>` : ""}
        <p class="lead-deck">${esc(itemSummary(item))}</p>
        <div class="lead-byline">
          <span>老友编辑部</span>
          <span>·</span>
          <span>${esc(item.sourceName || "信源")}</span>
          <span>·</span>
          <span>${fullText.available ? `已读全文 ${fullText.chars || 0} 字符` : "原文已抽取"}</span>
        </div>
        <div class="lead-insight">
          <p class="eyebrow">老友按 · EDITOR'S NOTE</p>
          <p>${esc(item.analysis || "")}</p>
        </div>
        <div class="lead-actions">
          <button class="button button-primary" type="button" data-open-item="${esc(item.id)}">读头版全文</button>
          ${url ? `<a class="text-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">看原报</a>` : ""}
          <span class="lead-tags">${tagsHtml(item.tags, 3, false)}</span>
        </div>
        <div class="lead-footnotes">
          <span class="footnote-label">信源</span>
          ${footnotes || '<span>等待补充信源</span>'}
        </div>
      </article>`;
  }

  function renderNotes(issue) {
    const note = $("#editorialNote");
    const list = $("#translationList");
    const stats = issue.meta.stats || {};
    const lead = issue.lead;
    if (note) {
      const paragraphs = [];
      if (lead?.analysis) paragraphs.push(lead.analysis);
      paragraphs.push(
        `今天的版面从 ${stats.dedupedCount ?? stats.itemCount} 条去重线索里挑出 ${stats.itemCount} 条，全部读到了原文全文；官方发布 ${stats.officialCount ?? 0} 条、多源对读 ${stats.multiCount ?? 0} 条、单一信源 ${stats.singleCount ?? 0} 条。${stats.translatedCount ?? 0} 条外电由机器初译、老友轻度润色。`,
      );
      paragraphs.push("读报不必急着下结论。先看原文，再看信源，最后才看老友的按语。");
      note.innerHTML = `
        <p class="eyebrow">老友按 · EDITOR'S NOTE</p>
        <h3>今天这版，老友为什么这样排</h3>
        ${paragraphs.map((paragraph) => `<p>${esc(paragraph)}</p>`).join("")}
        <div class="editorial-sign">—— 老友编辑部 / 雪窗报房</div>`;
    }
    if (list) {
      const visibleIds = new Set(
        [issue.lead?.id, ...Object.values(issue.sections || {}).flatMap((section) => (section.items || []).map((item) => item.id))]
          .filter(Boolean),
      );
      const translated = (issue.items || [])
        .filter((item) => item.titleZh && item.titleZh !== item.title && item.titleZh.length >= 12)
        .sort((a, b) => {
          const aVisible = visibleIds.has(a.id) ? 1 : 0;
          const bVisible = visibleIds.has(b.id) ? 1 : 0;
          return bVisible - aVisible || (b.score || 0) - (a.score || 0);
        })
        .slice(0, 4);
      list.innerHTML = translated.length
        ? translated
            .map(
              (item, index) => `
              <button class="translation-item" type="button" data-open-item="${esc(item.id)}">
                <span class="translation-index">${String(index + 1).padStart(2, "0")}</span>
                <span>
                  <span class="translation-title">${esc(item.titleZh)}</span>
                  <span class="translation-original">${esc(item.title)}</span>
                  <span class="translation-meta">${esc(item.sourceName)} · ${esc(engineLabel(item.translation?.engine))}</span>
                </span>
              </button>`,
            )
            .join("")
        : `<p class="loading-line">今天没有需要译笔的外电，中文原稿已经直接上版。</p>`;
    }
  }

  /* ------------------------------------------------------------------------
     Story columns
     ------------------------------------------------------------------------ */

  function storyCard(item, index) {
    const tea = item.category === "gossip" ? " tea-card" : "";
    const translated = Boolean(item.titleZh && item.titleZh !== item.title);
    return `
      <article class="story-card${tea}">
        <div class="story-top">
          <span class="story-index">${String(index + 1).padStart(2, "0")} / ${esc(item.categoryLabel || "")}${translated ? " · 译" : ""}</span>
          ${stamp(item)}
        </div>
        <h3 class="story-title">
          <button type="button" class="story-title-btn" data-open-item="${esc(item.id)}">${esc(itemTitle(item))}</button>
        </h3>
        <p class="story-summary">${esc(itemSummary(item))}</p>
        <div class="story-analysis"><strong>老友按</strong>${esc(item.analysis || "")}</div>
        ${tagsHtml(item.tags, 3) ? `<div class="tag-row">${tagsHtml(item.tags, 3)}</div>` : ""}
        <div class="story-footer">
          <span class="story-source">${esc(item.sourceName || "信源")} · ${esc(fmtDateTime(item.publishedAt))}</span>
          <button class="story-more" type="button" data-open-item="${esc(item.id)}">读全文 →</button>
        </div>
      </article>`;
  }

  function techRow(item, index) {
    const { month, day } = dateKeyParts(isoDateInShanghai(item.publishedAt));
    return `
      <article class="tech-row">
        <div class="tech-date">
          <b>${String(index + 1).padStart(2, "0")}</b>
          <span>${month && day ? `${month}/${day}` : "—"}<br />${esc(fmtClockTime(item.publishedAt))}</span>
        </div>
        <div class="tech-body">
          <h3><button type="button" class="story-title-btn" data-open-item="${esc(item.id)}">${esc(itemTitle(item))}</button></h3>
          <p class="story-summary">${esc(itemSummary(item))}</p>
          <div class="story-analysis"><strong>技术组注意</strong>${esc(item.analysis || "")}</div>
        </div>
        <div class="tech-side">
          <div class="tag-row">${tagsHtml(item.tags, 3)}</div>
          <div class="story-source">${esc(item.sourceName || "信源")} · ${esc(fmtDateTime(item.publishedAt))}</div>
          <button class="story-more" type="button" data-open-item="${esc(item.id)}">读全文 →</button>
        </div>
      </article>`;
  }

  function renderSections(issue) {
    for (const category of ["leak", "gossip", "tech"]) {
      const sectionEl = document.getElementById(category);
      const host = document.getElementById(`${category}Items`);
      const countEl = document.getElementById(`${category}Count`);
      const items = issue.sections?.[category]?.items || [];
      if (countEl) countEl.textContent = `${items.length} 条线索`;
      if (host) {
        host.innerHTML = items.length
          ? items.map((item, index) => (category === "tech" ? techRow(item, index) : storyCard(item, index))).join("")
          : `<div class="empty-state" style="grid-column:1/-1"><strong>这一栏今天空着</strong>老友不硬凑，等下一轮读完全文再补上。</div>`;
      }
      if (sectionEl) sectionEl.hidden = false;
    }
  }

  /* ------------------------------------------------------------------------
     Reading desk (industry report)
     ------------------------------------------------------------------------ */

  function barChart(rows) {
    const max = Math.max(1, ...rows.map((row) => Number(row.value) || 0));
    return rows
      .map(
        (row) => `
        <div class="bar-row">
          <span class="bar-label" title="${esc(row.label)}">${esc(row.label)}</span>
          <span class="bar-track"><i class="bar-fill" style="width:${Math.max(0, Math.min(100, ((Number(row.value) || 0) / max) * 100)).toFixed(1)}%;--bar-color:${row.color || "var(--gold-line)"}"></i></span>
          <span class="bar-value">${esc(row.value)}</span>
        </div>`,
      )
      .join("");
  }

  function chartCard({ eyebrow, title, note, rows, footnote }) {
    return `
      <article class="report-card">
        <header class="report-card-head">
          <div>
            <p class="eyebrow">${esc(eyebrow)}</p>
            <h3>${esc(title)}</h3>
          </div>
          <span class="report-card-note">${esc(note)}</span>
        </header>
        <div class="bar-chart">${barChart(rows)}</div>
        <p class="chart-note">${esc(footnote)}</p>
      </article>`;
  }

  function renderReading(issue) {
    const kpis = $("#readingKpis");
    const charts = $("#readingCharts");
    const foot = $("#readingFoot");
    if (!kpis || !charts) return;
    const stats = issue.meta.stats || {};
    kpis.innerHTML = [
      ["读完全文", stats.itemCount ?? 0, `去重 ${stats.dedupedCount ?? 0} 条中入选`],
      ["官方 / 多源", stats.verifiedCount ?? 0, `官方 ${stats.officialCount ?? 0} · 多源 ${stats.multiCount ?? 0}`],
      ["外电译笔", stats.translatedCount ?? 0, "机器初译，产品名从原文"],
      ["技术变化", stats.categoryCounts?.tech ?? 0, "会落到工程里的"],
    ]
      .map(([label, value, note]) => `<div class="reading-kpi"><span>${esc(label)}</span><b>${esc(value)}</b><small>${esc(note)}</small></div>`)
      .join("");

    const typeLabels = { official: "第一方", media: "媒体", community: "社区", code: "代码发布" };
    const typeCounts = new Map();
    for (const source of issue.sources || []) {
      if (source.status !== "ok") continue;
      const key = source.type || "media";
      typeCounts.set(key, (typeCounts.get(key) || 0) + (Number(source.count) || 0));
    }
    const typeRows = [...typeCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key, value], index) => ({
        label: typeLabels[key] || key,
        value,
        color: ["var(--gold-line)", "var(--mist-blue)", "var(--ink-soft)", "#9a7c48"][index % 4],
      }));

    const tagCounts = new Map();
    for (const item of issue.items || []) {
      for (const tag of item.tags || []) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
    const tagRows = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value], index) => ({
        label,
        value,
        color: ["var(--gold-line)", "var(--mist-blue)", "var(--ink-soft)", "#9a7c48"][index % 4],
      }));

    charts.innerHTML = [
      chartCard({
        eyebrow: "SECTION MIX",
        title: "栏目构成",
        note: "条数",
        rows: [
          { label: "行业爆料", value: stats.categoryCounts?.leak ?? 0, color: "var(--mist-blue)" },
          { label: "行业八卦", value: stats.categoryCounts?.gossip ?? 0, color: "var(--gold-line)" },
          { label: "技术变化", value: stats.categoryCounts?.tech ?? 0, color: "var(--ink-soft)" },
        ],
        footnote: `口径：本期已读完全文并入版的 ${stats.itemCount ?? 0} 条线索。`,
      }),
      chartCard({
        eyebrow: "SOURCE MIX",
        title: "信源结构",
        note: "条数",
        rows: [
          { label: "官方发布", value: stats.officialCount ?? 0, color: "var(--gold-line)" },
          { label: "多源对读", value: stats.multiCount ?? 0, color: "var(--mist-blue)" },
          { label: "单一信源", value: stats.singleCount ?? 0, color: "var(--ink-soft)" },
        ],
        footnote: "“多源对读”按同事件聚簇后的独立来源名去重；单一信源只说明出处数量。",
      }),
      chartCard({
        eyebrow: "FEEDS",
        title: "来源类型",
        note: "本轮命中",
        rows: typeRows.length ? typeRows : [{ label: "暂无", value: 0 }],
        footnote: "按本轮采集成功来源的条数汇总，包含官方博客、媒体、社区与代码发布。",
      }),
      chartCard({
        eyebrow: "TAG FREQUENCY",
        title: "高频标签",
        note: "出现次数",
        rows: tagRows.length ? tagRows : [{ label: "暂无", value: 0 }],
        footnote: "同一线索最多计一次；标签由规则抽取，分类与标签可能出错。",
      }),
    ].join("");

    if (foot) {
      foot.textContent = `数据范围：本期已读完全文的 ${stats.itemCount ?? 0} 条线索；信源状态来自 ${stats.sourceOk ?? 0}/${stats.sourceTotal ?? 0} 个成功来源；成刊时间 ${issue.meta.generatedAtLabel || "—"}（Asia/Shanghai）。`;
    }
  }

  /* ------------------------------------------------------------------------
     Schedule
     ------------------------------------------------------------------------ */

  function statusText(status) {
    if (status === "done") return "已完成";
    if (status === "today") return "今天";
    if (status === "past") return "已过";
    return "即将";
  }

  function renderScheduleData(data) {
    const timeline = $("#dayTimeline");
    if (timeline) {
      const events = data.todayEvents || [];
      if (!events.length) {
        timeline.innerHTML = `<li class="loading-line">今天还没有自动日程。</li>`;
      } else {
        const nextIndex = events.findIndex((event) => event.status !== "done");
        timeline.innerHTML = events
          .map((event, index) => {
            const done = event.status === "done";
            return `
              <li class="${done ? "is-done" : ""}${index === nextIndex ? " is-next" : ""}">
                <span class="day-time">${esc(event.time || "—")}</span>
                <div>
                  <div class="day-title">${esc(event.title)}<i>${esc(event.kind || "自动")}</i></div>
                  <p class="day-note">${esc(event.note || "")}</p>
                </div>
                <span class="day-status ${done ? "done" : "upcoming"}">${done ? "已完成" : "待执行"}</span>
              </li>`;
          })
          .join("");
      }
    }

    const calendar = $("#calendarList");
    if (calendar) {
      const events = data.calendar || [];
      calendar.innerHTML = events.length
        ? events
            .slice(0, 6)
            .map((event) => {
              const { month, day } = dateKeyParts(event.date);
              return `
                <article class="calendar-item ${esc(event.status || "upcoming")}">
                  <div class="calendar-date">
                    <b>${String(day || "—").padStart(2, "0")}</b>
                    <span>${esc(`${month || "—"}月`)}</span>
                    <i class="${esc(event.status || "upcoming")}">${esc(statusText(event.status))}</i>
                  </div>
                  <div class="calendar-body">
                    <span class="kind">${esc(event.kind || "日程")}</span>
                    <h4>${esc(event.title)}</h4>
                    <p>${esc(event.note || "")}</p>
                    ${event.sourceUrl ? `<a href="${esc(safeUrl(event.sourceUrl) || "#")}" target="_blank" rel="noopener noreferrer">信源 · ${esc(event.sourceName || "查看")}</a>` : ""}
                  </div>
                </article>`;
            })
            .join("")
        : `<p class="loading-line">圈内日历暂时是空的。</p>`;
    }

    const foot = $("#lastCollectedText");
    if (foot) foot.textContent = `上一轮采集：${fmtDateTime(data.lastCollectedAt)}`;
    if (data.nextRun) updateNextRun(data.nextRun);
  }

  function updateNextRun(nextRun) {
    if (!nextRun) return;
    state.nextRun = nextRun;
    state.nextRunAt = nextRun.at ? new Date(nextRun.at) : null;
    setText("#nextRunLabel", `${String(nextRun.date || "").slice(5)} ${nextRun.time || ""}`.trim() || "—");
    if (state.nextRunAt) setText("#nextRunCountdown", `还有 ${formatCountdown(state.nextRunAt)}`);
    scheduleSlotWatch();
  }

  function scheduleSlotWatch() {
    if (!state.nextRunAt || !state.nextRun) return;
    const key = `${state.nextRun.date} ${state.nextRun.time}`;
    if (state.scheduledWatchKey === key) return;
    state.scheduledWatchKey = key;
    if (state.slotTimer) clearTimeout(state.slotTimer);
    const delay = state.nextRunAt.getTime() - Date.now() + 22000;
    if (delay > 1000 && delay < 26 * 3600 * 1000) {
      state.slotTimer = window.setTimeout(() => watchForScheduledRun(state.nextRunAt), delay);
    }
  }

  async function watchForScheduledRun(slotAt) {
    const slotTime = slotAt instanceof Date ? slotAt.getTime() : new Date(slotAt).getTime();
    try {
      for (let attempt = 0; attempt < 60; attempt++) {
        await sleep(5000);
        let health;
        try {
          health = await fetchJson("/api/health");
        } catch {
          continue;
        }
        updateHealthUI(health);
        if (health.collecting) continue;
        const lastRun = health.lastRun;
        if (lastRun?.finishedAt && new Date(lastRun.finishedAt).getTime() >= slotTime) {
          if (lastRun.status === "ok") {
            await loadArchiveList();
            await loadAndRender();
            toast("新一期已经自动成刊。");
          } else {
            toast(`自动采集遇到问题：${lastRun.error || "未知错误"}`, true);
          }
          return;
        }
      }
    } finally {
      state.scheduledWatchKey = null;
      if (state.nextRunAt) scheduleSlotWatch();
    }
  }

  /* ------------------------------------------------------------------------
     Sources
     ------------------------------------------------------------------------ */

  function renderSources(issue) {
    const summary = $("#sourceSummary");
    const stats = issue.meta.stats || {};
    if (summary) {
      const entries = [
        ["信源总数", stats.sourceTotal || 0],
        ["正常", stats.sourceOk || 0],
        ["异常", stats.sourceError || 0],
        ["去重线索", stats.dedupedCount ?? stats.itemCount ?? 0],
        ["读完全文", stats.fullTextCount ?? 0],
        ["外电译笔", stats.translatedCount || 0],
      ];
      summary.innerHTML = entries
        .map(([label, value]) => `<span class="source-summary-item"><b>${esc(value)}</b>${esc(label)}</span>`)
        .join("");
    }

    const ledger = $("#sourceLedger");
    if (ledger) {
      const sources = [...(issue.sources || [])];
      ledger.innerHTML = sources.length
        ? sources
            .map(
              (source) => `
              <div class="source-item${source.status === "ok" ? "" : " is-error"}">
                <span class="source-name"><i class="source-dot"></i>${esc(source.name)}</span>
                <span class="source-count">${source.status === "ok" ? `${esc(source.count || 0)} 条` : "失败"}</span>
                <span class="source-desc">${esc(source.description || source.type || "")}${source.error ? ` · ${esc(source.error)}` : ""}</span>
              </div>`,
            )
            .join("")
        : `<div class="empty-state" style="grid-column:1/-1"><strong>还没有信源记录</strong>首轮采集完成后，这里会列出每个公开来源的状态与条数。</div>`;
    }

    const method = $("#methodology");
    if (method) {
      const notes = issue.methodology || [];
      method.innerHTML = notes.length ? notes.map((note) => `<li>${esc(note)}</li>`).join("") : `<li>方法说明会在首轮成刊后生成。</li>`;
    }
  }

  /* ------------------------------------------------------------------------
     Dialog / full text
     ------------------------------------------------------------------------ */

  function evidenceFor(item) {
    const list = [];
    const add = (name, url, type = "") => {
      const href = safeUrl(url);
      if (!href) return;
      if (list.some((entry) => entry.url === href)) return;
      list.push({ name: name || "信源", url: href, type });
    };
    for (const source of item.sources || []) add(source.name, source.url, source.type);
    if (item.discussionUrl) add("Hacker News 讨论", item.discussionUrl, "community");
    add(item.sourceName || "原文", item.url, item.sourceType);
    return list;
  }

  function openStory(id) {
    const item = state.itemMap.get(id) || (state.issue?.lead?.id === id ? state.issue.lead : null);
    if (!item) return;
    state.dialogItem = item;
    state.dialogArticle = null;
    state.dialogExpanded = false;
    const sources = evidenceFor(item);
    const title = itemTitle(item);
    const translated = Boolean(item.titleZh && item.titleZh !== item.title);
    const sourceHtml = sources.length
      ? sources
          .map(
            (source) => `
            <li>
              <a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.name)}</a>
              <small>${esc(source.type || "信源")} · ${esc(fmtDateTime(item.publishedAt))}</small>
            </li>`,
          )
          .join("")
      : `<li><span>信源暂缺，等待下一轮采集补齐。</span></li>`;
    const fullText = item.fullText;
    const fullTextHtml = fullText?.available
      ? `
        <section class="dialog-fulltext">
          <div class="dialog-fulltext-head">
            <p class="eyebrow">FULL TEXT · 原文全文</p>
            <span class="meta">已读 ${esc(fullText.chars || 0)} 字符 · ${esc(fullTextEngineLabel(fullText.engine))}</span>
          </div>
          <div class="dialog-article-text" id="dialogArticleText">${esc(fullText.preview || "")}</div>
          <button class="dialog-expand" type="button" data-load-article="${esc(item.id)}">展开全文 ↓</button>
          ${translated ? `<p class="dialog-open-translation">中文标题与摘要为老友译笔；原文全文保留原语种，产品名与模型名从原文。</p>` : ""}
        </section>`
      : `<section class="dialog-fulltext"><p class="eyebrow">FULL TEXT · 原文全文</p><p class="published-note">这一期尚未取得原文正文。</p></section>`;
    const dialogContent = $("#dialogContent");
    if (!dialogContent) return;
    dialogContent.innerHTML = `
      <div class="dialog-body">
        <div class="dialog-meta">
          ${stamp(item)}
          <span class="eyebrow">${esc(item.categoryLabel || "")}</span>
          <span class="published-note">${esc(item.sourceCount || 1)} 个信源 · ${esc(fmtDateTime(item.publishedAt))}</span>
        </div>
        <h2 class="dialog-title" id="dialogTitle">${esc(title)}</h2>
        ${translated ? `<p class="dialog-original"><span>原题</span>${esc(item.title)}</p>` : ""}
        <p class="dialog-summary">${esc(itemSummary(item))}</p>
        <div class="dialog-insight">
          <p class="eyebrow">老友按 · EDITOR'S NOTE</p>
          <p>${esc(item.analysis || "")}</p>
        </div>
        <div class="dialog-section">
          <p class="eyebrow">NAMES &amp; TAGS · 名字与标签</p>
          <div class="dialog-facts">
            ${entitiesHtml(item.entities) || ""}
            ${(item.tags || []).map((tag) => `<span class="tag-chip">${esc(tag)}</span>`).join("")}
          </div>
        </div>
        ${fullTextHtml}
        <div class="dialog-section">
          <p class="eyebrow">EVIDENCE · 信源与证据（${sources.length}）</p>
          <ul class="dialog-source-list">${sourceHtml}</ul>
        </div>
        <div class="dialog-actions">
          ${safeUrl(item.url) ? `<a class="button button-primary" href="${esc(safeUrl(item.url))}" target="_blank" rel="noopener noreferrer">去原文</a>` : ""}
          <button class="button button-ghost" type="button" data-copy-url="${esc(safeUrl(item.url) || "")}">复制原文链接</button>
          <span class="published-note">线索强度 ${esc(item.score || 0)} / 100 · 站内排序信号</span>
        </div>
      </div>`;
    const dialog = $("#storyDialog");
    if (dialog && typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    }
  }

  async function loadDialogArticle(button) {
    const item = state.dialogItem;
    if (!item) return;
    const id = button.getAttribute("data-load-article") || item.fullText?.articleId || item.id;
    const host = $("#dialogArticleText");
    if (!host) return;
    if (state.dialogExpanded) {
      state.dialogExpanded = false;
      host.textContent = item.fullText?.preview || "";
      button.textContent = "展开全文 ↓";
      return;
    }
    if (state.dialogArticle && state.dialogArticle.id === id) {
      host.textContent = state.dialogArticle.fullText;
      state.dialogExpanded = true;
      button.textContent = "收起全文 ↑";
      return;
    }
    button.disabled = true;
    button.textContent = "正在取全文…";
    try {
      const payload = await fetchJson(`/api/article?id=${encodeURIComponent(id)}`);
      state.dialogArticle = payload.article;
      host.textContent = payload.article.fullText || "";
      state.dialogExpanded = true;
      button.disabled = false;
      button.textContent = "收起全文 ↑";
    } catch (error) {
      button.disabled = false;
      button.textContent = "展开全文 ↓";
      toast(`原文索取失败：${error.message}`, true);
    }
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      area.remove();
      return ok;
    }
  }

  /* ------------------------------------------------------------------------
     Archive drawer
     ------------------------------------------------------------------------ */

  async function loadArchiveList() {
    try {
      const data = await fetchJson("/api/issues");
      state.archiveIssues = data.issues || [];
      state.latestDate = state.archiveIssues[0]?.date || null;
    } catch {
      // 档案列表失败不影响当前一期。
    }
    updateArchiveBanner();
    updateArchiveList();
  }

  function updateArchiveBanner() {
    const banner = $("#archiveBanner");
    if (!banner || !state.issue) return;
    const viewingArchive = Boolean(state.requestedDate) && state.latestDate && state.requestedDate !== state.latestDate;
    if (viewingArchive) {
      setText("#archiveBannerText", `你正在翻看 ${state.issue.meta.dateLabel || state.issue.meta.date} 的过刊。`);
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function updateArchiveList() {
    const list = $("#archiveList");
    if (!list) return;
    if (!state.archiveIssues.length) {
      list.innerHTML = `<p class="loading-line">档案柜还是空的，等首期成刊后再来翻。</p>`;
      return;
    }
    const current = state.issue?.meta.date;
    list.innerHTML = state.archiveIssues
      .map(
        (row) => `
        <a class="archive-item${row.date === current ? " is-current" : ""}" href="/?date=${encodeURIComponent(row.date)}">
          <div class="archive-item-date"><span>${esc(row.date.replaceAll("-", "."))}</span><span>第 ${esc(row.edition)} 期</span></div>
          <h3>${esc(row.leadTitle || "等待首轮采集")}</h3>
          <p>${esc(row.itemCount || 0)} 条读完全文 · ${esc(row.verifiedCount || 0)} 条官方/多源 · ${esc(row.rumorCount || 0)} 条单一信源</p>
        </a>`,
      )
      .join("");
  }

  function openArchive() {
    const drawer = $("#archiveDrawer");
    const overlay = $("#drawerOverlay");
    if (!drawer || !overlay) return;
    overlay.hidden = false;
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    loadArchiveList();
  }

  function closeArchive() {
    const drawer = $("#archiveDrawer");
    const overlay = $("#drawerOverlay");
    if (!drawer || !overlay) return;
    overlay.hidden = true;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  /* ------------------------------------------------------------------------
     Loading / refresh
     ------------------------------------------------------------------------ */

  async function fetchIssue() {
    let url = state.requestedDate ? `/api/issue?date=${encodeURIComponent(state.requestedDate)}` : "/api/issue";
    let response = await fetch(url, { cache: "no-store" });
    if (response.status === 404 && state.requestedDate) {
      toast("没找到那一期，先回到最新一期。", true);
      state.requestedDate = "";
      history.replaceState(null, "", location.pathname);
      url = "/api/issue";
      response = await fetch(url, { cache: "no-store" });
    }
    if (response.status === 503) {
      try {
        const fallback = await fetch("/data/issue.json", { cache: "no-store" });
        if (fallback.ok) return await fallback.json();
      } catch {
        // 无静态快照时进入首期等待状态。
      }
      return null;
    }
    if (!response.ok) {
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      throw new Error(payload?.error || `加载失败（HTTP ${response.status}）`);
    }
    return response.json();
  }

  async function loadAndRender() {
    const issue = await fetchIssue();
    if (issue) {
      renderIssue(issue);
      return true;
    }
    await renderPending();
    return false;
  }

  async function renderPending() {
    setText("#issueDateLabel", "首期整理中");
    setText("#issueEdition", "第 1 期");
    setText("#heroIntro", "老友已经出门打听，第一期内参正在路上。页面会自动刷新，不用手动催。");
    $("#heroStats").innerHTML = "";
    $("#heroTakeaways").innerHTML = `<p class="loading-line">茶已经沏上，线索正在过筛。</p>`;
    $("#leadContent").innerHTML = `<div class="empty-state"><strong>第一期还在路上</strong>首轮采集、读全文与译笔完成后，这里会出现今天的头版。</div>`;
    for (const category of ["leak", "gossip", "tech"]) {
      const host = document.getElementById(`${category}Items`);
      if (host) host.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><strong>正在整理这一栏</strong>稍后回来。</div>`;
    }
    try {
      const data = await fetchJson("/api/schedule");
      renderScheduleData({
        todayEvents: data.today || [],
        calendar: data.calendar || [],
        lastCollectedAt: data.lastCollectedAt || null,
        nextRun: data.scheduler?.nextRun || null,
      });
    } catch {
      // 日程接口失败时保留占位文案。
    }
    startFirstIssuePoll();
  }

  function startFirstIssuePoll() {
    if (state.pollTimer) return;
    let attempts = 0;
    state.pollTimer = window.setInterval(async () => {
      attempts += 1;
      if (attempts > 48) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
        return;
      }
      try {
        const issue = await fetchIssue();
        if (issue) {
          clearInterval(state.pollTimer);
          state.pollTimer = null;
          await loadArchiveList();
          renderIssue(issue);
          toast("第一期内参已送达。");
        }
      } catch {
        // 继续等。
      }
    }, 5000);
  }

  function setRefreshing(loading) {
    state.isRefreshing = loading;
    const button = $("#refreshBtn");
    if (!button) return;
    button.disabled = loading;
    button.classList.toggle("is-loading", loading);
    const label = $(".btn-label", button);
    if (label) label.textContent = loading ? "老友在读原文" : "取新线索";
  }

  async function waitForCollection(beforeGeneratedAt) {
    const started = Date.now();
    for (let attempt = 0; attempt < 160; attempt++) {
      await sleep(2500);
      let health;
      try {
        health = await fetchJson("/api/health");
      } catch {
        continue;
      }
      updateHealthUI(health);
      if (health.collecting) continue;
      if (health.lastError) throw new Error(health.lastError);
      if (!beforeGeneratedAt || health.generatedAt !== beforeGeneratedAt) {
        await loadArchiveList();
        await loadAndRender();
        return health;
      }
      if (Date.now() - started > 12000 && health.lastRun?.status === "ok") {
        await loadArchiveList();
        await loadAndRender();
        return health;
      }
    }
    throw new Error("这一轮读全文花的时间有点久，稍后页面会自动刷新。");
  }

  async function handleRefresh() {
    if (state.isRefreshing) return;
    setRefreshing(true);
    const before = state.issue?.meta.generatedAt || null;
    try {
      const data = await fetchJson("/api/collect", { method: "POST" });
      toast(data.alreadyRunning ? "老友已经在外头读原文了，稍等片刻。" : "老友出门读原文了，这轮会久一点。");
      await waitForCollection(before);
      toast("新一期已经排好。");
    } catch (error) {
      toast(`这轮采集没跑顺：${error.message}`, true);
      try {
        const health = await fetchJson("/api/health");
        updateHealthUI(health);
      } catch {
        // ignore
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function refreshHealth() {
    try {
      const health = await fetchJson("/api/health");
      updateHealthUI(health);
    } catch {
      const badge = $("#liveBadge");
      if (badge) {
        badge.classList.remove("is-busy");
        badge.classList.add("is-error");
      }
      setText("#liveText", "老友暂时离线");
      setText("#schedulerState", "服务未连接");
    }
  }

  function updateHealthUI(health) {
    if (!health) return;
    state.health = health;
    const badge = $("#liveBadge");
    if (badge) {
      badge.classList.toggle("is-busy", Boolean(health.collecting));
      badge.classList.toggle("is-error", Boolean(health.lastError) && !health.collecting);
    }
    if (health.collecting) setText("#liveText", "正在读原文");
    else if (health.lastError) setText("#liveText", "上一轮没跑顺");
    else setText("#liveText", "自动采集在线");
    setText("#schedulerState", health.scheduler?.enabled === false ? "已关闭" : health.collecting ? "采集中" : "自动运行中");
    if (health.nextRun) updateNextRun(health.nextRun);
    if (health.lastRun?.finishedAt) {
      const foot = $("#lastCollectedText");
      if (foot && !health.collecting) setText("#lastCollectedText", `最近一轮采集：${fmtDateTime(health.lastRun.finishedAt)} · ${health.lastRun.status === "ok" ? "成功" : "失败"}`);
    }
  }

  /* ------------------------------------------------------------------------
     Events
     ------------------------------------------------------------------------ */

  function bindEvents() {
    $("#themeBtn")?.addEventListener("click", () => applyTheme(state.theme === "night" ? "light" : "night"));
    $("#refreshBtn")?.addEventListener("click", handleRefresh);
    $("#archiveBtn")?.addEventListener("click", openArchive);
    $("#openArchiveBtn")?.addEventListener("click", openArchive);
    $("#archiveCloseBtn")?.addEventListener("click", closeArchive);
    $("#drawerOverlay")?.addEventListener("click", closeArchive);

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeArchive();
    });

    document.addEventListener("click", async (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const openTrigger = target.closest("[data-open-item]");
      if (openTrigger) {
        event.preventDefault();
        openStory(openTrigger.getAttribute("data-open-item"));
        return;
      }
      const loadArticle = target.closest("[data-load-article]");
      if (loadArticle) {
        event.preventDefault();
        loadDialogArticle(loadArticle);
        return;
      }
      const copyTrigger = target.closest("[data-copy-url]");
      if (copyTrigger) {
        const url = copyTrigger.getAttribute("data-copy-url") || "";
        const ok = await copyText(url);
        toast(ok ? "原文链接已复制。" : "复制没成功，请手动复制。", !ok);
        return;
      }
      const navLink = target.closest(".chapter-nav a");
      if (navLink) closeArchive();
    });

    $("#dialogCloseBtn")?.addEventListener("click", () => {
      const dialog = $("#storyDialog");
      if (dialog?.open) dialog.close();
    });

    $("#storyDialog")?.addEventListener("click", (event) => {
      const dialog = event.currentTarget;
      if (event.target === dialog) dialog.close();
    });

    window.addEventListener("scroll", updateScrollProgress, { passive: true });
    window.addEventListener("resize", updateScrollProgress);
  }

  function initScrollSpy() {
    if (!("IntersectionObserver" in window)) return;
    const links = new Map();
    $$(".chapter-nav a[href^='#']").forEach((link) => links.set(link.getAttribute("href").slice(1), link));
    const sections = $$("main section[id], main header[id]").filter((section) => links.has(section.id));
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          $$(".chapter-nav a").forEach((link) => link.classList.remove("is-active"));
          links.get(entry.target.id)?.classList.add("is-active");
        }
      },
      { rootMargin: "-30% 0px -60% 0px", threshold: 0 },
    );
    sections.forEach((section) => observer.observe(section));
  }

  async function init() {
    initTheme();
    bindEvents();
    initScrollSpy();
    tickClock();
    state.clockTimer = window.setInterval(tickClock, 1000);

    await loadArchiveList();
    try {
      await loadAndRender();
    } catch (error) {
      toast(`内参加载失败：${error.message}`, true);
      const host = $("#leadContent");
      if (host) {
        host.innerHTML = `<div class="empty-state"><strong>老友暂时没把信送到</strong>${esc(error.message)}。稍后刷新页面，或点右上角“取新线索”再试一次。</div>`;
      }
    }

    await refreshHealth();
    state.healthTimer = window.setInterval(refreshHealth, 60000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
