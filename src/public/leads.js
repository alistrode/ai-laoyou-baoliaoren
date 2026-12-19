(() => {
  "use strict";

  const UI = window.LaoyouUI;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const state = {
    issue: null,
    items: [],
    itemMap: new Map(),
    filter: "all",
    query: "",
    sort: "editorial",
    dialogItem: null,
    dialogArticle: null,
    dialogExpanded: false,
  };

  function esc(value) {
    return UI.esc(value);
  }

  function sortItems(items) {
    const copy = [...items];
    if (state.sort === "latest") copy.sort((a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0));
    else if (state.sort === "score") copy.sort((a, b) => (b.score || 0) - (a.score || 0));
    return copy;
  }

  function matches(item) {
    if (state.filter !== "all" && item.category !== state.filter) return false;
    const query = state.query.trim().toLowerCase();
    if (!query) return true;
    const haystack = [
      item.title,
      item.titleZh,
      item.summary,
      item.summaryZh,
      item.analysis,
      item.sourceName,
      item.categoryLabel,
      item.confidenceLabel,
      (item.tags || []).join(" "),
      (item.entities || []).join(" "),
    ]
      .join(" ")
      .toLowerCase();
    return query.split(/\s+/).every((token) => haystack.includes(token));
  }

  function renderStats(issue) {
    const host = $("#leadStats");
    if (!host) return;
    const s = issue.meta.stats || {};
    const entries = [
      ["全部线索", s.itemCount ?? 0],
      ["官方 / 多源", s.verifiedCount ?? 0],
      ["外电译笔", s.translatedCount ?? 0],
      ["读完全文", s.fullTextCount ?? 0],
    ];
    host.innerHTML = entries
      .map(([label, value]) => `<div class="leads-kpi"><span>${esc(label)}</span><b>${esc(value)}</b></div>`)
      .join("");
  }

  function card(item, index) {
    const translated = Boolean(item.titleZh && item.titleZh !== item.title);
    const original = translated ? item.title : "";
    return `
      <article class="story-card${item.category === "gossip" ? " tea-card" : ""}">
        <div class="story-top">
          <span class="story-index">${String(index + 1).padStart(2, "0")} / ${esc(item.categoryLabel || "")}${translated ? " · 译" : ""}</span>
          ${UI.stamp(item)}
        </div>
        <h3 class="story-title"><button type="button" class="story-title-btn" data-open-item="${esc(item.id)}">${esc(UI.itemTitle(item))}</button></h3>
        ${original ? `<p class="story-original">${esc(original)}</p>` : ""}
        <p class="story-summary">${esc(UI.itemSummary(item))}</p>
        <div class="story-analysis"><strong>老友按</strong>${esc(item.analysis || "")}</div>
        ${UI.tagsHtml(item.tags, 3) ? `<div class="tag-row">${UI.tagsHtml(item.tags, 3)}</div>` : ""}
        <div class="story-footer">
          <span class="story-source">${esc(item.sourceName || "信源")} · ${esc(UI.fmtDateTime(item.publishedAt))}</span>
          <button class="story-more" type="button" data-open-item="${esc(item.id)}">读全文 →</button>
        </div>
      </article>`;
  }

  function renderList() {
    const host = $("#leadList");
    const count = $("#leadCount");
    const empty = $("#leadEmpty");
    if (!host) return;
    const items = sortItems(state.items.filter(matches));
    if (count) count.textContent = `${items.length} / ${state.items.length} 条`;
    host.innerHTML = items.map((item, index) => card(item, index)).join("");
    if (empty) empty.hidden = items.length > 0;
    if (items.length === 0) host.innerHTML = "";
  }

  function evidenceFor(item) {
    const list = [];
    const add = (name, url, type = "") => {
      const href = UI.safeUrl(url);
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
    const item = state.itemMap.get(id);
    if (!item) return;
    state.dialogItem = item;
    state.dialogArticle = null;
    state.dialogExpanded = false;
    const sources = evidenceFor(item);
    const title = UI.itemTitle(item);
    const translated = Boolean(item.titleZh && item.titleZh !== item.title);
    const fullText = item.fullText;
    const fullTextHtml = fullText?.available
      ? `
        <section class="dialog-fulltext">
          <div class="dialog-fulltext-head">
            <p class="eyebrow">FULL TEXT · 原文全文</p>
            <span class="meta">已读 ${esc(fullText.chars || 0)} 字符 · ${esc(UI.fullTextEngineLabel(fullText.engine))}</span>
          </div>
          <div class="dialog-article-text" id="dialogArticleText">${esc(fullText.preview || "")}</div>
          <button class="dialog-expand" type="button" data-load-article="${esc(item.id)}">展开全文 ↓</button>
          ${translated ? `<p class="dialog-open-translation">中文标题与摘要为老友译笔；原文全文保留原语种。</p>` : ""}
        </section>`
      : `<section class="dialog-fulltext"><p class="eyebrow">FULL TEXT · 原文全文</p><p class="published-note">这一期尚未取得原文正文。</p></section>`;
    const dialogContent = $("#dialogContent");
    if (!dialogContent) return;
    dialogContent.innerHTML = `
      <div class="dialog-body">
        <div class="dialog-meta">
          ${UI.stamp(item)}
          <span class="eyebrow">${esc(item.categoryLabel || "")}</span>
          <span class="published-note">${esc(item.sourceCount || 1)} 个信源 · ${esc(UI.fmtDateTime(item.publishedAt))}</span>
        </div>
        <h2 class="dialog-title" id="dialogTitle">${esc(title)}</h2>
        ${translated ? `<p class="dialog-original"><span>原题</span>${esc(item.title)}</p>` : ""}
        <p class="dialog-summary">${esc(UI.itemSummary(item))}</p>
        <div class="dialog-insight">
          <p class="eyebrow">老友按 · EDITOR'S NOTE</p>
          <p>${esc(item.analysis || "")}</p>
        </div>
        <div class="dialog-section">
          <p class="eyebrow">NAMES &amp; TAGS · 名字与标签</p>
          <div class="dialog-facts">
            ${(item.entities || []).map((entity) => `<span class="tag-chip">${esc(entity)}</span>`).join("")}
            ${(item.tags || []).map((tag) => `<span class="tag-chip">${esc(tag)}</span>`).join("")}
          </div>
        </div>
        ${fullTextHtml}
        <div class="dialog-section">
          <p class="eyebrow">EVIDENCE · 信源与证据（${sources.length}）</p>
          <ul class="dialog-source-list">
            ${
              sources.length
                ? sources
                    .map(
                      (source) => `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.name)}</a><small>${esc(source.type || "信源")} · ${esc(UI.fmtDateTime(item.publishedAt))}</small></li>`,
                    )
                    .join("")
                : `<li><span>信源暂缺。</span></li>`
            }
          </ul>
        </div>
        <div class="dialog-actions">
          ${UI.safeUrl(item.url) ? `<a class="button button-primary" href="${esc(UI.safeUrl(item.url))}" target="_blank" rel="noopener noreferrer">去原文</a>` : ""}
          <button class="button button-ghost" type="button" data-copy-url="${esc(UI.safeUrl(item.url) || "")}">复制原文链接</button>
          <span class="published-note">线索强度 ${esc(item.score || 0)} / 100</span>
        </div>
      </div>`;
    const dialog = $("#storyDialog");
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  }

  async function loadDialogArticle(button) {
    const item = state.dialogItem;
    if (!item) return;
    const id = button.getAttribute("data-load-article") || item.id;
    const host = $("#dialogArticleText");
    if (!host) return;
    if (state.dialogExpanded) {
      state.dialogExpanded = false;
      host.textContent = item.fullText?.preview || "";
      button.textContent = "展开全文 ↓";
      return;
    }
    if (state.dialogArticle?.id === id) {
      host.textContent = state.dialogArticle.fullText;
      state.dialogExpanded = true;
      button.textContent = "收起全文 ↑";
      return;
    }
    button.disabled = true;
    button.textContent = "正在取全文…";
    try {
      const payload = await UI.fetchJson(`/api/article?id=${encodeURIComponent(id)}`);
      state.dialogArticle = payload.article;
      host.textContent = payload.article.fullText || "";
      state.dialogExpanded = true;
      button.disabled = false;
      button.textContent = "收起全文 ↑";
    } catch (error) {
      button.disabled = false;
      button.textContent = "展开全文 ↓";
      UI.toast(`原文索取失败：${error.message}`, true);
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

  async function init() {
    try {
      const issue = await UI.fetchJson("/api/issue");
      state.issue = issue;
      state.items = issue.items || [];
      state.itemMap = new Map(state.items.map((item) => [item.id, item]));
      renderStats(issue);
      renderList();
    } catch (error) {
      const host = $("#leadList");
      if (host) host.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><strong>线索台暂时没连上</strong>${esc(error.message)}</div>`;
    }

    $("#leadSearch")?.addEventListener("input", (event) => {
      state.query = event.target.value || "";
      renderList();
    });
    $("#leadSort")?.addEventListener("change", (event) => {
      state.sort = event.target.value;
      renderList();
    });
    $("#leadFilters")?.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest("button[data-filter]") : null;
      if (!button) return;
      state.filter = button.getAttribute("data-filter") || "all";
      $$("#leadFilters button").forEach((chip) => chip.classList.toggle("is-active", chip === button));
      renderList();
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
      const loadTrigger = target.closest("[data-load-article]");
      if (loadTrigger) {
        event.preventDefault();
        loadDialogArticle(loadTrigger);
        return;
      }
      const copyTrigger = target.closest("[data-copy-url]");
      if (copyTrigger) {
        const ok = await copyText(copyTrigger.getAttribute("data-copy-url") || "");
        UI.toast(ok ? "原文链接已复制。" : "复制没成功，请手动复制。", !ok);
      }
    });
    $("#dialogCloseBtn")?.addEventListener("click", () => $("#storyDialog")?.close());
    $("#storyDialog")?.addEventListener("click", (event) => {
      if (event.target === event.currentTarget) event.currentTarget.close();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
