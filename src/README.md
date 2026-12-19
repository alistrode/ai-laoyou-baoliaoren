# AI老友爆料人 · 雪窗报房

> 圈里的事，老友替你打听。  
> 读全文，再落笔。

一份把 AI 行业新闻当天排成报纸、把外电译成中文、把原文全文留在手里的每日内参。

这一版做了三件事：

1. **视觉与版式**：与津梁系站点（token经济眼、倍率台、情报台）对齐到同一套“珍珠雪景 / 墨 / 金线 / 雾蓝”材质，同时吸收报纸、传统纸媒与行业报告的版式：报头、双线、版次、多栏导语、按语、译笔、读数页、值班表、采编簿。
2. **内容闭环**：不再保留“只有标题、待核实”的占位。每一轮采集先还原原文地址，再用社区成熟的正文抽取方案拿到完整文章；拿不到正文或译不出的条目直接放弃，不硬塞进版面。
3. **桌面快捷方式**：三枚同族图标（雪窗听风盏 / 金线校样镜 / 墨色电报键），三枚桌面快捷方式分别打开头版、线索台、信源台。

## 立即运行

环境：Node.js 20+（20.11.1 实测可用；个别依赖在 20.19+ 下更干净）。

```powershell
cd src
npm install
npm run collect      # 首次约 2 分钟；仓库不附带运行时数据
npm start
```

打开：<http://127.0.0.1:4190>

桌面快捷方式：

| 快捷方式 | 打开页面 | 图标 |
|---|---|---|
| [AI老友爆料人.lnk](shortcuts/AI老友爆料人.lnk) | `/` 头版 / 今日内参 | `laoyou-front.ico` 雪窗听风盏 |
| [AI老友线索台.lnk](shortcuts/AI老友线索台.lnk) | `/leads.html` 全部已读全文线索 | `laoyou-leads.ico` 金线校样镜 |
| [AI老友信源台.lnk](shortcuts/AI老友信源台.lnk) | `/sources.html` 27 源状态 / 运行记录 / 值班 | `laoyou-sources.ico` 墨色电报键 |

图标家族预览：见 [screenshots/icon-family.png](screenshots/icon-family.png) 与 [public/icon-family.html](public/icon-family.html)。

## 这一版有什么

### 头版与版面

- **报头**：日期、期号、双线、报训、引文；真正的今日头版在折叠线以上。
- **A01 头版**：左侧主稿（中文标题、原题、双栏导语、老友按、信源脚注），右侧“本期提要”珍珠磨砂卡。
- **A02 按语与译笔**：老友按说明本期版面；外电译笔列出中文标题、原题、信源与翻译引擎。
- **A03 风声先到**：行业爆料。
- **A04 茶水间风向**：行业八卦。
- **A05 技术组注意**：技术细节变化。
- **A06 老友读数**：行业报告式数据页——栏目构成、信源结构、来源类型、高频标签四张横向条形图；口径、样本量与成刊时间写在图注。
- **A07 值班表**：今日自动日程 + 下一班倒计时 + 圈内观察窗（右侧一张墨色值班卡）。
- **A08 采编簿与更正**：27 路信源状态、采编规则、读全文与译笔边界。
- **过刊抽屉 / 日报下载**：每次成刊写入 `data/archive/<日期>.json`、`data/reports/<日期>.md`，页面可下载 Markdown。

### 全文与译笔

- **27 个公开来源**：第一方博客 5、媒体 RSS 4、GitHub Releases 5、Google News 公开索引 10、Hacker News 3。
- **原文地址还原**：Google News RSS 链接由社区解码器还原成发布者原始地址，并缓存。
- **完整文章抽取**：`@extractus/article-extractor` 读取正文；如果新闻索引抓不到，就回退到 RSS 正文。**拿不到正文的条目不进版面。**
- **全文存档**：正文写入 `data/articles/<id>.json`；首页与线索台弹窗先显示原文预览，点“展开全文”即可读完整原文，数据来自 `GET /api/article?id=...`。
- **中文译笔**：非中文条目的标题与摘要由 `node-google-translator` 初译、MyMemory 兜底；产品名、模型名与常见缩写先做稀有 token 占位保护，再还原，最后做中文排版和报纸式轻微润色。
- **不伪造**：译笔不改变信源、分类、可信度字段；原文全文保留原语种，原题与译文并排可见。素材仍以原文为准。

