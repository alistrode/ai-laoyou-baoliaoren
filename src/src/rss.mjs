const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; AI-Laoyou-Collector/1.0; +https://127.0.0.1/)",
  Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, text/html;q=0.8, */*;q=0.5",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
};

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchText(url, { timeoutMs = 15000, retries = 1, headers = {} } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { ...DEFAULT_HEADERS, ...headers },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 120).replace(/\s+/g, " ")}`);
      }
      return text;
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(350 * (attempt + 1));
    }
  }
  throw lastError || new Error("fetch failed");
}

export async function fetchJson(url, options = {}) {
  const text = await fetchText(url, options);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`JSON parse failed: ${error.message}`);
  }
}

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  middot: "·",
  bull: "•",
  copy: "©",
  reg: "®",
  trade: "™",
};

export function decodeEntities(input) {
  return String(input ?? "").replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const isHex = entity[1]?.toLowerCase() === "x";
      const code = Number.parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (!Number.isFinite(code)) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    const value = NAMED_ENTITIES[entity.toLowerCase()];
    return value === undefined ? match : value;
  });
}

export function stripHtml(input) {
  let text = String(input ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Google News descriptions sometimes carry HTML twice-encoded in <description>.
  text = decodeEntities(text);
  text = text.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ");
  text = text.replace(/<[^>]+>/g, " ");
  text = decodeEntities(text);
  return text.replace(/\s+/g, " ").trim();
}

export function truncate(text, max = 160) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("！"), cut.lastIndexOf("？"), cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  if (lastStop > Math.floor(max * 0.55)) return cut.slice(0, lastStop + 1).trim();
  return `${cut.trim()}…`;
}

function pick(block, names) {
  for (const name of names) {
    const safe = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = block.match(new RegExp(`<${safe}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safe}>`, "i"));
    if (match) return match[1];
  }
  return "";
}

function pickLink(block) {
  const atom = block.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i);
  if (atom) return decodeEntities(atom[1]).trim();
  const rss = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
  if (rss) {
    const inside = decodeEntities(rss[1]).trim();
    if (inside && !inside.startsWith("<")) return inside;
  }
  const guid = pick(block, ["guid", "id"]);
  return stripHtml(guid);
}

function pickSource(block) {
  const match = block.match(/<source\b([^>]*)>([\s\S]*?)<\/source>/i);
  if (!match) return { name: "", url: "" };
  const url = match[1].match(/\burl=["']([^"']+)["']/i)?.[1] || "";
  return { name: stripHtml(match[2]), url: decodeEntities(url) };
}

function parseDate(value) {
  const clean = stripHtml(value);
  if (!clean) return null;
  const date = new Date(clean);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function collectCategories(block) {
  const found = [];
  const re = /<category\b[^>]*>([\s\S]*?)<\/category>/gi;
  let match;
  while ((match = re.exec(block))) {
    const label = stripHtml(match[1]);
    if (label && !found.includes(label)) found.push(label);
  }
  return found.slice(0, 6);
}

/**
 * 非常轻量的 RSS 2.0 / Atom 解析器：不追求完整 XML 能力，只提取采集所需的字段。
 */
export function parseFeed(xml) {
  const raw = String(xml ?? "");
  const items = [];
  const itemRe = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = itemRe.exec(raw))) {
    const block = match[2];
    const title = stripHtml(pick(block, ["title"]));
    if (!title) continue;
    const descriptionRaw = pick(block, ["description", "summary"]);
    const contentRaw = pick(block, ["content:encoded", "content"]);
    const source = pickSource(block);
    items.push({
      title,
      link: pickLink(block),
      description: truncate(stripHtml(descriptionRaw), 900),
      // 只有 content:encoded / Atom content 才算“订阅源里的全文候选”；
      // 普通 description 只是摘要，绝不冒充完整正文。
      contentText: contentRaw ? truncate(stripHtml(contentRaw), 12000) : "",
      publishedAt: parseDate(pick(block, ["pubDate", "published", "updated", "dc:date"])),
      author: stripHtml(pick(block, ["author", "dc:creator", "name"])),
      categories: collectCategories(block),
      sourceName: source.name,
      sourceUrl: source.url,
      guid: stripHtml(pick(block, ["guid", "id"])),
    });
  }
  return items;
}

/**
 * 同一来源内去重，并优先保留带日期、描述更完整的条目。
 */
export function dedupeFeedItems(items) {
  const seen = new Map();
  for (const item of items) {
    const key = (item.link || item.title).replace(/[#?].*$/, "").toLowerCase();
    const prev = seen.get(key);
    if (!prev || (item.description?.length || 0) > (prev.description?.length || 0)) seen.set(key, item);
  }
  return [...seen.values()];
}
