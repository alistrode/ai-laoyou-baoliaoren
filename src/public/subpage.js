(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);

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

  function itemTitle(item) {
    return item?.titleZh || item?.title || "";
  }

  function itemSummary(item) {
    return item?.summaryZh || item?.summary || "";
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

  function confidenceClass(item) {
    return ["confirmed", "reported", "rumor"].includes(item?.confidence) ? item.confidence : "reported";
  }

  function stamp(item) {
    return `<span class="stamp ${confidenceClass(item)}">${esc(item?.confidenceShort || item?.confidenceLabel || "原文已阅")}</span>`;
  }

  function tagsHtml(tags, limit = 4, accentFirst = true) {
    return (tags || [])
      .slice(0, limit)
      .map((tag, index) => `<span class="tag-chip${accentFirst && index === 0 ? " accent" : ""}">${esc(tag)}</span>`)
      .join("");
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
    if (!response.ok) throw new Error(payload?.error || `请求失败（HTTP ${response.status}）`);
    return payload;
  }

  function applyTheme(theme) {
    const next = theme === "night" ? "night" : "light";
    document.documentElement.dataset.theme = next;
    const button = $("#themeBtn");
    if (button) {
      button.textContent = next === "night" ? "昼" : "夜";
      button.setAttribute("aria-label", next === "night" ? "切换到昼读" : "切换到夜读");
    }
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "night" ? "#232a2e" : "#f0f5f7");
    try {
      localStorage.setItem("laoyou-theme", next);
    } catch {
      // ignore
    }
    return next;
  }

  let currentTheme = "light";
  try {
    currentTheme = localStorage.getItem("laoyou-theme") === "night" ? "night" : "light";
  } catch {
    currentTheme = "light";
  }
  applyTheme(currentTheme);

  async function refreshHealth() {
    try {
      const health = await fetchJson("/api/health");
      const badge = $("#liveBadge");
      if (badge) {
        badge.classList.toggle("is-busy", Boolean(health.collecting));
        badge.classList.toggle("is-error", Boolean(health.lastError) && !health.collecting);
      }
      const text = $("#liveText");
      if (text) text.textContent = health.collecting ? "正在读原文" : health.lastError ? "上一轮没跑顺" : "自动采集在线";
      return health;
    } catch {
      const badge = $("#liveBadge");
      if (badge) {
        badge.classList.remove("is-busy");
        badge.classList.add("is-error");
      }
      const text = $("#liveText");
      if (text) text.textContent = "服务未连接";
      return null;
    }
  }

  function updateScrollProgress() {
    const bar = $("#scrollProgress");
    if (!bar) return;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    bar.style.width = `${(ratio * 100).toFixed(2)}%`;
  }

  function bindCommon() {
    $("#themeBtn")?.addEventListener("click", () => {
      currentTheme = applyTheme(currentTheme === "night" ? "light" : "night");
    });
    window.addEventListener("scroll", updateScrollProgress, { passive: true });
    window.addEventListener("resize", updateScrollProgress);
    updateScrollProgress();
  }

  function initCommon() {
    bindCommon();
    refreshHealth();
    window.setInterval(refreshHealth, 60000);
  }

  window.LaoyouUI = {
    esc,
    safeUrl,
    fmtDateTime,
    itemTitle,
    itemSummary,
    engineLabel,
    fullTextEngineLabel,
    confidenceClass,
    stamp,
    tagsHtml,
    toast,
    fetchJson,
    refreshHealth,
    applyTheme,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initCommon);
  else initCommon();
})();
