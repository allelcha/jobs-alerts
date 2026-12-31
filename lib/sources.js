// Source adapters. Every adapter returns normalised offers; nothing here writes to the DB.
import crypto from "node:crypto";
import { detectWilaya, looksLikeJob, norm } from "./matching.js";
import { toArabic, toArabicTitle, isLatinText } from "./translate.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

export const SOURCES = [
  { id: "sfnemploi", name: "SFN Emploi", kind: "wp", url: "https://sfnemploi.com/wp-json/wp/v2/posts", home: "https://sfnemploi.com" },
  { id: "tg_sfnemploi", name: "تلغرام · SFN Emploi", kind: "tg", channel: "sfnemploi", home: "https://t.me/sfnemploi" },
  { id: "tg_jobsdz7", name: "تلغرام · JOBS DZ", kind: "tg", channel: "Jobs_dz7", home: "https://t.me/Jobs_dz7" },
  { id: "jobmonitor", name: "Jobmonitor الجزائر", kind: "rss", url: "https://dz.jobmonitor.com/rss.xml", home: "https://dz.jobmonitor.com/", minGap: 5 },
  { id: "emploitic", name: "Emploitic", kind: "sitemap", url: "https://emploitic.com/sitemap-jobs.xml", home: "https://emploitic.com/", minGap: 30 }
];

async function fetchText(url) {
  const r = await fetch(url, {
    headers: { "user-agent": UA, "accept-language": "ar,fr;q=0.8,en;q=0.5" },
    signal: AbortSignal.timeout(25000),
    redirect: "follow"
  });
  if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
  return await r.text();
}

function strip(html) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const GENERIC_PREFIX = /^(?:توظيف|وظائف|وظيفه|وظيفة|عرض عمل|عروض عمل|اعلان توظيف|إعلان توظيف|مطلوب|فرصه عمل|فرصة عمل|recrutement|emploi|offre d emploi|offres d emploi|job|jobs|hiring)\s*[|·:–—\-]*\s*/i;