### 线索台与信源台

- **线索台 `/leads.html`**：本期完成全文与译笔的全部条目，支持关键词、栏目筛选、排序、详情弹窗与展开全文。
- **信源台 `/sources.html`**：采集流程五步、每个来源的状态与条数、最近几轮运行记录、下一班时间、今日值班表。
- **证据链**：每条线索保留原始链接、解析后的发布者链接、全文抽取引擎、字符数、抓取时间、翻译引擎、原题与中文标题。

### 交互与适配

- 昼读 / 夜读（`localStorage` 保存）；桌面 1440px 与手机 390px 实测无横向滚动。
- 搜索、筛选、排序、详情弹窗、展开全文、复制原文链接、过刊抽屉、手动“取新线索”。
- 手动刷新会触发完整流程（采集 → 还原地址 → 抓正文 → 译笔 → 成刊），首次约 2 分钟，缓存命中后约 30 秒。

## 自动采集与日报

### 服务内调度

服务启动后，按 `Asia/Shanghai` 时区：

| 时间 | 动作 |
|---|---|
| 08:00 | 晨间采集、读全文、译笔、成刊 |
| 08:30 | 今日内参阅读节点（日报已随 08:00 生成） |
| 12:30 | 午间补料 |
| 18:30 | 傍晚补采与晚报 |
| 23:30 | 当日归档 |

`collectTimes` 是实际触发点；服务启动时如果当天已过应采集时间而当前内参不是今天的，会补跑一次。环境变量：

```powershell
$env:PORT = "4190"                  # 默认 4190
$env:DISABLE_SCHEDULER = "1"        # 关闭服务内调度
$env:HOST = "127.0.0.1"             # 默认只监听本机
$env:ARTICLE_CACHE_HOURS = "6"      # 原文缓存小时数
$env:ENRICH_MIN_CHARS = "180"       # 原文正文最少字符数
$env:MYMEMORY_EMAIL = "you@example.com"  # 可选：自己的 MyMemory 配额标识；留空则不发送 de 参数
npm start
```

### Windows 计划任务

`npm run install-task` 注册任务 `AI-Laoyou-Daily`，每天 08:05 调用 `scripts/daily-collect.ps1`。任务已实际触发并返回 success（LastTaskResult = 0）。日志写入 `data/logs/daily-YYYYMMDD-HHmmss.log`。

