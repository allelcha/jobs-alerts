// In-bot UI: everything the website does, done inside Telegram with inline keyboards.
import * as store from "./store.js";
import { SPECIALTIES, LEVELS, WILAYAS } from "./data.js";
import { matchesUser, norm } from "./matching.js";

export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const btn = (text, data) => ({ text, callback_data: data });
const rows = (arr, per) => { const out = []; for (let i = 0; i < arr.length; i += per) out.push(arr.slice(i, i + per)); return out; };

export const specName = id => SPECIALTIES.find(s => s.id === id)?.ar || "—";
export const wilayaName = c => c === "all" ? "كل الولايات" : (WILAYAS.find(w => w.code === c)?.ar || "—");
export const levelName = id => LEVELS.find(l => l.id === id)?.ar || "—";
export const modeName = m => m === "daily" ? "خلاصة يومية" : "تنبيه فوري";

export const DRAFT = chatId => "draft:" + chatId;
export async function getDraft(chatId) { try { return JSON.parse(await store.getKV(DRAFT(chatId)) || "null"); } catch { return null; } }
export async function setDraft(chatId, d) { await store.setKV(DRAFT(chatId), JSON.stringify(d || {})); }
export async function clearDraft(chatId) { await store.setKV(DRAFT(chatId), "null"); }

export function welcomeNew() {
  return {
    text: `👋 <b>مرحبا بيك في وظيفتي!</b>\n\nنخليوك تعرف بأول وظيفة تخصك — <b>كلشي من هنا، بلا ما تفتح حتى موقع</b>.\n\n3 ضغطات وملفك واجد 👇`,
    keyboard: { inline_keyboard: [[btn("🚀 نبدا الإعداد", "setup")], [btn("ℹ️ كيفاش يخدم", "about")]] }
  };
}

export function specStep(draft) {
  const items = SPECIALTIES.map(s => btn(`${s.icon} ${s.ar}`, "s:" + s.id));
  return {
    text: `1️⃣ <b>واش تخصصك؟</b>\n\nاختار من القائمة (ولا /cancel باش تخرج).`,
    keyboard: { inline_keyboard: [...rows(items, 2), [btn("❌ إلغاء", "menu")]] }
  };
}

export function wilayaStep(draft, page = 0) {
  const per = 10;
  const all = WILAYAS.map(w => btn(`${w.code} · ${w.ar}`, "w:" + w.code));
  const pages = Math.ceil(all.length / per);
  const slice = all.slice(page * per, page * per + per);
  const nav = [];
  if (page > 0) nav.push(btn("⬅️", "wp:" + (page - 1)));
  nav.push(btn(`${page + 1}/${pages}`, "noop"));
  if (page < pages - 1) nav.push(btn("➡️", "wp:" + (page + 1)));
  return {
    text: `2️⃣ <b>فين تحب تخدم؟</b>\n\nاختار ولايتك (ولا «كل الولايات»).`,
    keyboard: { inline_keyboard: [[btn("🌍 كل الولايات", "w:all")], ...rows(slice, 2), nav, [btn("❌ إلغاء", "menu")]] }
  };
}

export function levelStep() {
  const items = LEVELS.map(l => btn(l.ar, "l:" + l.id));
  return {
    text: `3️⃣ <b>مستواك الدراسي؟</b>`,
    keyboard: { inline_keyboard: [...rows(items, 2), [btn("❌ إلغاء", "menu")]] }
  };
}

export function setupDone(u) {
  return {
    text: `✅ <b>ملفك واجد!</b>\n\n🎯 ${esc(specName(u.specialty))}\n📍 ${esc(wilayaName(u.wilaya))}\n🎓 ${esc(levelName(u.level))}\n⚡ ${esc(modeName(u.alert_mode))}\n\nمن دابا، كل ما تنزل وظيفة تخصك نبعثهالك هنا 🔔`,
    keyboard: { inline_keyboard: [[btn("🔔 شوف العروض اللي تخصك", "o:0")], [btn("⚙️ إعداداتي", "st")]] }
  };
}

export function menu(u, offerCount = 0) {
  return {
    text: `🤖 <b>أهلا${u.name ? " " + esc(u.name) : ""}!</b>\n\n🎯 ${esc(specName(u.specialty))}\n📍 ${esc(wilayaName(u.wilaya))}\n🎓 ${esc(levelName(u.level))}\n⚡ ${esc(modeName(u.alert_mode))}\n\nحاليا عندك <b>${offerCount}</b> عرض مطابق.`,
    keyboard: {
      inline_keyboard: [
        [btn("🔔 العروض اللي تخصك", "o:0")],
        [btn("🗓 عروض السيمانة", "wk:0")],
        [btn("⚙️ إعداداتي", "st"), btn("📊 ملفّي", "me")],
        [btn(u.active ? "🔕 وقّف التنبيهات" : "🔔 رجّع التنبيهات", u.active ? "pause" : "resume")]
      ]
    }
  };
}

