# 运行时数据（不入库）

本目录由采集与成刊过程生成：

- `issue.json` / `issue.last-good.json`：最新一期与上一份完整内参
- `archive/`、`reports/`：过刊与 Markdown 日报
- `articles/`：抓取到的第三方完整文章
- `raw/`：本轮原始采集结果
- `collect-runs.json`：运行记录
- `url-cache.json`、`article-cache.json`、`translate-cache.json`：抓取与译笔缓存
- `logs/`：计划任务日志

仓库不提交以上内容。首次运行请在 `src/` 执行 `npm run collect`；已有数据不会被仓库覆盖。第三方全文与译笔仅用于本地个人阅读与归档。
