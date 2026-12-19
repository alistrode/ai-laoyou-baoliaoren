# 调度与自动化说明

## 1. 两条自动化路径

### A. 服务内调度（`server.mjs`）

- 时区固定为 `Asia/Shanghai`（`src/time.mjs` 内以 UTC+8 计算）；不依赖系统时区设置。
- `BRAND.collectTimes = ["08:00", "12:30", "18:30"]` 是实际采集触发点。
- 服务每 30 秒检查一次：只要当前时间落在某个采集点之后的 5 分钟窗口内，且该时间点今天还没触发过，就启动一轮采集。
- 服务启动时还会做一次“补跑”检查：如果当天已经过了某个采集点，而当前内参还不是今天的，或者 `lastCollectedAt` 早于今天最近一个采集点，会在启动后约 1.2 秒补跑。
- 采集串行：同一时刻只允许一轮 `collectInFlight`；重复点击“取新线索”会复用正在运行的那一轮。
- 采集失败不会覆盖上一份完整内参；错误写入 `data/collect-runs.json` 与 `/api/health` 的 `lastError`。

关闭服务内调度：

```powershell
$env:DISABLE_SCHEDULER = "1"
npm start
```

### B. Windows 计划任务（服务没开也能出报）

`scripts/install-task.ps1`（ASCII，兼容 Windows PowerShell 5.1）默认注册：

- 任务名：`AI-Laoyou-Daily`
- 时间：每天 `08:05`
- 执行：`powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File scripts\daily-collect.ps1`

```powershell
npm run install-task
```

`daily-collect.ps1` 不需要网页服务在线。它直接调用 `node scripts/collect.mjs --quiet`，把本轮输出追加到 `data/logs/daily-YYYYMMDD-HHmmss.log`。如果希望晚报也在服务没开时生成，可以再注册第二个任务，例如：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-task.ps1 -Time "18:35" -TaskName "AI-Laoyou-Evening"
```

### 建议组合

- 平时让桌面快捷方式拉起服务：服务内调度负责 08:00 / 12:30 / 18:30，页面自动更新，晚报也会生成。
- 如果电脑会关机或服务不常驻：保留 `AI-Laoyou-Daily` 计划任务，至少保证每天 08:05 有一份新日报；想要晚报再注册 18:35 第二个任务。
- 任务日志位于 `data/logs/`；`data/collect-runs.json` 记录最近 60 轮（CLI / 手动刷新 / 调度触发）的结果。

## 2. 一次采集的流程

```text
runDaily()
  ├─ collectSources()       27 个来源并行/限流，单源失败隔离
  ├─ clusterItems()         规范 URL + 标题相似度聚簇
  ├─ selectCandidates()     候选池：leak 12 / gossip 16 / tech 18 + 总榜前 5
  ├─ enrichCandidates()
  │    ├─ Google News 链接还原（google-news-url-decoder）
  │    ├─ 完整正文抽取（@extractus/article-extractor + 自定义 fetcher）
  │    ├─ RSS 全文回退（仅 content:encoded，且 ≥400 字符）
  │    ├─ 全文写入 data/articles/<id>.json
  │    └─ 外电标题/摘要译笔（Google 优先，MyMemory 兜底）
  ├─ buildIssueFromItems()
  │    ├─ pickLead()        头条优先爆料/八卦，中文线索优先（分差阈值 0.86）
  │    ├─ 三栏截取           leak 9 / gossip 10 / tech 11（加上头条后共 24 条可视）
  │    ├─ buildReport()     生成 Markdown 日报
  │    └─ 动态日程           CALENDAR_SEED + 当天自动日程 + 下次采集
  ├─ saveIssue()            原子写入：data/issue.json、archive、reports、public/data/issue.json
  ├─ saveRawCollected()     data/raw/<date>.json，便于排障
  └─ appendRun()            data/collect-runs.json
```

写入策略：先写临时文件，再 `rename` 覆盖；如果覆盖失败会删除旧文件再重命名。`issue.last-good.json` 保存上一份成功内参。服务启动时如果当前文件损坏，会回退到上一份完整备份。

质量闸门（有上一期时）：

- 本轮来源成功率低于 50%：拒绝覆盖，保留上一份完整内参。
- 非强制模式下，成刊条数低于上一期的 30%（且不足 4 条保护下限）：拒绝覆盖。
- 强制 `--force` 只放宽“条数下降”，不放宽来源成功率闸门。

这样即使遇到一时限流、断网或翻译端点失灵，页面也不会突然从 30 多条变成十几条。

## 3. 动态日程的数据结构

`src/config.mjs` 的 `CALENDAR_SEED` 是圈内观察窗种子：

```js
{
  id, date, time, title, kind, note, sourceName, sourceUrl
}
```

每次成刊或页面请求 `/api/schedule` 时，`decorateCalendar()` 会根据当前上海日期把状态算成 `today / upcoming / past`，不依赖人工改状态。每日自动日程由 `recurringDayEvents()` 动态生成：

```text
08:00 晨间自动采集
08:30 今日内参 · 阅读节点（日报已随 08:00 采集自动生成）
12:30 午间补料
18:30 傍晚补采与晚报
23:30 当日归档
```

页面时钟每秒更新，倒计时使用 `/api/health` 与当前期的 `nextRun`。如果页面一直开着并跨过采集点，前端会开始轮询 `/api/health`，等 `lastRun.finishedAt >= 采集点` 后自动拉取新一期。

## 4. 如何接入 LLM 文学化改写（可选）

当前标题/摘要的中文来自在线机器翻译 + 规则润色，**不强制任何 LLM key**。若要把“文学化”提升为人工编辑级，建议在 `enrichCandidates()` 之后、`buildIssueFromItems()` 之前加一层：

1. 只改写 `titleZh` / `summaryZh` / `analysis` 的展示文本，保留 `title`、`url`、`sources`、`confidence`、`category` 为规则与原文结果；
2. 在条目上保留 `originalTitle` 与 `rewrittenBy` 字段，并在 UI 标注“机器改写 / 润色”；
3. 失败时回退到机器初译，不允许因为 LLM 超时丢掉整期；
4. 不把 LLM 输出写进 `confidence`，可信度只能由第一方/多源规则决定；
5. 原文全文仍单独保存，不在 UI 中把改写冒充原文。

这样即使改写服务不可用，日报仍能照常生成。

## 5. 排查清单

- 页面 503：`data/issue.json` 尚未生成，先运行 `npm run collect`。
- 采集全员失败：检查网络是否能访问 `openai.com`、`google.com`、`github.com`、`hn.algolia.com`；但单个源失败不会导致整轮失败。
- 计划任务没跑：`schtasks /Query /TN AI-Laoyou-Daily /V /FO LIST`，并查看 `data/logs/` 最新日志。
- 端口冲突：`$env:PORT = "4191"; npm start`，同时用相同端口修改桌面快捷方式的启动脚本参数。
- 数据文件坏了：删除 `data/issue.json` 后重新 `npm run collect`；`issue.last-good.json` 会作为服务启动回退。
