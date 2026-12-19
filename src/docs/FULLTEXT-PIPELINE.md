# 全文获取与译笔：社区方案选型记录

目标：不再把“只有标题、待核实”的线索端上桌，而是实际拿到完整文章正文；英文条目再做中文标题/摘要译笔。原则是**用社区成熟组件，不自己重造解码器/抽取器/翻译器**，同时不绕过付费墙、登录或验证码。

调研与实测时间：2026-12-19（Asia/Shanghai）。部分方案测试在独立临时目录进行，正式项目只保留最终选用的三个 npm 依赖。

## 1. Google News RSS 链接还原

问题：Google News RSS 的 `<link>` 不是发布者地址，直接 `fetch` 跟随重定向通常停在 `news.google.com/rss/articles/...`，拿不到正文。

社区候选：

- `decode-google-news-url@0.1.0`：支持 legacy protobuf 与现代 batchexecute 两类 token；但存在 query 转义 bug（`=`/`&` 变成字面量 `\u003d`/`\u0026`）。
- `google-news-url-decoder@1.2.2`：Node >=18，依赖 `node-html-parser`。
- `google-news-decoder@1.0.1` / `@webcrawlerapi/google-news-url-resolver` 等。

实测：

- 纯 Node `fetch` 跟随重定向：不可用（最终 URL 仍为 `news.google.com`，偶发 429）。
- `decode-google-news-url@0.1.0`：4 条中文 RSS 链接全部还原出原始发布者地址，但第 4 条返回 `?aid\u003d...\u0026cid...`，随后会导致 404/错误地址。
- `google-news-url-decoder@1.2.2`：调研中 4/4 中文 + 6/6 英文成功，0.9–5.9 秒/条；项目正式全量运行 38 条候选中也未见解析异常。
- 另一种 resolver 批量时出现过 RATE_LIMITED；不采用。
- 结论：正式项目使用 `google-news-url-decoder@1.2.2`，并对返回地址做 Unicode 转义还原、`http(s)` 校验。失败时把该条记为“原文地址解析失败”并放弃，不保留标题占位。

缓存：`data/url-cache.json`，成功缓存 30 天，失败缓存 6 小时。

## 2. 完整文章正文抽取

社区候选：

- `@extractus/article-extractor@9.0.1`（基于 `@mozilla/readability` + `linkedom`）：Node 原生、无浏览器、少量依赖。
- `@mozilla/readability` + `jsdom` / `linkedom` 自行组装。
- Python `trafilatura@2.4.0`：抽取质量很好，19–141ms/篇，但安装约 173 秒且引入 Python 运行时，不适合本项目日常 Node 采集。
- 浏览器自动化：更重，不作为默认路径。

实测（`@extractus/article-extractor` + 自定义 UA/Referer，并发 4）：

- 一轮 38 条候选中 34 条可取得完整正文（含解码共约 64 秒，其中正文抽取约 40 秒）；其余因 403/429、JS 跳转壳或正文过短被放弃。
- 成功的典型：财联社 876 字符、OpenAI 官方长文 9,266 字符、TechCrunch 4,558 字符、GitHub Release、Hugging Face 长文、Google AI / DeepMind 博客。
- 失败的典型：BigGo 429、WSJ 403、部分站点 400/JS 壳。**失败即放弃**，不绕过反爬。
- 行内标签处理：正文 HTML 中 `<em>`/`<span>` 等行内标签不插入空格，避免 “you’re” 被拆成 “you’ re”。

RSS 回退规则：

- 只有 `content:encoded` / Atom `<content>` 才作为全文候选；普通 `<description>` 永远只当摘要。
- 只有该内容不少于 400 字符且明显长于摘要时，才在正文抽取失败后作为回退；否则宁可放弃该条，也不拿摘要冒充全文。
- 回退正文仍带有 `rss-fallback` 引擎标记。

缓存与存储：

- 抽取缓存 `data/article-cache.json`（默认 6 小时，`ARTICLE_CACHE_HOURS` 可调）。
- 完整正文写 `data/articles/<articleId>.json`。
- 期号数据只存 1,400 字符预览；详情弹窗通过 `GET /api/article?id=<id>` 读完整全文。这样首页 JSON 不会爆炸，同时全文可读。

## 3. 英译中

社区候选与实测结论：