export function settingsMenu(u) {
  return {
    text: `⚙️ <b>إعداداتي</b>\n\n🎯 التخصص: ${esc(specName(u.specialty))}\n📍 الولاية: ${esc(wilayaName(u.wilaya))}\n🎓 المستوى: ${esc(levelName(u.level))}\n⚡ النمط: ${esc(modeName(u.alert_mode))}\n\nواش تحب تبدّل؟`,
    keyboard: {
      inline_keyboard: [
        [btn("🎯 التخصص", "setup")],
        [btn("📍 الولاية", "wizard:wilaya")],
        [btn("🎓 المستوى", "wizard:level")],
        [btn("⚡ نمط التنبيه", "wizard:mode")],
        [btn("⬅️ رجوع", "menu")]
      ]
    }
  };
}

export function modeMenu(u) {
  return {
    text: `⚡ <b>نمط التنبيه</b>\n\n• <b>فوري</b>: كل عرض جديد يخصك يوصلك في دقيقة.\n• <b>خلاصة يومية</b>: رسالة وحدة كل يوم على 9:00.\n\nدابا: <b>${esc(modeName(u.alert_mode))}</b>`,
    keyboard: {
      inline_keyboard: [
        [btn("⚡ فوري", "m:instant"), btn("🗓 خلاصة يومية", "m:daily")],
        [btn("⬅️ رجوع", "st")]
      ]
    }
  };
}

export function offerMessage(o) {
  const w = o.wilaya && o.wilaya !== "all" ? wilayaName(o.wilaya) : "كل الولايات";
  const parts = [`🔔 <b>${esc(o.title_ar || o.title)}</b>`];
  if (o.employer) parts.push(`🏢 ${esc(o.employer)}`);
  parts.push(`📍 ${esc(w)}`);
  if (o.deadline) parts.push(`⏳ آخر أجل: ${esc(o.deadline)}`);
  if (o.published_at) parts.push(`🗓 ${esc(String(o.published_at).slice(0, 10))}`);
  parts.push(`\n🔗 ${esc(o.url)}`);
  return parts.join("\n");
}

export function offersPage(offers, page, per = 5, title) {
  const pages = Math.max(1, Math.ceil(offers.length / per));
  const p = Math.min(page, pages - 1);
  const slice = offers.slice(p * per, p * per + per);
  if (!offers.length) {
    return {
      text: `🔕 ما لقيتش عروض تخصك دابا.\n\nأول ما ينزل جديد نبعثلك هنا. وإذا حبيت تزيد فرص، بدّل الولاية لـ«كل الولايات» من ⚙️ إعداداتي.`,
      keyboard: { inline_keyboard: [[btn("⚙️ إعداداتي", "st")], [btn("🔄 عاود قلّب", "o:0")]] }
    };
  }
  const lines = slice.map((o, i) => `<b>${p * per + i + 1}.</b> ${esc(String(o.title_ar || o.title).slice(0, 70))}${o.wilaya ? ` — ${esc(wilayaName(o.wilaya))}` : ""}`);
  const detailRow = slice.map((o, i) => btn(String(p * per + i + 1), "d:" + o.id));
  const nav = [];
  const pre = title ? "wk" : "o";
  if (p > 0) nav.push(btn("⬅️", pre + ":" + (p - 1)));
  nav.push(btn(`${p + 1}/${pages}`, "noop"));
  if (p < pages - 1) nav.push(btn("➡️", pre + ":" + (p + 1)));
  return {
    text: `${title || `🔔 <b>${offers.length} عرض يخصك</b>`}\n\n${lines.join("\n")}`,
    keyboard: { inline_keyboard: [detailRow, nav, [btn("⚙️ إعداداتي", "st"), btn("🏠 القائمة", "menu")]] }
  };
}

// All offers that match this user, newest first.
export async function matchingOffers(user, limit = 200) {
  const rowsQ = await store.all("SELECT * FROM offers ORDER BY first_seen DESC LIMIT " + Number(limit));
  return rowsQ.filter(o => matchesUser(o, user));
}

// Offers that match this user and were first seen in the last `days` days.
export async function matchingOffersSince(user, days = 7, limit = 400) {
  const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
  const rowsQ = await store.all("SELECT * FROM offers WHERE first_seen >= ? ORDER BY first_seen DESC LIMIT " + Number(limit), [cutoff]);
  return rowsQ.filter(o => matchesUser(o, user));
}
