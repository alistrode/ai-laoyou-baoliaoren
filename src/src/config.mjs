export const BRAND = {
  name: "AI老友爆料人",
  english: "AI OLD FRIEND · LEAK DESK",
  tagline: "圈里的事，老友替你打听。",
  description: "一份带茶味的 AI 行业日参：行业爆料、行业八卦、技术细节变化，每天自动采集、去重与成刊。",
  timezone: "Asia/Shanghai",
  port: Number(process.env.PORT || 4190),
  collectTimes: ["08:00", "12:30", "18:30"],
  reportTime: "08:30",
  windowHours: 48,
  editionEpoch: "2026-12-19",
};

export const CATEGORIES = {
  leak: {
    key: "leak",
    label: "行业爆料",
    english: "THE WHISPER",
    numeral: "壹",
    blurb: "还没官宣的、刚刚冒头的、需要先记在小本本上的。",
  },
  gossip: {
    key: "gossip",
    label: "行业八卦",
    english: "THE TEA ROOM",
    numeral: "贰",
    blurb: "人往哪走、钱往哪流，茶水间里往往比发布会更早。",
  },
  tech: {
    key: "tech",
    label: "技术细节变化",
    english: "THE CHANGELOG",
    numeral: "叁",
    blurb: "模型、价格、接口与开源生态里，真正会落到工程里的变化。",
  },
};

export const CATEGORY_ORDER = ["leak", "gossip", "tech"];

/**
 * 第一方与媒体 RSS。第一方来源用于给爆料“落锤”，媒体来源负责捕捉风声。
 * max 是每个来源每轮最多保留的条数，weight 只参与站内排序，不代表事实权重。
 */
export const RSS_SOURCES = [
  {
    id: "openai",
    name: "OpenAI News",
    type: "official",
    feed: "https://openai.com/news/rss.xml",
    max: 6,
    weight: 6,
    requireAI: false,
  },
  {
    id: "google-ai",
    name: "Google AI Blog",
    type: "official",
    feed: "https://blog.google/technology/ai/rss/",
    max: 5,
    weight: 5,
    requireAI: false,
  },
  {
    id: "deepmind",
    name: "Google DeepMind",
    type: "official",
    feed: "https://deepmind.google/blog/rss.xml",
    max: 5,
    weight: 5,
    requireAI: false,
  },
  {
    id: "huggingface",
    name: "Hugging Face Blog",
    type: "official",
    feed: "https://huggingface.co/blog/feed.xml",
    max: 5,
    weight: 4,
    requireAI: false,
  },
  {
    id: "mistral",
    name: "Mistral AI Blog",
    type: "official",
    feed: "https://mistral.ai/rss.xml",
    max: 4,
    weight: 5,
    requireAI: false,
  },
  {
    id: "techcrunch",
    name: "TechCrunch AI",
    type: "media",
    feed: "https://techcrunch.com/category/artificial-intelligence/feed/",
    max: 6,
    weight: 4,
    requireAI: false,
  },
  {
    id: "verge",
    name: "The Verge AI",
    type: "media",
    feed: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
    max: 6,
    weight: 4,
    requireAI: false,
  },
  {
    id: "qbitai",
    name: "量子位",
    type: "media",
    feed: "https://www.qbitai.com/feed",
    max: 6,
    weight: 4,
    requireAI: false,
  },
  {
    id: "ithome",
    name: "IT之家",
    type: "media",
    feed: "https://www.ithome.com/rss/",
    max: 12,
    weight: 3,
    requireAI: true,
  },
];

export const GITHUB_REPOS = [
  { repo: "ollama/ollama", name: "Ollama", weight: 4 },
  { repo: "vllm-project/vllm", name: "vLLM", weight: 4 },
  { repo: "huggingface/transformers", name: "Transformers", weight: 4 },
  { repo: "comfyanonymous/ComfyUI", name: "ComfyUI", weight: 3 },
  { repo: "ggml-org/llama.cpp", name: "llama.cpp", weight: 4 },
];

