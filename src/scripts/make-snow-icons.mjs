import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "icons", "snow-desk");
const TMP = path.join(ROOT, "screenshots", "_icon_render");
const EDGE = process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const worldtree = fs.readFileSync(path.join(ROOT, "public", "brand", "worldtree.webp")).toString("base64");
const WORLD_URI = `data:image/webp;base64,${worldtree}`;

const sharedDefs = `
  <defs>
    <clipPath id="round"><rect x="30" y="30" width="964" height="964" rx="224"/></clipPath>
    <linearGradient id="veil" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fcfefe" stop-opacity=".78"/>
      <stop offset=".46" stop-color="#f0f5f7" stop-opacity=".30"/>
      <stop offset="1" stop-color="#fcfefe" stop-opacity=".62"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f3e1b2"/>
      <stop offset=".42" stop-color="#d7b56c"/>
      <stop offset="1" stop-color="#9c7a3b"/>
    </linearGradient>
    <linearGradient id="goldDark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e3c88c"/>
      <stop offset="1" stop-color="#9c7a3b"/>
    </linearGradient>
    <linearGradient id="ink" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#46565e"/>
      <stop offset=".45" stop-color="#26343a"/>
      <stop offset="1" stop-color="#141f24"/>
    </linearGradient>
    <radialGradient id="tea" cx=".38" cy=".32" r=".8">
      <stop offset="0" stop-color="#9dc0bc"/>
      <stop offset=".5" stop-color="#557a7b"/>
      <stop offset="1" stop-color="#233b40"/>
    </radialGradient>
    <radialGradient id="lens" cx=".36" cy=".3" r=".85">
      <stop offset="0" stop-color="#fcfefe" stop-opacity=".95"/>
      <stop offset=".45" stop-color="#dce6ea" stop-opacity=".82"/>
      <stop offset="1" stop-color="#7d9bac" stop-opacity=".72"/>
    </radialGradient>
    <radialGradient id="knob" cx=".34" cy=".28" r=".85">
      <stop offset="0" stop-color="#f6e6c0"/>
      <stop offset=".5" stop-color="#d3ae63"/>
      <stop offset="1" stop-color="#876c3a"/>
    </radialGradient>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#1d2a30" flood-opacity=".28"/>
    </filter>
    <filter id="softGlow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="9"/>
    </filter>
  </defs>`;

const sharedBase = `
  <g clip-path="url(#round)">
    <rect x="30" y="30" width="964" height="964" fill="#f0f5f7"/>
    <image href="${WORLD_URI}" x="0" y="0" width="1024" height="1024" preserveAspectRatio="xMidYMid slice" opacity=".92"/>
    <rect x="30" y="30" width="964" height="964" fill="url(#veil)"/>
    <circle cx="820" cy="190" r="3" fill="#fcfefe" opacity=".85"/>
    <circle cx="228" cy="760" r="2.4" fill="#e0cc96" opacity=".8"/>
    <circle cx="188" cy="320" r="2" fill="#fcfefe" opacity=".8"/>
    <circle cx="760" cy="840" r="2.4" fill="#fcfefe" opacity=".7"/>
  </g>
  <rect x="38" y="38" width="948" height="948" rx="216" fill="none" stroke="#b9c9ce" stroke-width="11"/>
  <rect x="58" y="58" width="908" height="908" rx="198" fill="none" stroke="#e0cc96" stroke-width="5"/>
  <rect x="78" y="78" width="868" height="868" rx="182" fill="none" stroke="#fcfefe" stroke-opacity=".72" stroke-width="4"/>
  <path d="M166 206l10 26 26 10-26 10-10 26-10-26-26-10 26-10z" fill="#e0cc96" opacity=".82"/>
  <path d="M860 828l8 20 20 8-20 8-8 20-8-20-20-8 20-8z" fill="#e0cc96" opacity=".62"/>`;

