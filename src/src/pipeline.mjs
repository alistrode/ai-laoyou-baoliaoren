import { collectSources } from "./collect.mjs";
import {
  buildIssueFromItems,
  clusterItems,
  selectCandidates,
} from "./daily.mjs";
import { enrichCandidates } from "./enrich.mjs";
import { shanghaiDateKey } from "./time.mjs";
import {
  appendRun,
  loadIssue,
  saveIssue,
  saveRawCollected,
} from "./store.mjs";

/**
 * 纯判定：这次采集是否应该拒绝覆盖上一份完整内参。
 * 来源成功率闸门即使 --force 也不放宽；条数下降只影响非强制模式。
 */
export function qualityGateReason({
  previous,
  sourceOk = 0,
  sourceTotal = 0,
  collectedItems = null,
  itemCount = null,
  force = false,
}) {
  if (!previous) return null;
  if (sourceOk === 0) return "所有公开来源都不可达，保留上一份完整内参";
  if (sourceTotal > 0 && sourceOk / sourceTotal < 0.5) {
    return `本轮来源成功率仅 ${Math.round((sourceOk / sourceTotal) * 100)}%（${sourceOk}/${sourceTotal}），保留上一份完整内参`;
  }
  if (!force && collectedItems === 0) return "本轮没有采到任何线索，保留上一份完整内参";
  if (
    itemCount != null &&
    !force &&
    itemCount < Math.max(4, Math.ceil((previous.meta?.stats?.itemCount || 0) * 0.3))
  ) {
    return `本轮只成刊 ${itemCount} 条，明显少于上一期，保留上一份完整内参`;
  }
  return null;
}

/**
 * 采集 → 聚簇 → 选候选 → 还原原文/抽取正文 → 译笔 → 成刊 → 落盘。
 * 任何一步失败都会记录 run，但不会覆盖上一份完整内参。
 */
export async function runDaily({
  now = new Date(),
  trigger = "manual",
  log = () => {},
  force = false,
} = {}) {
  const startedAt = new Date();
  const runId = `run_${startedAt.getTime().toString(36)}`;
  const date = shanghaiDateKey(now);
  let collected = null;
  let enrichmentStats = null;
  let clusteredCount = 0;
  try {
    collected = await collectSources({ now, log });
    const previous = await loadIssue();
    if (collected.stats.sourceOk === 0) {
      throw new Error("所有公开来源都不可达，保留上一份完整内参");
    }
    const sourceTotal = collected.sources?.length || 0;
    const earlyReason = qualityGateReason({
      previous,
      sourceOk: collected.stats.sourceOk,
      sourceTotal,
      collectedItems: collected.items.length,
      force,
    });
    if (earlyReason) throw new Error(earlyReason);

    const clustered = clusterItems(collected.items);
    clusteredCount = clustered.length;
    const candidates = selectCandidates(clustered);
    const enrichStarted = Date.now();
    const enrichment = await enrichCandidates({ items: candidates, now, log });
    enrichmentStats = {
      ...enrichment.stats,
      elapsedMs: Date.now() - enrichStarted,
    };

    if (!enrichment.items.length) {
      throw new Error("候选中没有一条能读到完整正文并完成译笔，保留上一份完整内参");
    }
    const lateReason = qualityGateReason({
      previous,
      sourceOk: collected.stats.sourceOk,
      sourceTotal,
      itemCount: enrichment.items.length,
      force,
    });
    if (lateReason) throw new Error(lateReason);

    const issue = buildIssueFromItems({
      items: enrichment.items,
      collected,
      now,
      totalClustered: clustered.length,
      enrichmentStats,
    });
    await saveIssue(issue);
    await saveRawCollected(collected, date, now.toISOString());

    const run = {
      id: runId,
      trigger,
      date,
      status: "ok",
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      stats: {
        sourceOk: collected.stats.sourceOk,
        sourceError: collected.stats.sourceError,
        rawCount: collected.stats.rawCount,
        dedupedCount: clustered.length,
        candidateCount: enrichment.stats.candidateCount,
        fullTextCount: enrichment.stats.fullTextCount,
        translatedCount: enrichment.stats.translatedCount,
        droppedCount: enrichment.stats.droppedCount,
        itemCount: issue.meta.stats.itemCount,
        visibleCount: issue.meta.stats.visibleCount,
        elapsedMs: collected.stats.elapsedMs + enrichmentStats.elapsedMs,
      },
      error: null,
    };
    await appendRun(run);
    log(
      `成刊完成：第 ${issue.meta.edition} 期，${issue.meta.stats.itemCount} 条读完全文入版，${issue.meta.stats.verifiedCount} 条官方/多源，${issue.meta.stats.translatedCount} 条完成外电译笔，${enrichment.dropped.length} 条因正文或译笔未完成被放弃`,
    );
    return { issue, collected, enrichment, run };
  } catch (error) {
    const run = {
      id: runId,
      trigger,
      date,
      status: "error",
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      stats: collected
        ? {
            sourceOk: collected.stats.sourceOk,
            sourceError: collected.stats.sourceError,
            rawCount: collected.stats.rawCount,
            dedupedCount: clusteredCount,
            candidateCount: enrichmentStats?.candidateCount ?? null,
            fullTextCount: enrichmentStats?.fullTextCount ?? null,
            translatedCount: enrichmentStats?.translatedCount ?? null,
            droppedCount: enrichmentStats?.droppedCount ?? null,
            elapsedMs: collected.stats.elapsedMs + (enrichmentStats?.elapsedMs || 0),
          }
        : null,
      error: error.message,
    };
    await appendRun(run);
    throw error;
  }
}
