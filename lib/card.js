// Branded offer poster: an SVG built from the offer's own text and rendered to PNG with sharp.
// The card carries the whole offer (description, requirements, how to apply), so the alert is
// self-contained and no link has to be opened to know what the job is.
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
if (!process.env.FONTCONFIG_FILE && fs.existsSync(FONT_DIR)) {
  const conf = "/tmp/instinct-fonts.conf";
  try {
    fs.writeFileSync(conf, `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <dir>${FONT_DIR}</dir>
  <cachedir>/tmp/fontconfig-cache</cachedir>
</fontconfig>
`);
    process.env.FONTCONFIG_FILE = conf;
  } catch (e) { /* system fonts */ }
}

const W = 1080;
const FONT = "Amiri, Noto Naskh Arabic, Noto Sans Arabic, DejaVu Sans, sans-serif";
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// The bundled Arabic font has no emoji glyphs: drop them instead of printing empty boxes.
const deEmoji = s => String(s ?? "")
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, " ")
  .replace(/[ \t]{2,}/g, " ");

function wrap(text, maxChars, maxLines = 40) {
  const words = deEmoji(text).split(/\s+/).filter(Boolean);
  const lines = []; let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; } else cur = (cur ? cur + " " : "") + w;
    if (lines.length >= maxLines) { break; }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

// Clean the raw post down to the body a reader cares about.
export function offerBody(o) {
  let t = String(o.body_ar || o.body || "");
  const lines = t.split("\n").map(l => l.trim()).filter(Boolean);
  // drop the generic "توظيف | شركة X" header line, keep the rest
  if (lines.length && /^(توظيف|وظائف|عرض عمل|إعلان توظيف|مطلوب)/.test(lines[0])) lines.shift();
  return lines.join("\n");
}

export function applyInfo(o) {
  const t = String(o.body || "") + " " + String(o.title || "");
  const email = (t.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0];
  const phone = (t.match(/(?:\+213|0)[\s.-]?[5-7]\d(?:[\s.-]?\d{2}){3,4}/) || [])[0];
  const parts = [];
  if (email) parts.push("البريد: " + email);
  if (phone) parts.push("الهاتف: " + phone);
  if (!parts.length) {
    if (/أرسل|ارسال|ابعث|تقديم|التقديم/.test(t)) parts.push("التقديم حسب التفاصيل فوق");
    else parts.push("التفاصيل ورابط التقديم في الرسالة");
  }
  return parts.join(" · ");
}

export function cardSvg(o) {
  const titleLines = wrap(o.title_ar || o.title, 26, 4);
  const emp = (o.employer || "").slice(0, 44);
  const bodyLines = wrap(offerBody(o), 48, 34);
  const chips = [
    o.wilaya_name || "كل الولايات",
    o.deadline ? "آخر أجل: " + o.deadline : null,
    o.salary ? "الأجر: " + o.salary : null
  ].filter(Boolean);

  const headerH = 250;
  const titleTop = headerH + 110;
  const titleH = titleLines.length * 76;
  const empY = titleTop + titleH + 10;
  const chipsTop = empY + (emp ? 60 : 10);
  const chipsH = chips.length * 82;
  const bodyTop = chipsTop + chipsH + 90;
  const bodyH = bodyLines.length * 46;
  const applyTop = bodyTop + bodyH + 40;
  const cardH = applyTop + 150 - headerH;
  const H = headerH + cardH + 190;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B21B6"/><stop offset="1" stop-color="#2E1065"/></linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#A78BFA"/><stop offset="1" stop-color="#C4B5FD"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="1000" cy="110" r="230" fill="#7C3AED" opacity="0.30"/>
  <circle cx="80" cy="${H - 100}" r="270" fill="#4C1D95" opacity="0.55"/>
  <text x="540" y="140" text-anchor="middle" font-family="${FONT}" font-size="58" font-weight="700" fill="#EDE9FE">وظيفتي</text>
  <text x="540" y="192" text-anchor="middle" font-family="${FONT}" font-size="28" fill="#C4B5FD">تنبيهات الوظائف · الجزائر</text>

  <rect x="50" y="${headerH}" width="980" height="${cardH}" rx="46" fill="#FFFFFF"/>
  <rect x="50" y="${headerH}" width="980" height="14" rx="7" fill="url(#accent)"/>

  ${titleLines.map((l, i) => `<text x="540" y="${titleTop + i * 76}" text-anchor="middle" font-family="${FONT}" font-size="60" font-weight="700" fill="#1B1230">${esc(l)}</text>`).join("\n  ")}
  ${emp ? `<text x="540" y="${empY}" text-anchor="middle" font-family="${FONT}" font-size="36" fill="#5B21B6">${esc(emp)}</text>` : ""}
  ${chips.map((c, i) => {
    const w = Math.min(800, 110 + String(c).length * 21);
    const y = chipsTop + i * 82;
    return `<rect x="${540 - w / 2}" y="${y}" width="${w}" height="62" rx="31" fill="#F6F3FF"/>
  <text x="540" y="${y + 43}" text-anchor="middle" font-family="${FONT}" font-size="30" fill="#4C1D95">${esc(c)}</text>`;
  }).join("\n  ")}
  ${bodyLines.map((l, i) => `<text x="960" y="${bodyTop + i * 46}" text-anchor="end" font-family="${FONT}" font-size="33" fill="#2A1F45">${esc(l)}</text>`).join("\n  ")}
  <rect x="90" y="${applyTop}" width="900" height="110" rx="24" fill="#F6F3FF"/>
  <text x="540" y="${applyTop + 46}" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="700" fill="#4C1D95">كيفاش تقدّم</text>
  <text x="540" y="${applyTop + 88}" text-anchor="middle" font-family="${FONT}" font-size="26" fill="#4A3D66">${esc(applyInfo(o).slice(0, 70))}</text>

  <text x="540" y="${H - 110}" text-anchor="middle" font-family="${FONT}" font-size="30" fill="#EDE9FE">المصدر: ${esc(o.source_name || "وظيفتي")}</text>
  <text x="540" y="${H - 62}" text-anchor="middle" font-family="${FONT}" font-size="24" fill="#A78BFA">وظيفتي — تنبيهات الوظائف في الجزائر</text>
</svg>`;
}

const cache = new Map();

export async function cardPng(o) {
  const key = (o.id || o.title) + "|" + String(o.title).length;
  if (cache.has(key)) return cache.get(key);
  const buf = await sharp(Buffer.from(cardSvg(o))).png({ compressionLevel: 9 }).toBuffer();
  if (cache.size > 150) cache.clear();
  cache.set(key, buf);
  return buf;
}