const frontMotif = `
  <g filter="url(#shadow)" opacity=".95">
    <ellipse cx="520" cy="832" rx="286" ry="44" fill="#28363b" opacity=".32"/>
  </g>
  <g transform="rotate(8 780 735)">
    <rect x="612" y="628" width="322" height="242" rx="18" fill="#fbf7ec" stroke="#d7b56c" stroke-width="6"/>
    <path d="M642 674h162" stroke="#46565e" stroke-width="9" stroke-linecap="round" opacity=".74"/>
    <path d="M642 702h186" stroke="#a9b6ba" stroke-width="6" stroke-linecap="round"/>
    <path d="M642 726h142" stroke="#a9b6ba" stroke-width="6" stroke-linecap="round"/>
    <path d="M642 750h128" stroke="#a9b6ba" stroke-width="6" stroke-linecap="round"/>
    <rect x="848" y="770" width="60" height="60" rx="10" fill="#232a2e" stroke="#e0cc96" stroke-width="4"/>
    <text x="878" y="814" text-anchor="middle" font-family="'Noto Serif SC','Songti SC',SimSun,serif" font-size="34" fill="#e0cc96">报</text>
  </g>
  <g filter="url(#shadow)">
    <ellipse cx="512" cy="730" rx="238" ry="54" fill="#eadfc8" stroke="#c9a65f" stroke-width="5"/>
    <ellipse cx="512" cy="724" rx="205" ry="37" fill="#fcfefe" opacity=".42"/>
  </g>
  <path d="M318 470 C 322 606 397 714 512 732 C 627 714 702 606 706 470 Z" fill="url(#ink)" stroke="url(#gold)" stroke-width="8"/>
  <path d="M352 505 C 358 595 396 663 452 702" fill="none" stroke="#fcfefe" stroke-width="17" stroke-linecap="round" opacity=".16"/>
  <ellipse cx="512" cy="470" rx="194" ry="48" fill="#1b272d" stroke="url(#gold)" stroke-width="10"/>
  <ellipse cx="512" cy="480" rx="160" ry="32" fill="url(#tea)"/>
  <ellipse cx="500" cy="472" rx="102" ry="16" fill="#cfe2df" opacity=".28"/>
  <g fill="none" stroke="url(#gold)" stroke-linecap="round">
    <path d="M430 405 C 374 354 480 314 432 232" stroke-width="12" opacity=".92"/>
    <path d="M514 395 C 458 342 566 302 514 208" stroke-width="15"/>
    <path d="M596 405 C 552 356 648 318 606 246" stroke-width="11" opacity=".78"/>
  </g>
  <circle cx="432" cy="226" r="7" fill="#e0cc96" opacity=".8"/>
  <circle cx="514" cy="202" r="9" fill="#e0cc96"/>
  <circle cx="606" cy="240" r="6" fill="#e0cc96" opacity=".7"/>`;