function tidyLine(l) {
  return l.replace(/\u0640/g, "").replace(/#[\p{L}\p{N}_]+/gu, "")
    .replace(/[*_`~]/g, "")
    .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s·|\-–—:]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTitle(raw, fallback) {
  const lines = String(raw || "").split("\n").map(tidyLine).filter(l => l.length > 1);
  let head = lines[0] || "";
  // drop a generic "توظيف |" style prefix so the card leads with the employer or the role
  let guard = 0;
  while (GENERIC_PREFIX.test(head) && guard++ < 3) head = head.replace(GENERIC_PREFIX, "").trim();
  // pick a short role line to sit next to the employer, if the post has one
  let role = "";
  const rawHead = lines[0] || "";
  for (const l of lines.slice(1, 14)) {
    if (l === rawHead || l.includes(rawHead) || rawHead.includes(l)) continue;
    if (/^(مكان العمل|المزايا|الشروط|المهام|البريد|الهاتف|العنوان|ملاحظة)/.test(l)) continue;
    if (/^[✅✔️🔹📌▪️•\-*]/.test(l) || /\s[–—-]\s/.test(l)) {
      const t = l.replace(/^[✅✔️🔹📌▪️•\-*\s]+/u, "").trim();
      if (t.length >= 8 && t.length <= 80 && !/^(المنصب|المناصب)/.test(t) && !head.includes(t)) { role = t; break; }
    }
  }
  let out = head;
  if (role && !head.includes(role) && head.length < 70) out = head ? head + " — " + role : role;
  if (!out) out = fallback || "عرض عمل";
  if (out.length > 150) out = out.slice(0, 147).trimEnd() + "…";
  return out;
}

function extractEmployer(text) {
  const m = text.match(/(?:شركة|مؤسسة|مؤسسه|مكتب|مجمع|Entreprise|Société|Societe|SARL|EURL|SPA)\s+([^\n,،.|:؛]{2,45})/);
  if (!m) return null;
  return m[1].trim().replace(/\s+/g, " ").slice(0, 60);
}

function extractDeadline(text) {
  const m = text.match(/(?:آخر\s*أجل|آخر\s*اجل|تاريخ\s*الإيداع|تاريخ\s*الايداع|deadline|clôture|cloture)[^\n]{0,80}?(\d{1,2}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{2,4})/i);
  return m ? m[1].replace(/\s+/g, "") : null;
}

function makeOffer(source, externalId, title, body, url, publishedAt, image) {
  const text = [title, body].filter(Boolean).join("\n");
  const id = crypto.createHash("sha1").update(source + ":" + externalId).digest("hex").slice(0, 20);
  const cleanT = cleanTitle(title || body, "عرض عمل");
  let employer = extractEmployer(text);
  if (!employer) {
    const head = String(title || "").split("\n").map(tidyLine).filter(Boolean)[0] || "";
    const latin = head.replace(/[^A-Za-z0-9 &.'-]/g, "").trim();
    if (latin.length >= 4 && latin.length / Math.max(head.length, 1) > 0.6) employer = latin.slice(0, 60);
  }
  return {
    id,
    source,
    external_id: String(externalId),
    title: cleanT,
    employer,
    wilaya: (() => {
      const m = String(body || "").match(/(?:مكان العمل|مكان العمل|الولاية|ولاية|Lieu)\s*[:：]?\s*([^\n]{2,60})/);
      const w = m ? detectWilaya(m[1]) : null;
      return w || detectWilaya(text);
    })(),
    body: (body || "").slice(0, 4000),
    url,
    published_at: publishedAt || null,
    image: image || null,
    deadline: extractDeadline(text)
  };
}

async function fromWordpress(src) {
  const url = src.url + "?per_page=20&orderby=date&order=desc&_embed=wp:featuredmedia";
  const raw = await fetchText(url);
  const posts = JSON.parse(raw);
  const out = [];
  for (const p of posts) {
    const title = strip(p.title?.rendered || "");
    const body = strip(p.content?.rendered || "");
    if (!looksLikeJob(title + " " + body)) continue;
    const media = (p._embedded && p._embedded["wp:featuredmedia"] && p._embedded["wp:featuredmedia"][0] && p._embedded["wp:featuredmedia"][0].source_url) || null;
    out.push(makeOffer(src.id, p.id, title, body, p.link, p.date, media));
  }
  return out;
}

async function fromTelegram(src) {
  const html = await fetchText("https://t.me/s/" + src.channel);
  const out = [];
  const blocks = html.split('class="tgme_widget_message_wrap').slice(1);
  for (const b of blocks) {
    const post = (b.match(/data-post="([^"]+)"/) || [])[1];
    if (!post) continue;
    const textM = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    if (!textM) continue;
    const body = strip(textM[1]);
    if (body.length < 40) continue;
    if (!looksLikeJob(body)) continue;
    const when = (b.match(/<time datetime="([^"]+)"/) || [])[1] || null;
    const link = "https://t.me/" + post;
    const photo = (b.match(/background-image:url\('(https?:)?\/\/(?!telegram\.org)[^']+'\)/) || [])[1] || null;
    out.push(makeOffer(src.id, post, body, body, link, when, photo));
  }
  return out;
}

async function fromRss(src) {
  const xml = await fetchText(src.url);
  const items = xml.split("<item>").slice(1);
  const out = [];
  for (const raw of items) {
    const item = raw.split("</item>")[0];
    const pick = tag => { const m = item.match(new RegExp("<" + tag + "[^>]*>([\\s\\S]*?)</" + tag + ">")); return m ? strip(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")) : ""; };
    const title = pick("title");
    const link = pick("link").trim();
    const date = pick("pubDate");
    const desc = pick("description");
    if (!title || !link) continue; // the feed itself is a job feed: no keyword gate
    const img = (item.match(/<enclosure[^>]+url="([^"]+)"/) || [])[1] || (item.match(/<media:content[^>]+url="([^"]+)"/) || [])[1] || null;
    out.push(makeOffer(src.id, link, title, desc, link, date ? new Date(date).toISOString() : null, img));
  }
  return out;
}

function titleFromSlug(url) {
  const slug = decodeURIComponent((url.split("/").pop() || "").replace(/-[a-z0-9]{5}$/i, ""));
  const t = slug.replace(/-/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

async function fromSitemap(src) {
  // The job sitemap is large and ordered newest-first; the head of the file is enough for "what is new".
  const r = await fetch(src.url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error("HTTP " + r.status + " " + src.url);
  const text = (await r.text()).slice(0, 600000);
  const urls = text.split("<url>").slice(1);
  const cutoff = Date.now() - 3 * 24 * 3600 * 1000;
  const out = [];
  for (const raw of urls) {
    const block = raw.split("</url>")[0];
    const loc = (block.match(/<loc>([^<]+)<\/loc>/) || [])[1];
    const lm = (block.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1];
    if (!loc || !lm) continue;
    const when = Date.parse(lm);
    if (!when || when < cutoff) continue;
    const title = titleFromSlug(loc);
    if (title.length < 4) continue;
    const cat = (loc.split("/offres-d-emploi/")[1] || "").split("/")[0];
    out.push(makeOffer(src.id, loc, title, title + " " + cat.replace(/-/g, " "), loc, new Date(when).toISOString()));
    if (out.length >= 60) break;
  }
  return out;
}

export async function enrichFromPage(offer) {
  try {
    const html = await fetchText(offer.url);
    const nd = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (nd) {
      let d = null;
      try { d = JSON.parse(nd[1]); } catch (e) { d = null; }
      const j = d && d.props && d.props.pageProps && d.props.pageProps.job;
      if (j) {
        const desc = strip(String(j.description || "").replace(/<\/(p|li|div|h[1-6])>/gi, "\n"));
        if (desc && desc.length > 40) offer.body = desc.slice(0, 3000);
        const comp = (j.company && (j.company.name || j.company.title)) || j.companyName;
        if (comp && !offer.employer) offer.employer = String(comp).slice(0, 60);
        const locRaw = (j.location && (j.location.name || j.location.title)) || j.city || j.location || "";
        if (typeof locRaw === "string" && locRaw) {
          const w = detectWilaya(locRaw);
          if (w) offer.wilaya = w;
        }
        if (offer.body && offer.body.length > 40) return true;
      }
    }
    const meta = (html.match(/<meta[^>]+name="description"[^>]+content="([^"]{20,600})"/i) || [])[1] || "";
    const text = strip(meta.replace(/&#x27;/g, "'").replace(/&amp;/g, "&"));
    if (text && text.length > 40) {
      offer.body = text.slice(0, 1000);
      const w = detectWilaya(text);
      if (w && !offer.wilaya) offer.wilaya = w;
      return true;
    }
  } catch (e) { /* keep the title-only body */ }
  return false;
}

export async function fetchSource(src) {
  if (src.kind === "wp") return fromWordpress(src);
  if (src.kind === "tg") return fromTelegram(src);
  if (src.kind === "rss") return fromRss(src);
  if (src.kind === "sitemap") return fromSitemap(src);
  return [];
}

// Run every source, store new offers, return {inserted:[], errors:[]}
export async function syncSources(store, log = () => {}) {
  const inserted = [], errors = [];
  let backfill = 0;
  let translated = 0;
  let enrich = 0;
  for (const src of SOURCES) {
    try {
      if (src.minGap) {
        const last = await store.getKV("src_last_" + src.id);
        if (last && Date.now() - Date.parse(last) < src.minGap * 60 * 1000) { log(`source ${src.id}: skipped (min gap ${src.minGap}m)`); continue; }
      }
      await store.setKV("src_last_" + src.id, new Date().toISOString());
      const offers = await fetchSource(src);
      let n = 0;
      for (const o of offers) {
        const existing = await store.all("SELECT id, image, title_ar FROM offers WHERE id = ?", [o.id]);
        if (existing.length) {
          if (!existing[0].image && o.image) await store.run("UPDATE offers SET image = ? WHERE id = ?", [o.image, o.id]);
          if (o.source === "emploitic" && enrich < 6 && (!o.body || o.body.length < 90)) {
            enrich++;
            if (await enrichFromPage(o)) {
              await store.run("UPDATE offers SET body = ? WHERE id = ?", [o.body, o.id]);
              if (backfill < 12) {
                const ta2 = await toArabicTitle(o.title); const ba2 = await toArabic(o.body);
                if (ta2) { await store.run("UPDATE offers SET title_ar = ?, body_ar = ? WHERE id = ?", [ta2, ba2, o.id]); backfill++; }
              }
            }
          }
          if (!existing[0].title_ar && isLatinText(o.title) && backfill < 12) {
            const ta = await toArabicTitle(o.title);
            const ba = await toArabic(o.body);
            if (ta) { await store.run("UPDATE offers SET title_ar = ?, body_ar = ? WHERE id = ?", [ta, ba, o.id]); backfill++; }
          }
          continue;
        }
        if (o.source === "emploitic" && enrich < 6) { enrich++; await enrichFromPage(o); }
        let titleAr = null, bodyAr = null;
        if ((isLatinText(o.title) || isLatinText(o.body)) && translated < 10) {
          translated++;
          titleAr = await toArabicTitle(o.title);
          bodyAr = await toArabic(o.body);
        }
        await store.run(
          "INSERT INTO offers (id, source, external_id, title, employer, wilaya, body, url, published_at, deadline, image, title_ar, body_ar, first_seen) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          [o.id, o.source, o.external_id, o.title, o.employer, o.wilaya, o.body, o.url, o.published_at, o.deadline, o.image || null, titleAr, bodyAr, new Date().toISOString()]
        );
        inserted.push(o); n++;
      }
      await store.setKV("src_ok_" + src.id, new Date().toISOString());
      log(`source ${src.id}: ${offers.length} seen, ${n} new`);
    } catch (e) {
      errors.push({ source: src.id, error: String(e.message || e) });
      await store.setKV("src_err_" + src.id, new Date().toISOString() + " " + String(e.message || e).slice(0, 200));
      log(`source ${src.id} FAILED: ${e.message || e}`);
    }
  }
  // Progressive backfill: Emploitic offers arrive from a sitemap with no description,
  // so fill a few of them (and translate) on every sync, whatever the source gap is.
  try {
    const thin = await store.all("SELECT id, url, title, body, source FROM offers WHERE source = 'emploitic' AND (body IS NULL OR length(body) < 90) ORDER BY first_seen DESC LIMIT 8");
    let done = 0;
    for (const row of thin) {
      const o = { ...row };
      if (await enrichFromPage(o)) {
        const ta = await toArabicTitle(o.title);
        const ba = await toArabic(o.body);
        await store.run("UPDATE offers SET body = ?, employer = COALESCE(?, employer), wilaya = COALESCE(?, wilaya), title_ar = ?, body_ar = ? WHERE id = ?",
          [o.body, o.employer || null, o.wilaya || null, ta, ba, row.id]);
        done++;
      }
    }
    if (done) log(`backfill: ${done} emploitic offers got their description`);
  } catch (e) { log("backfill error: " + e.message); }

  return { inserted, errors };
}
