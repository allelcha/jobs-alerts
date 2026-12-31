// وظيفتي — job alerts for Algeria. One process: web UI + API + source poller + Telegram bot.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import * as store from "./lib/store.js";
import { syncSources, SOURCES } from "./lib/sources.js";
import { deliverInstant, deliverDaily } from "./lib/alerts.js";
import { startBot, hasToken, getBotUsername } from "./lib/telegram.js";
import { SPECIALTIES, WILAYAS, LEVELS } from "./lib/data.js";
import { specKeys, norm } from "./lib/matching.js";

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "public");
const INTERVAL_MIN = Number(process.env.SYNC_INTERVAL_MIN || 5);
const ADMIN_KEY = process.env.ADMIN_KEY || "";

const log = (...a) => console.log(new Date().toISOString(), ...a);

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8" };

function json(res, code, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-length": Buffer.byteLength(b) });
  res.end(b);
}

async function body(req) {
  let s = "";
  for await (const c of req) { s += c; if (s.length > 100000) break; }
  if (!s) return {};
  try { return JSON.parse(s); } catch { return {}; }
}

function publicOffer(o) {
  return { id: o.id, title: o.title, employer: o.employer, wilaya: o.wilaya, url: o.url, source: o.source, published_at: o.published_at, deadline: o.deadline, excerpt: (o.body || "").replace(/\s+/g, " ").slice(0, 220) };
}

async function handleApi(req, res, url) {
  const p = url.pathname;

  if (p === "/healthz") {
    const o = await store.all("SELECT count(*) AS n FROM offers");
    const u = await store.all("SELECT count(*) AS n FROM users");
    return json(res, 200, { ok: true, db: store.dbMode(), offers: Number(o[0].n), users: Number(u[0].n), bot: getBotUsername(), uptime: Math.round(process.uptime()) });
  }

  if (p === "/api/config") {
    return json(res, 200, {
      bot_username: getBotUsername(),
      app_url: process.env.APP_URL || "",
      specialties: SPECIALTIES.map(s => ({ id: s.id, ar: s.ar, icon: s.icon })),
      wilayas: WILAYAS,
      levels: LEVELS,
      sources: SOURCES.map(s => ({ name: s.name, home: s.home }))
    });
  }

  if (p === "/api/jobs") {
    const q = (url.searchParams.get("q") || "").trim();
    const wilaya = url.searchParams.get("wilaya") || "";
    const spec = url.searchParams.get("spec") || "";
    const limit = Math.min(Number(url.searchParams.get("limit") || 30), 100);
    const rows = await store.all("SELECT * FROM offers ORDER BY first_seen DESC LIMIT 400");
    let list = rows;
    if (wilaya && wilaya !== "all") list = list.filter(o => !o.wilaya || o.wilaya === "all" || o.wilaya === wilaya);
    if (spec && spec !== "all") {
      const keys = specKeys(spec);
      list = list.filter(o => { const t = norm([o.title, o.employer, o.body].join(" ")); return keys.some(k => t.includes(k)); });
    }
    if (q) {
      const nq = norm(q);
      list = list.filter(o => norm([o.title, o.employer, o.body].join(" ")).includes(nq));
    }
    const total = list.length;
    return json(res, 200, { total, count: Math.min(total, limit), jobs: list.slice(0, limit).map(publicOffer) });
  }

  if (p === "/api/register" && req.method === "POST") {
    const b = await body(req);
    const specialty = String(b.specialty || "").trim();
    const wilaya = String(b.wilaya || "").trim();
    const level = String(b.level || "none").trim();
    if (!specialty || !SPECIALTIES.some(s => s.id === specialty)) return json(res, 400, { error: "specialty" });
    if (!wilaya) return json(res, 400, { error: "wilaya" });
    const id = "u_" + crypto.randomBytes(6).toString("hex");
    const keys = specialty === "other" && b.free_text ? [norm(b.free_text).trim()] : specKeys(specialty);
    await store.run(
      "INSERT INTO users (id, name, specialty, spec_keys, wilaya, level, alert_mode, active, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [id, b.name ? String(b.name).slice(0, 60) : null, specialty, JSON.stringify(keys.filter(Boolean)), wilaya, level, "instant", 1, new Date().toISOString()]
    );
    const bot = getBotUsername();
    return json(res, 200, { id, deep_link: bot ? `https://t.me/${bot}?start=${id}` : null, bot_username: bot });
  }

  if (p.startsWith("/api/status/")) {
    const id = p.split("/").pop();
    const rows = await store.all("SELECT id, tg_chat_id, specialty, wilaya, level, alert_mode, active FROM users WHERE id = ?", [id]);
    if (!rows.length) return json(res, 404, { error: "not found" });
    const u = rows[0];
    return json(res, 200, { id: u.id, linked: !!u.tg_chat_id, specialty: u.specialty, wilaya: u.wilaya, level: u.level, alert_mode: u.alert_mode, active: !!u.active });
  }

  // Public "tick": wakes the service and runs a sync. Rate-limited so it cannot be used
  // to hammer the sources; alerting is idempotent (one delivery per user per offer).
  if (p === "/api/tick" && req.method === "POST") {
    const last = await store.getKV("last_sync");
    const ageMs = last ? Date.now() - Date.parse(last) : Infinity;
    if (ageMs < 4 * 60 * 1000) return json(res, 200, { ok: true, skipped: true, last_sync: last });
    const r = await runSync();
    return json(res, 200, { ok: true, ...r });
  }

  if (p === "/api/admin/sync" && req.method === "POST") {
    if (!ADMIN_KEY || req.headers["x-admin-key"] !== ADMIN_KEY) return json(res, 403, { error: "forbidden" });
    const r = await runSync();
    return json(res, 200, r);
  }

  if (p === "/api/admin/card") {
    if (!ADMIN_KEY || req.headers["x-admin-key"] !== ADMIN_KEY) return json(res, 403, { error: "forbidden" });
    const id = url.searchParams.get("id");
    const rows = id ? await store.all("SELECT * FROM offers WHERE id = ?", [id]) : await store.all("SELECT * FROM offers ORDER BY first_seen DESC LIMIT 1");
    if (!rows.length) return json(res, 404, { error: "no offer" });
    const o = rows[0];
    const { cardPng } = await import("./lib/card.js");
    const { WILAYAS } = await import("./lib/data.js");
    const png = await cardPng({ ...o, wilaya_name: o.wilaya && o.wilaya !== "all" ? (WILAYAS.find(w => w.code === o.wilaya)?.ar || "") : "كل الولايات", source_name: o.source });
    res.writeHead(200, { "content-type": "image/png", "content-length": png.length, "cache-control": "no-store" });
    return res.end(png);
  }

  if (p === "/api/admin/tg") {
    if (!ADMIN_KEY || req.headers["x-admin-key"] !== ADMIN_KEY) return json(res, 403, { error: "forbidden" });
    const { tg } = await import("./lib/telegram.js");
    const out = { bot: getBotUsername(), token_set: hasToken(), offset: await store.getKV("tg_offset") };
    try { const w = await tg("getWebhookInfo", {}); out.webhook = w.url || null; out.pending = w.pending_update_count ?? null; out.last_error = w.last_error_message || null; }
    catch (e) { out.webhook_error = e.message; }
    try { const u = await tg("getUpdates", { offset: -1, limit: 1, timeout: 0 }); out.last_update = u.length ? { id: u[0].update_id, text: (u[0].message && u[0].message.text) || null, chat: u[0].message && u[0].message.chat ? u[0].message.chat.id : null } : null; }
    catch (e) { out.updates_error = e.message; }
    return json(res, 200, out);
  }

  if (p === "/api/admin/stats") {
    if (!ADMIN_KEY || req.headers["x-admin-key"] !== ADMIN_KEY) return json(res, 403, { error: "forbidden" });
    const offers = await store.all("SELECT count(*) AS n FROM offers");
    const users = await store.all("SELECT count(*) AS n FROM users");
    const linked = await store.all("SELECT count(*) AS n FROM users WHERE tg_chat_id IS NOT NULL");
    const del = await store.all("SELECT count(*) AS n FROM deliveries");
    const bySource = await store.all("SELECT source, count(*) AS n FROM offers GROUP BY source");
    const last = await store.getKV("last_sync");
    return json(res, 200, { offers: Number(offers[0].n), users: Number(users[0].n), linked: Number(linked[0].n), alerts: Number(del[0].n), bySource, last_sync: last, db: store.dbMode() });
  }

  return json(res, 404, { error: "not found" });
}