const leadsMotif = `
  <g filter="url(#shadow)" opacity=".95">
    <ellipse cx="512" cy="846" rx="284" ry="42" fill="#28363b" opacity=".30"/>
  </g>
  <g transform="rotate(-2 512 620)">
    <rect x="250" y="548" width="524" height="296" rx="20" fill="#fbf7ec" stroke="#d7b56c" stroke-width="6"/>
    <path d="M288 602h170" stroke="#232a2e" stroke-width="11" stroke-linecap="round" opacity=".8"/>
    <path d="M288 634h310" stroke="#9fadb2" stroke-width="7" stroke-linecap="round"/>
    <path d="M288 662h274" stroke="#9fadb2" stroke-width="7" stroke-linecap="round"/>
    <path d="M288 690h300" stroke="#9fadb2" stroke-width="7" stroke-linecap="round"/>
    <rect x="678" y="746" width="58" height="58" rx="10" fill="#232a2e" stroke="#e0cc96" stroke-width="4"/>
    <text x="707" y="789" text-anchor="middle" font-family="'Noto Serif SC','Songti SC',SimSun,serif" font-size="32" fill="#e0cc96">校</text>
  </g>
  <g filter="url(#shadow)">
    <path d="M720 654 L866 822" stroke="#182328" stroke-width="92" stroke-linecap="round"/>
    <path d="M720 654 L866 822" stroke="url(#goldDark)" stroke-width="54" stroke-linecap="round"/>
    <path d="M742 670 L840 784" stroke="#fcfefe" stroke-width="9" stroke-linecap="round" opacity=".22"/>
    <circle cx="498" cy="456" r="238" fill="#19252a" stroke="url(#gold)" stroke-width="22"/>
    <circle cx="498" cy="456" r="196" fill="url(#lens)" stroke="#e0cc96" stroke-width="7"/>
  </g>
  <g opacity=".92">
    <path d="M360 520h276" stroke="#46565e" stroke-width="16" stroke-linecap="round" opacity=".8"/>
    <path d="M356 566h222" stroke="#46565e" stroke-width="12" stroke-linecap="round" opacity=".55"/>
    <path d="M394 612h188" stroke="#46565e" stroke-width="10" stroke-linecap="round" opacity=".42"/>
    <path d="M384 448 L436 424 L498 454 L570 394" fill="none" stroke="#d8b572" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="384" cy="448" r="20" fill="#fcfefe" stroke="#d8b572" stroke-width="8"/>
    <circle cx="436" cy="424" r="20" fill="#fcfefe" stroke="#d8b572" stroke-width="8"/>
    <circle cx="498" cy="454" r="20" fill="#fcfefe" stroke="#d8b572" stroke-width="8"/>
    <circle cx="570" cy="394" r="24" fill="#232a2e" stroke="#e0cc96" stroke-width="8"/>
  </g>
  <path d="M326 360 A 218 218 0 0 1 516 268" fill="none" stroke="#fcfefe" stroke-width="22" stroke-linecap="round" opacity=".45"/>`;

const sourcesMotif = `
  <g filter="url(#shadow)" opacity=".95">
    <ellipse cx="512" cy="856" rx="304" ry="42" fill="#28363b" opacity=".30"/>
  </g>
  <g fill="none" stroke-linecap="round">
    <path d="M304 344 A 250 250 0 0 1 720 344" stroke="#6e7f9f" stroke-width="16" opacity=".34"/>
    <path d="M340 386 A 188 188 0 0 1 684 386" stroke="#6e7f9f" stroke-width="16" opacity=".5"/>
    <path d="M376 428 A 126 126 0 0 1 648 428" stroke="#d8b572" stroke-width="14" opacity=".7"/>
  </g>
  <path d="M300 702 C 230 678 172 706 118 664" fill="none" stroke="#fbf7ec" stroke-width="55" stroke-linecap="round"/>
  <path d="M300 702 C 230 678 172 706 118 664" fill="none" stroke="#d7b56c" stroke-width="6" stroke-linecap="round" opacity=".75"/>
  <g fill="#6e7f9f" opacity=".7">
    <circle cx="248" cy="688" r="10"/><circle cx="214" cy="678" r="10"/><circle cx="176" cy="686" r="10"/>
  </g>
  <g filter="url(#shadow)">
    <rect x="260" y="666" width="520" height="156" rx="48" fill="url(#ink)" stroke="url(#gold)" stroke-width="7"/>
    <rect x="312" y="720" width="416" height="26" rx="13" fill="#e0cc96" opacity=".18"/>
    <rect x="676" y="736" width="50" height="50" rx="10" fill="#232a2e" stroke="#e0cc96" stroke-width="4"/>
    <text x="701" y="774" text-anchor="middle" font-family="'Noto Serif SC','Songti SC',SimSun,serif" font-size="30" fill="#e0cc96">源</text>
  </g>
  <g filter="url(#shadow)">
    <circle cx="388" cy="630" r="80" fill="#1b282d" stroke="url(#gold)" stroke-width="14"/>
    <circle cx="388" cy="630" r="30" fill="url(#knob)" stroke="#e0cc96" stroke-width="7"/>
    <path d="M388 618 L704 502" stroke="#172227" stroke-width="54" stroke-linecap="round"/>
    <path d="M388 618 L704 502" stroke="url(#goldDark)" stroke-width="32" stroke-linecap="round"/>
    <circle cx="714" cy="490" r="68" fill="url(#knob)" stroke="#f0deb4" stroke-width="8"/>
    <ellipse cx="696" cy="466" rx="25" ry="14" fill="#fcfefe" opacity=".25"/>
  </g>`;