export const NEWS_QUERIES = [
  { id: "zh-leak", label: "AI 爆料", query: "AI 爆料 when:2d", lang: "zh", max: 8 },
  { id: "zh-model-rumor", label: "大模型传闻", query: "大模型 传闻 OR 曝光 when:2d", lang: "zh", max: 8 },
  { id: "zh-openai", label: "OpenAI 动向", query: "OpenAI 发布 OR 传闻 when:2d", lang: "zh", max: 8 },
  { id: "zh-claude", label: "Claude / Anthropic", query: "Anthropic OR Claude 发布 OR 爆料 when:3d", lang: "zh", max: 6 },
  { id: "zh-business", label: "AI 资本与人事", query: "AI 融资 OR 收购 OR 离职 OR 加入 when:3d", lang: "zh", max: 8 },
  { id: "zh-tech", label: "模型与技术", query: "AI 模型 开源 OR 发布 OR 降价 when:2d", lang: "zh", max: 8 },
  { id: "en-leak", label: "AI leak / rumor", query: "AI leak OR rumor when:2d", lang: "en", max: 8 },
  { id: "en-labs", label: "OpenAI / Anthropic news", query: "OpenAI OR Anthropic OR Gemini when:2d", lang: "en", max: 8 },
  { id: "en-business", label: "AI business & people", query: "AI startup funding OR acquisition OR hires when:3d", lang: "en", max: 8 },
  { id: "en-release", label: "AI model release", query: "AI model release OR open weights when:2d", lang: "en", max: 8 },
];

export const HN_QUERIES = [
  { id: "hn-ai", label: "Hacker News · AI", query: "AI", max: 8 },
  { id: "hn-llm", label: "Hacker News · LLM", query: "LLM", max: 8 },
  { id: "hn-labs", label: "Hacker News · OpenAI/Anthropic", query: "OpenAI OR Anthropic", max: 8 },
];

export const AI_RELEVANCE =
  /(?:\bAI\b|A\.I\.|人工智能|大模型|语言模型|基础模型|\bLLM\b|\bGPT\b|ChatGPT|OpenAI|Anthropic|Claude|Gemini|DeepSeek|Kimi|Qwen|通义|智谱|\bGLM\b|月之暗面|混元|Hunyuan|Seedance|Llama|Mistral|Grok|xAI|智能体|\bAgent(?:s|ic)?\b|多模态|生成式|机器学习|深度学习|神经网络|Transformer|算力|\bGPU\b|英伟达|Nvidia|OpenRouter|Hugging Face|open[- ]weights?|diffusion|inference|fine[- ]tun|RAG|\bMCP\b|文生图|文生视频|具身智能|机器人|自动驾驶|强化学习|推理模型)/i;

export const LEAK_KEYWORDS =
  /(?:爆料|传闻|曝光(?!机)|泄露|泄漏|偷跑|提前|消息人士|内部人士|据悉|据称|消息称|据说|或将|疑似|尚未官宣|未发布|小道消息|流出|剧透)|(?:\b(?:leaks?|leaked|rumou?rs?|exclusive|scoop|spotted|tipped|upcoming|unannounced|reportedly|may launch|could launch)\b)/i;

export const GOSSIP_KEYWORDS =
  /(?:离职|辞职|加入|跳槽|挖角|换帅|接任|裁员|内斗|宫斗|互怼|开撕|口水战|道歉|绯闻|恋情|离婚|结婚|诉讼|起诉|被告|索赔|调查|监管|罚款|禁令|融资|估值|收购|并购|合并|上市|财报|营收|亏损|份额|排名|夺权|创始人|总裁|首席科学家|合伙人|团队出走|股权|薪酬|分红|政策|法案|听证|合规|选举|民意|调查显示|逼走|出走|争夺|豪赌|内幕|知情人士|逼宫|重组|拆伙|决裂|反目|倒戈|抢人)|(?:\b(?:resign(?:s|ed)?|step down|steps down|departure|hires?|hired|poach(?:es|ed)?|layoffs?|lawsuit(?:s)?|sued|sues|court|regulators?|regulations?|election|post-election|governance|investigations?|fined|fines|penalt(?:y|ies)|funding|valuation|acquisitions?|acquires?|mergers?|IPO|earnings|revenue|founder|CEO|poached|feud|beef|settlement)\b)/i;

/** “raises $40M / raises funding” 才算融资八卦；“raise the threshold” 是技术语境。 */
export const FUNDING_RAISE_PATTERN =
  /\braises?\b[^.\n]{0,40}(?:\$|€|£|\b(?:million|billion|seed|series [a-f]|funding|valuation)\b)/i;