async function serveStatic(req, res, url) {
  let file = url.pathname === "/" ? "/index.html" : url.pathname;
  if (file.includes("..")) { res.writeHead(400); return res.end("bad"); }
  const full = path.join(PUBLIC_DIR, file);
  try {
    const buf = await readFile(full);
    res.writeHead(200, { "content-type": MIME[path.extname(full)] || "application/octet-stream", "cache-control": "public, max-age=300" });
    res.end(buf);
  } catch {
    const html = await readFile(path.join(PUBLIC_DIR, "index.html")).catch(() => null);
    if (!html) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  try {
    if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") return await handleApi(req, res, url);
    return await serveStatic(req, res, url);
  } catch (e) {
    log("request error", url.pathname, e.message);
    try { json(res, 500, { error: "server" }); } catch {}
  }
});

let syncing = false;
async function runSync() {
  if (syncing) return { busy: true };
  syncing = true;
  const t0 = Date.now();
  try {
    const { inserted, errors } = await syncSources(store, log);
    const sent = await deliverInstant(inserted, log);
    await store.setKV("last_sync", new Date().toISOString());
    log(`sync done in ${Date.now() - t0}ms: ${inserted.length} new, ${sent} alerts, ${errors.length} errors`);
    return { inserted: inserted.length, alerts: sent, errors };
  } finally {
    syncing = false;
  }
}

async function main() {
  await store.init();
  log("db ready:", store.dbMode());
  server.listen(PORT, () => log("listening on :" + PORT));
  startBot(log);
  // first sync shortly after boot, then on an interval
  setTimeout(() => runSync().catch(e => log("sync error", e.message)), 3000);
  setInterval(() => {
    runSync().catch(e => log("sync error", e.message));
    deliverDaily(log).catch(e => log("digest error", e.message));
  }, INTERVAL_MIN * 60 * 1000);
  setInterval(() => deliverDaily(log).catch(() => {}), 30 * 60 * 1000);
}

main().catch(e => { log("fatal", e); process.exit(1); });
