(() => {
  "use strict";

  const UI = window.LaoyouUI;
  const $ = (selector) => document.querySelector(selector);

  function esc(value) {
    return UI.esc(value);
  }

  const TRIGGER_LABEL = {
    cli: "命令行",
    manual: "手动刷新",
    startup: "启动补跑",
    "catch-up": "定时补跑",
  };

  function triggerLabel(trigger) {
    if (!trigger) return "未知触发";
    if (TRIGGER_LABEL[trigger]) return TRIGGER_LABEL[trigger];
    if (String(trigger).startsWith("schedule-")) return `定时 ${String(trigger).slice("schedule-".length)}`;
    return trigger;
  }

  function renderKpis(issue) {
    const host = $("#sourceKpis");
    if (!host) return;
    const s = issue.meta.stats || {};
    const entries = [
      ["来源总数", s.sourceTotal ?? 0],
      ["正常", s.sourceOk ?? 0],
      ["异常", s.sourceError ?? 0],
      ["读完全文", s.itemCount ?? 0],
    ];
    host.innerHTML = entries
      .map(([label, value]) => `<div class="leads-kpi"><span>${esc(label)}</span><b>${esc(value)}</b></div>`)
      .join("");
  }

  function renderSources(issue) {
    const host = $("#deskSources");
    if (!host) return;
    const sources = [...(issue.sources || [])].sort((a, b) => {
      if (a.status !== b.status) return a.status === "ok" ? 1 : -1;
      return String(a.name).localeCompare(String(b.name));
    });
    host.innerHTML = sources.length
      ? sources
          .map(
            (source) => `
            <div class="desk-row">
              <span class="title"><span class="status-dot ${source.status === "ok" ? "ok" : "error"}"></span>${esc(source.name)}</span>
              <span class="value">${source.status === "ok" ? `${esc(source.count || 0)} 条` : "失败"}</span>
              <span class="meta">${esc(source.description || source.type || "")}${source.error ? ` · ${esc(source.error)}` : ""}</span>
            </div>`,
          )
          .join("")
      : `<p class="loading-line">本轮还没有信源记录。</p>`;
  }

  function renderHealth(issue, health, schedule) {
    const host = $("#deskHealthList");
    if (!host) return;
    const run = health?.lastRun;
    const next = health?.nextRun || schedule?.scheduler?.nextRun;
    const rows = [
      ["当前版面", `${issue.meta.date} · 第 ${issue.meta.edition} 期`],
      ["采编状态", health?.collecting ? "正在读原文" : health?.lastError ? `上一轮：${health.lastError}` : "自动运行中"],
      ["最近一轮", run?.finishedAt ? `${UI.fmtDateTime(run.finishedAt)} · ${triggerLabel(run.trigger)} · ${run.status === "ok" ? "成功" : "失败"}` : "暂无记录"],
      ["下一班", next ? `${String(next.date).slice(5)} ${next.time}` : "—"],
      ["自动采集", (health?.scheduler?.times || []).join(" / ") || "—"],
      ["成刊时间", issue.meta.generatedAtLabel || "—"],
    ];
    host.innerHTML = rows.map(([label, value]) => `<div class="kv-row"><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join("");
  }

  function renderRuns(runs) {
    const host = $("#deskRuns");
    if (!host) return;
    if (!runs.length) {
      host.innerHTML = `<p class="loading-line">还没有运行记录。</p>`;
      return;
    }
    host.innerHTML = runs
      .slice(0, 8)
      .map((run) => {
        const s = run.stats || {};
        const detail = [
          `读完 ${s.itemCount ?? "—"} 条`,
          s.fullTextCount != null ? `全文 ${s.fullTextCount}` : null,
          s.translatedCount != null ? `译笔 ${s.translatedCount}` : null,
          s.droppedCount != null ? `放弃 ${s.droppedCount}` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        return `
          <div class="desk-row">
            <span class="title"><span class="status-dot ${run.status === "ok" ? "ok" : "error"}"></span>${esc(UI.fmtDateTime(run.finishedAt || run.startedAt))} · ${esc(triggerLabel(run.trigger))}</span>
            <span class="value">${run.status === "ok" ? "成功" : "失败"}</span>
            <span class="meta">${esc(detail)}${run.error ? ` · ${esc(run.error)}` : ""}</span>
          </div>`;
      })
      .join("");
  }

  function renderSchedule(schedule) {
    const host = $("#deskSchedule");
    if (!host) return;
    const events = schedule?.today || [];
    host.innerHTML = events.length
      ? events
          .map(
            (event) => `
            <div class="desk-row">
              <span class="title"><span class="status-dot ${event.status === "done" ? "ok" : ""}"></span>${esc(event.time || "—")} · ${esc(event.title)}</span>
              <span class="value">${event.status === "done" ? "已完成" : "待执行"}</span>
              <span class="meta">${esc(event.note || "")}</span>
            </div>`,
          )
          .join("")
      : `<p class="loading-line">今日值班表暂时是空的。</p>`;
  }

  async function init() {
    try {
      const [issue, health, runsData, schedule] = await Promise.all([
        UI.fetchJson("/api/issue"),
        UI.fetchJson("/api/health"),
        UI.fetchJson("/api/runs"),
        UI.fetchJson("/api/schedule"),
      ]);
      renderKpis(issue);
      renderSources(issue);
      renderHealth(issue, health, schedule);
      renderRuns(runsData.runs || []);
      renderSchedule(schedule);
    } catch (error) {
      const host = $("#deskSources");
      if (host) host.innerHTML = `<div class="empty-state"><strong>信源台暂时没连上</strong>${esc(error.message)}</div>`;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