export const TECH_KEYWORDS =
  /(?:发布|开源|更新|升级|版本|模型|权重|参数|上下文|窗口|价格|定价|降价|免费|接口|基准|评测|跑分|推理|训练|微调|量化|蒸馏|芯片|算力|缓存|延迟|吞吐|多模态|视频生成|图像生成|语音|智能体|工具调用|函数调用)|(?:\b(?:releases?|launch(?:es|ed)?|open[- ]sourc\w*|open[- ]weight\w*|weights?|models?|LLMs?|benchmark\w*|context window|tokens?|pricing|prices?|API|SDK|inference|training|fine[- ]tun\w*|quantiz\w*|distill\w*|chips?|GPU|cache|latency|multimodal|video models?|image models?|agents?|tool use|deprecat\w*|changelog|MCP)\b)/i;

/** 点击率很高、但和“圈内爆料”无关的极端社会新闻，直接过滤。 */
export const SENSITIVE_KEYWORDS =
  /(suicide|self[- ]harm|自残|自杀|强奸|性侵|猥亵|性骚扰|虐杀|杀人|谋杀|尸体|吸毒|色情|裸照|nudes?\b|sexual assault|家暴|枪击|mass shooting|校园枪击|未成年.*(?:性|裸)|偷拍)/i;

/** 客户案例、应用下载推广、活动报名等营销内容，不作为线索。 */
export const PROMO_PATTERNS = [
  /\/(customer-stories|customers|case-studies|success-stories)\//i,
  /(customer story|case study|success story|is making ai everyone|download the app|try the new .* app|sign up now|register now|webinar|holiday gift|merch drop)/i,
  /(global post-election report|post-election report|election integrity report|annual impact report)/i,
  /\bmarket beyond your means\b/i,
];

export const TAG_RULES = [
  { label: "模型发布", re: /(模型(?:发布|上线|更新)|正式发布|发布(?:新)?(?:模型|版本|系统|产品|功能)|推出(?:新)?(?:模型|版本|产品|系统)|上线|release|launch|unveil|introduc)/i },
  { label: "开源权重", re: /(开源|开放权重|open[- ]source|open[- ]weight|weights|apache|mit license)/i },
  { label: "融资", re: /(融资|募资|估值|funding|raises|series [a-f]|valuation)/i },
  { label: "收购", re: /(收购|并购|合并|acquisition|acquires|merger)/i },
  { label: "人事", re: /(离职|加入|跳槽|挖角|换帅|CEO|创始人|resign|step down|hire|poach|departure)/i },
  { label: "诉讼监管", re: /(起诉|诉讼|监管|调查|罚款|禁令|lawsuit|sued|court|regulator|investigation|fine)/i },
  { label: "价格", re: /(价格|定价|降价|免费|pricing|price|cheaper|free tier)/i },
  { label: "上下文", re: /(上下文|context window|百万 token|million token)/i },
  { label: "基准评测", re: /(基准|评测|跑分|benchmark|eval|leaderboard)/i },
  { label: "推理部署", re: /(推理|部署|量化|inference|deploy|quantiz|vllm|ollama|llama\.cpp)/i },
  { label: "Agent", re: /(智能体|agent|工具调用|tool use|function calling|mcp)/i },
  { label: "多模态", re: /(多模态|视频生成|图像生成|语音|multimodal|video model|image model|voice|audio)/i },
  { label: "芯片算力", re: /(芯片|算力|GPU|英伟达|Nvidia|TPU|ASIC|chip|compute)/i },
];

export const ENTITY_RULES = [
  ["OpenAI", /(OpenAI|ChatGPT|GPT-[0-9.]+|Codex|Sora)/i],
  ["Anthropic", /(Anthropic|Claude)/i],
  ["Google", /(Google|谷歌|Gemini|DeepMind|Waymo)/i],
  ["Meta", /(Meta|Llama|Muse)/i],
  ["微软", /(Microsoft|微软|Azure|Copilot)/i],
  ["DeepSeek", /(DeepSeek|深度求索)/i],
  ["月之暗面", /(月之暗面|Moonshot|Kimi)/i],
  ["智谱", /(智谱|Zhipu|\bGLM\b)/i],
  ["阿里", /(阿里|Alibaba|Qwen|通义|阿里云)/i],
  ["字节", /(字节|ByteDance|Seedance|Seed-World|豆包|Doubao)/i],
  ["腾讯", /(腾讯|Tencent|混元|Hunyuan)/i],
  ["Mistral", /(Mistral)/i],
  ["xAI", /(xAI|Grok)/i],
  ["英伟达", /(英伟达|Nvidia|\bNVDA\b|Vera Rubin)/i],
  ["百度", /(百度|Baidu|文心|Ernie)/i],
  ["MiniMax", /(MiniMax|海螺)/i],
  ["苹果", /(Apple|苹果)/i],
  ["亚马逊", /(Amazon|AWS)/i],
  ["特斯拉", /(Tesla|特斯拉|Optimus)/i],
  ["台积电", /(台积电|TSMC)/i],
];