| 方案 | 实测 | 取舍 |
|---|---|---|
| `node-google-translator@1.0.1` | 10 条标题 10/10；之后曾出现 ECONNRESET 限额 | 作为主通道，逐条限速 + 重试 |
| MyMemory REST（`api.mymemory.translated.net`） | 带真实 `de` 配额标识时 8/8 成功；有每日字符配额 | 作为备用通道，缓存译文 |
| `bing-translate-api@4.3.1` / `@vitalets/google-translate-api` | 调研时低量 3/3 成功；Bing `edge.microsoft.com/translate/auth` 曾 404 | 不纳入当前主链路，留作备选 |
| LibreTranslate 公共实例 | 多数要求 API key 或 403/502 | 不采用 |
| 本机 Ollama | qwen2.5:1.5b 与 7b 在 8GB 内存、约 1GB 空闲时加载失败 | 不采用 |
| transformers.js q8（opus-mt-en-zh） | 模型可下载，推理时分配约 133MB 失败（内存不足） | 不采用 |
| Argos Translate（官方 master 1.11.1 + en→zh 1.9） | `CT2_USE_MKL=0` 后可运行，约 81.7MB，峰值 183MB，首条 4.26s，后续 0.5–0.9s/条；但需 Python 运行时，品牌名同样需要保护 | 仅作为离线备选 |

当前实现：

- 每轮对候选逐条翻译；`translateCached()` 先查 `data/translate-cache.json`（30 天），再按 Google → MyMemory 顺序尝试，失败退避重试。
- `MYMEMORY_EMAIL` 默认留空：只有用户自己配置真实邮箱时才发送 `de` 参数，不使用假的配额邮箱。
- 对标题与摘要分别翻译；每条只对非中文文本发起请求。
- 产品名/模型名/缩写采用占位保护（`maskProtectedTerms`），占位符是 `QZXP0QZX` 这类稀有字母数字 token（Argos / transformers.js / 在线端都能原样保留）；如 `Gemini Helium`、`GPT-Live-1.2`、`Mistral 5`、`OpenAI`、`LoRA`、`vLLM` 等不硬译。
- 标题在译文之后做轻度“报纸化”处理：`发布 带有全双工视频的 GPT-Live-1.2` → `GPT-Live-1.2 发布：支持全双工视频`；同时统一中文标点与中拉丁间距。
- 译文相同（纯产品名，如 `Gemini Helium`）时不制造伪翻译；仍保留原题。

已知局限：

- 机器初译不是人工精译，仍会出现生硬标题；所以页面把“按语与译笔”独立成版，同时保留原题与原文。若“文学化”是硬验收，需要额外 LLM 或人工润色，纯 NMT 只能标为机器翻译。
- 当前只翻译标题与摘要，**不整篇翻译**；原文全文保留原语种，避免整篇机器翻译的成本和误译风险。
- 免费翻译端点变化快；失败条目会被放弃（不冒充已翻译），部分条目可能因此缺席。

## 4. 与“不要保留未验证”的关系

- 上版条件：**取得完整正文** + 非中文条目完成标题/摘要翻译。
- 无法满足的条目：记入运行日志，不进入 `issue.json`、线索台与日报。单轮来源成功率低于 50%（有上一期时）或成刊条数断崖式下降时，整轮回滚，保留上一份完整内参。
- 界面不再出现“待核实 / 未验证 / 未坐实 / 待交叉”等词；只保留事实性的来源标签：`官方发布`、`多源对读`、`单一信源`、`原文已阅`。
- 这不等同于“事实已经过独立审计”；来源标签只说明出处结构，不替代读者核对原文。

## 5. 合规与边界

- 只抓取公开可访问的网页/公开 RSS/公开 JSON 接口。
- 不登录、不绕过付费墙、不处理验证码、不抓取私信/评论区。
- 抓取失败即放弃，不伪造正文；翻译失败即放弃，不伪造译文。
- 全文用于本地个人阅读与归档；公开分发时请关注原始内容的版权与引用规范。

## 6. 复现与排障

```powershell
npm run collect            # 首次较慢：约 2 分钟；缓存命中后约 30 秒
npm run collect:quiet
```

清除缓存后重新抽取：

```powershell
Remove-Item data\article-cache.json -ErrorAction SilentlyContinue
# 只想重译：
Remove-Item data\translate-cache.json -ErrorAction SilentlyContinue
```

查看某条原文：

```powershell
$issue = Invoke-RestMethod http://127.0.0.1:4190/api/issue
$id = $issue.lead.fullText.articleId
(Invoke-RestMethod "http://127.0.0.1:4190/api/article?id=$id").article.fullText
```

失败排查顺序：

1. `data/collect-runs.json` 看本轮是否失败、放弃多少条；
2. `data/raw/<日期>.json` 看来源与候选；
3. 检查网络是否能访问 Google News 解码、发布者页面、MyMemory / Google 翻译；
4. 缓存过期后可强制重跑。