function makeSvg(motif) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
${sharedDefs}
${sharedBase}
${motif}
</svg>`;
}

const icons = [
  { id: "laoyou-front", motif: frontMotif, label: "头版 · 雪窗听风盏" },
  { id: "laoyou-leads", motif: leadsMotif, label: "线索台 · 金线校样镜" },
  { id: "laoyou-sources", motif: sourcesMotif, label: "信源台 · 墨色电报键" },
];

for (const icon of icons) {
  const svgPath = path.join(OUT, `${icon.id}.svg`);
  const pngPath = path.join(TMP, `${icon.id}-1024.png`);
  const svg = makeSvg(icon.motif);
  fs.writeFileSync(svgPath, svg, "utf8");
  const profile = path.join(TMP, `profile-${icon.id}`);
  fs.mkdirSync(profile, { recursive: true });
  const url = `file:///${svgPath.replace(/\\/g, "/")}`;
  execFileSync(
    EDGE,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--window-size=1024,1024",
      "--default-background-color=00000000",
      `--user-data-dir=${profile}`,
      `--screenshot=${pngPath}`,
      url,
    ],
    { stdio: "ignore", timeout: 60000 },
  );
  console.log("rendered", pngPath);
}

// 图标家族检查页，供 README 截图与人工核对。
const familyHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>
body{margin:0;background:#eaf1f3;font-family:"Microsoft YaHei UI",sans-serif;color:#232a2e}
.wrap{width:1500px;padding:54px 60px;box-sizing:border-box}
.kicker{font-size:12px;letter-spacing:.2em;color:#64757d}
h1{font-family:"Noto Serif SC",SimSun,serif;font-weight:500;font-size:46px;letter-spacing:.08em;margin:12px 0 8px}
p{color:#64757d;font-size:15px;margin:0 0 34px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:28px}
.card{background:rgba(252,254,254,.92);border:1px solid #d3dfe3;border-top:2px solid #e0cc96;padding:26px 26px 22px;text-align:center;box-sizing:border-box}
.card img{width:300px;height:300px;display:block;margin:0 auto 16px}
.name{font-family:"Noto Serif SC",SimSun,serif;font-size:23px;letter-spacing:.08em}
.meta{margin-top:8px;font-size:12px;color:#64757d;line-height:1.8}
.foot{margin-top:30px;color:#64757d;font-size:12px}
</style></head><body><div class="wrap">
<div class="kicker">AI OLD FRIEND · SNOW DESK ICONS</div>
<h1>雪窗里的三枚图标</h1>
<p>同一片雪世界树、珍珠磨砂底与金线边框；中央器物分别是听风盏、校样镜、电报键，对应头版、线索台、信源台。</p>
<div class="grid">
${icons
  .map(
    (icon) => `<div class="card"><img src="../public/icons/snow-desk/${icon.id}.svg" alt="${icon.label}"><div class="name">${icon.label}</div><div class="meta">1024 viewBox · 512/256 PNG · 多尺寸 ICO</div></div>`,
  )
  .join("\n")}
</div><div class="foot">场景自“世界树”雪景取材，器物为 AI老友原创；与桌面快捷方式同一图标家族。</div>
</div></body></html>`;
const familyPath = path.join(ROOT, "public", "icon-family.html");
fs.writeFileSync(familyPath, familyHtml, "utf8");
const familyShot = path.join(ROOT, "screenshots", "icon-family.png");
try {
  execFileSync(
    EDGE,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--window-size=1500,820",
      `--user-data-dir=${path.join(TMP, "profile-family")}`,
      `--screenshot=${familyShot}`,
      `file:///${familyPath.replace(/\\/g, "/")}`,
    ],
    { stdio: "ignore", timeout: 60000 },
  );
  console.log("rendered", familyShot);
} catch (error) {
  console.warn("family page screenshot failed:", error.message);
}
console.log("SVG masters:", OUT);