服务内调度负责 12:30 / 18:30；服务没开时，计划任务至少保证每天 08:05 出一份新日报。想要晚报也在服务没开时生成，可再注册一个 18:35 的任务：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-task.ps1 -Time "18:35" -TaskName "AI-Laoyou-Evening"
```

### 手动采集

```powershell
npm run collect          # 详细日志
npm run collect:quiet    # 适合计划任务
node scripts/collect.mjs --force   # 强制覆盖（即使正文抓取少于预期）
```

## 全文、翻译与社区方案

这一版没有自己重写 Google News 解码器、正文提取器或翻译器，选型如下：

| 环节 | 选型 | 实测与理由 |
|---|---|---|
| Google News 链接还原 | `google-news-url-decoder@1.2.2` | 实测 4/4 中文 + 6/6 英文成功，0.9–2.4 秒/条；纯 Node 跟随重定向会停在 `news.google.com`。旧候选 `decode-google-news-url` 会把 query 里的 `=`/`&` 转义成 `\u003d`/`\u0026`，已替换。 |
| 完整正文抽取 | `@extractus/article-extractor@9.0.1` + 自定义 UA/Referer fetcher | 38 条候选中 34 条拿到完整正文（约 64 秒含解码）；中文财联社、TechCrunch、OpenAI、GitHub Releases 均成功。随后版面复核移除 1 条与 AI 无关的 OpenAI 经济评论。 |
| 英译中 | `node-google-translator@1.0.1` + MyMemory REST 兜底 | Google 有时 ECONNRESET/429，因此两条通道互备、逐条限速、失败重试与缓存；默认不发送假的 MyMemory `de` 邮箱。 |
| 编译/排版 | 自写 `src/enrich.mjs` | 产品名占位保护、中文标点收束、报纸标题润色；不把产品名硬译成“奥拉玛 / 双子座氦气”。 |

已评估但未采用的方案：

- **Argos Translate**：官方 master 1.11.1 + en→zh 1.9 模型可在 `CT2_USE_MKL=0` 下运行（约 81.7MB，峰值 183MB，首条 4.26s，之后 0.5–0.9s/条），但需要 Python 运行时，译文品牌名同样需要保护；本机内存只有约 1GB 空闲，PyPI 版本还会拉 torch/stanza，故作为备选而非主路径。
- **transformers.js q8（opus-mt-en-zh）**：模型 108MB 可下载，但推理阶段在 8GB 机器上内存不足；不纳入日常自动化。
- **本机 Ollama**：qwen2.5:1.5b / 7b-instruct 均因空闲内存不足加载失败，不采用。
- **付费/登录接口**：不引入 API key，不绕过付费墙、登录或验证码。

详细说明见 [docs/FULLTEXT-PIPELINE.md](docs/FULLTEXT-PIPELINE.md)。

### 没有拿到正文，会怎样？

- 单条失败：写进运行日志，该条不出现在本期与线索台；不会用标题冒充正文。
- 整轮失败：保留上一份完整内参，不覆盖。
- 来源失败：仍在本期“采编簿”中显示错误，不伪造成成功。

### 可信度标签（只描述来源，不再使用“待核实”）

- **官方发布**：第一方博客、官方发布页或项目 Releases。
- **多源对读**：至少两家独立来源出现同一事件，按来源名去重。
- **单一信源**：本轮只见到一处公开出处。只说明出处数量，不是质量评级。
- **原文已阅**：一般媒体来源，已取得正文但未达到官方/多源。

## 验证与测试

```powershell
npm run check    # 关键前后端 JS 语法检查
npm test         # 16 项离线测试
```

测试覆盖：RSS/Atom 解析、HTML 清洗（含行内标签与英文缩写）、实体解码、AI 相关性、敏感/营销过滤、分类边界（数据泄露 vs 爆料、评价 vs 估值）、标签误报、分析文案、URL 规范化、标题相似度与多源聚簇、全文清洗、产品名保护、译笔润色、上海时区调度、成刊与日报 Markdown、质量闸门、已生成快照的全文/翻译字段与“无未验证字样”检查。

最近一次完整内参的实测（2026-12-19）：

- 27/27 个来源成功；146 条原始线索；聚簇去重后 136 条；38 条候选读全文；34 条读完全文，4 条因正文/译笔未完成被放弃；版面复核再移除 1 条与 AI 无关的 OpenAI 经济评论，最终 33 条入版。
- 官方发布 15 条、多源对读 0 条、单一信源 18 条；外电译笔 19 条；已读全文 33 条。
- 浏览器交互：搜索、栏目筛选、排序、详情弹窗、展开全文、手动刷新、昼/夜主题均已实测；三个页面 console 无报错。
- 响应式：在真实 390×844 CSS 视口下，头版、线索台、信源台 `document.scrollWidth = 390`，无横向滚动；桌面截图均为 1440×900。
- Windows 计划任务 `AI-Laoyou-Daily` 实测 `LastTaskResult = 0`。

质量闸门：单轮来源成功率低于 50%、候选大幅减少或成刊条数明显少于上一期时，保留上一份完整内参，不用残缺数据覆盖。一次低成功率重采曾把内参短暂缩成 12 条；现已加入质量闸门，并恢复到 33 条完整版本。

数字随采集变化，以 `/api/health` 与 `data/issue.json` 为准。

## API

- `GET /api/health`：服务、期号、成刊时间、采集中、下次采集、调度状态、最近一轮。
- `GET /api/issue`：当前一期完整内参（含全文预览、翻译字段、完整 `items`）。
- `GET /api/issue?date=YYYY-MM-DD`：指定日期过刊。
- `GET /api/issues`：过刊列表摘要。
- `GET /api/article?id=<articleId>`：完整原文全文（来自 `data/articles/<id>.json`）。
- `GET /api/schedule`：今日自动日程、圈内观察窗、下一班。
- `GET /api/runs`：最近 20 轮采集记录（含读全文、译笔、放弃条数）。
- `GET /api/report?date=YYYY-MM-DD[&download=1]`：Markdown 日报。
- `POST /api/collect`：后台启动完整流程，返回 202；`?wait=1` 同步等待；`?force=1` 强制覆盖。

## 目录

```text
ai-laoyou-baoliaoren/
├─ server.mjs                    基于 Node 内置 http 的 Web 服务 / API / 静态文件 / 调度
├─ package.json                  Node 依赖与脚本
├─ src/
│  ├─ config.mjs                 品牌、来源、查询、关键词、日程种子
│  ├─ rss.mjs                    RSS/Atom 解析、content:encoded 保留、实体清洗
│  ├─ classify.mjs               分类、过滤、标签、实体、可信度、按语
│  ├─ time.mjs                   Asia/Shanghai 日期、期号、日程
│  ├─ collect.mjs                27 个来源任务
│  ├─ enrich.mjs                 Google News 还原、正文抽取、译笔、缓存
│  ├─ daily.mjs                  聚簇、候选、头条、成刊、日报 Markdown
│  ├─ store.mjs                  原子写、归档、完整文章存取
│  └─ pipeline.mjs               采集→读全文→译笔→成刊
├─ scripts/
│  ├─ collect.mjs
│  ├─ test.mjs
│  ├─ launch-ai-laoyou.ps1       -Page 支持（头版/线索台/信源台）
│  ├─ daily-collect.ps1
│  ├─ install-task.ps1
│  ├─ make-snow-icons.mjs        SVG 图标母版 + Edge 无头渲染
│  └─ icons-to-ico.py            PNG 尺寸与多尺寸 ICO
├─ public/
│  ├─ index.html                 头版 / 按语译笔 / 三栏 / 读数 / 值班 / 采编
│  ├─ leads.html                 线索台
│  ├─ sources.html               信源台
│  ├─ styles.css                 基础组件
│  ├─ broadsheet.css             雪窗报房主题与纸媒/行业报告版式
│  ├─ app.js                     头版与弹窗
│  ├─ subpage.js                 子页公共（主题/健康/工具）
│  ├─ leads.js                   线索台逻辑
│  ├─ sources.js                 信源台逻辑
│  ├─ brand/logo.svg             简化报头标 / 听风盏
│  ├─ brand/worldtree.avif|webp  与津梁系同一片雪世界树
│  └─ icons/snow-desk/           三枚 SVG + PNG + ICO
├─ shortcuts/                    三枚经用户确认的桌面快捷方式原文件
├─ data/
│  ├─ issue.json                 最新一期
│  ├─ archive/<日期>.json        过刊
│  ├─ reports/<日期>.md          Markdown 日报
│  ├─ articles/<id>.json         完整原文全文
│  ├─ raw/<日期>.json            原始采集结果（排障）
│  ├─ url-cache.json             Google News 还原缓存
│  ├─ article-cache.json         原文抽取缓存
│  ├─ translate-cache.json       译笔缓存
│  ├─ collect-runs.json          运行记录
│  └─ logs/                      计划任务日志
├─ docs/
│  ├─ RESEARCH-BILIBILI.md       B站爆料类 AI 日报内容形态调研
│  ├─ FULLTEXT-PIPELINE.md       全文与翻译方案选型记录
│  └─ SCHEDULING.md              调度与自动化
├─ screenshots/
└─ README.md
```

仓库不包含 `data/` 下的运行期文件与 `public/data/issue.json`，只保留说明文件；首次运行 `npm run collect` 后它们会在本机生成。`src/shortcuts/` 是本仓库允许入库的三枚快捷方式原文件（见 [shortcuts/](shortcuts/)）。

## 截图

- `screenshots/desktop-home.png`：雪窗报房头版（昼读）
- `screenshots/desktop-notes.png`：按语与译笔
- `screenshots/desktop-reading.png`：老友读数（行业报告页）
- `screenshots/desktop-night.png`：夜间报房
- `screenshots/desktop-leads.png`：线索台
- `screenshots/desktop-sources.png`：信源台
- `screenshots/mobile-home.png`：手机头版（390×844）
- `screenshots/icon-family.png`：三枚雪窗图标

## 信源清单（27 个任务）

- **第一方 RSS（5）**：OpenAI News、Google AI Blog、Google DeepMind、Hugging Face Blog、Mistral AI Blog
- **媒体 RSS（4）**：TechCrunch AI、The Verge AI、量子位、IT之家（IT之家只保留标题与 AI 强相关的条目）
- **GitHub Releases（5）**：Ollama、vLLM、Transformers、ComfyUI、llama.cpp
- **Google News 公开索引（10）**：AI 爆料、大模型传闻、OpenAI 动向、Claude/Anthropic、AI 资本与人事、模型与技术、AI leak/rumor、OpenAI/Anthropic 新闻、AI 商业与人事、AI 模型发布
- **Hacker News Algolia 公开接口（3）**：AI、LLM、OpenAI/Anthropic

## 边界

- **原文是唯一事实底稿。** 标题译笔、分类、按语都是编辑加工；事实以原文全文与信源为准。
- **外电译笔是机器初译 + 轻度润色**，不是人工精译；产品名和模型名从原文，标题结构可能有机器味，已在 A02 与详情中保留原题，方便对照。
- **完整文章不是“全文翻译”**：当前翻译的是标题与摘要，原文全文保留原语种，可在详情中展开。这样既保留原文，也避免整篇机器翻译的成本和误译风险。
- **不绕过付费墙/登录/验证码**。WSJ、BigGo 等站点抓取失败时直接放弃该条，不伪造全文。
- **不验证真实性**：本站是公开信息整理与自动成刊工具，不对爆料或任何公司经营情况作确认，不构成投资建议。
- **B站** 是内容形态调研对象，不是默认抓取源；原因见 [docs/RESEARCH-BILIBILI.md](docs/RESEARCH-BILIBILI.md)。
- **视觉素材**：雪世界树底图与津梁系站点同源，使用在同一用户的本地项目中；三枚图标器物（听风盏 / 校样镜 / 电报键）为 AI老友新绘，不复用津梁的眼睛、算盘、雷达画面。

## 参考

- [津梁token经济眼](https://github.com/alistrode/jinliang-token-eye)（视觉体系与三枚快捷方式的组织方式）
- B站 AI 爆料类日报内容形态调研：
  - [核弹来袭！月之暗面 Kimi K3.2 被曝跑出最终检查点，智谱 GLM-5.5 被曝即将推出](https://www.bilibili.com/video/BV1cumdzhEKg/)
  - [美国四州起诉 OpenAI、Deepseek 等公司，要求暂停发布新模型 \| 12月17日AI日报第612期](https://www.bilibili.com/video/BV13VmozmEu7/)
  - [OpenAI 11 周年，GPT-6.3 Astra 最新靠谱爆料](https://www.bilibili.com/video/BV14vC4zjE56)
  - [Gemini Helium 已可在 Vertex AI 调用，马斯克称 Grok 4.8 下周发布 \| 12.18 晚报](http://www.bilibili.com/video/av117806658100979)
- 当日新闻示例：[梭哈 AI · AI 日报 12 月 16 日](https://www.163264.com/27010)、[AGI HUNT · 2026-12-17](https://agihunt.info/daily/2026-12-17)、[The AI Gazette · 2026-12-18](https://luongnv.com/news/reports/2026-12-18-morning.md)
- 正文抽取与译笔选型：见 [docs/FULLTEXT-PIPELINE.md](docs/FULLTEXT-PIPELINE.md)

## 下一步可以继续做

- 接入一个人工/LLM 润色层，把机器初译标题改得更像报纸标题（当前已留好 `titleZh/summaryZh` 字段，不破坏原文与信源）。
- 为计划任务增加 18:35 的晚报任务；或在常开的机器上保持服务运行，让服务内调度接管。
- 把 B站某个具体 UP 主接成专门的信源（需要单独的视频转写与核验流程）。