export const CONFIDENCE = {
  confirmed: { key: "confirmed", label: "官方发布 / 多源对读", short: "官方/多源", tone: "confirmed" },
  reported: { key: "reported", label: "原文已阅", short: "原文", tone: "reported" },
  rumor: { key: "rumor", label: "单一信源", short: "单源", tone: "rumor" },
};

/**
 * 圈内日程。日期是已知或“观察窗”的日期，不把传闻写成确定发布日。
 * 采集日程（每天 08:00 / 12:30 / 18:30）由代码动态生成。
 */
export const CALENDAR_SEED = [
  {
    id: "gpt-6-3-window",
    date: "2026-12-19",
    time: "00:00",
    title: "GPT-6.3 Astra 窗口期：等 OpenAI 落锤",
    kind: "爆料观察",
    note: "Codex Enterprise 页面曾提前露出 GPT-6.3 Astra 与 persistent 模式；目前仍以页面截图和爆料为主，官方没有完整官宣。",
    sourceName: "Early Access AI",
    sourceUrl: "https://earlyaccessai.com/story/gpt-6-3-astra-leak",
  },
  {
    id: "kimi-k3-2",
    date: "2026-12-20",
    time: "10:00",
    title: "Kimi K3.2 检查点之后：等一个官方口径",
    kind: "持续盯梢",
    note: "B站爆料称月之暗面 Kimi K3.2 已跑出最终检查点。检查点≠正式发布，接下来看官方是否认领。",
    sourceName: "哔哩哔哩 · 渐近自由JJZY",
    sourceUrl: "https://www.bilibili.com/video/BV1cumdzhEKg/",
  },
  {
    id: "glm-5-5",
    date: "2026-12-23",
    time: "10:00",
    title: "GLM-5.5 传闻观察窗",
    kind: "传闻窗口",
    note: "圈内传闻智谱 GLM-5.5 即将推出，具体日期未定，先放进日程，不当作确定发布日。",
    sourceName: "哔哩哔哩",
    sourceUrl: "https://www.bilibili.com/video/BV1cumdzhEKg/",
  },
  {
    id: "mistral-5-rollout",
    date: "2026-12-24",
    time: "10:00",
    title: "Mistral 5 Flash / Nano 开放权重落地观察",
    kind: "技术观察",
    note: "Mistral 已放出 Mistral 5 Flash 与 Nano 预览，并称用英伟达技术预训练。观察社区部署、量化与真实评测。",
    sourceName: "The AI Gazette",
    sourceUrl: "https://luongnv.com/news/reports/2026-12-18-morning.md",
  },
  {
    id: "seedance-3",
    date: "2027-02-01",
    time: "10:00",
    title: "Seedance 3.0：春节前后窗口",
    kind: "已知路线图",
    note: "字节在 FORCE 原动力大会发布 Seedance 2.6 时透露，Seedance 3.0 计划在春节前后推出。",
    sourceName: "网易 · 梭哈 AI",
    sourceUrl: "https://www.163264.com/27010",
  },
  {
    id: "state-ai-lawsuit",
    date: "2026-12-17",
    time: "09:00",
    title: "美国四州起诉 9 家 AI 公司：要求暂停发布新模型",
    kind: "法律节点",
    note: "四州把监管争议推进到诉讼层面。后续看法院是否受理禁令请求，以及各家回应。",
    sourceName: "哔哩哔哩 · AI日报",
    sourceUrl: "https://www.bilibili.com/video/BV13VmozmEu7/",
  },
];

export const SOURCE_LEDGER_COPY = {
  official: "公司官方博客 / 官方发布页",
  media: "公开媒体报道与新闻检索",
  community: "Hacker News 公开讨论",
  code: "GitHub Releases 官方发布流",
};
