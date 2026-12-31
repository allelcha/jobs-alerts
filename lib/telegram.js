// Telegram bot: long polling, full in-chat setup with inline keyboards, alerts.
import crypto from "node:crypto";
import * as store from "./store.js";
import * as UI from "./botui.js";
import { cardPng } from "./card.js";
import { SPECIALTIES, LEVELS, WILAYAS } from "./data.js";

const token = () => process.env.TELEGRAM_TOKEN || "";
export const hasToken = () => !!token();
let botUsername = null;
export const getBotUsername = () => botUsername || process.env.BOT_USERNAME || null;

export async function tg(method, payload, timeoutMs = 20000) {
  if (!token()) throw new Error("TELEGRAM_TOKEN not set");
  const r = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`${method}: ${j.description || "failed"}`);
  return j.result;
}

export async function send(chatId, html, keyboard) {
  const payload = { chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: false };
  if (keyboard) payload.reply_markup = keyboard;
  return tg("sendMessage", payload);
}

export const offerMessage = UI.offerMessage;

// Upload a generated PNG to Telegram (multipart, not JSON).
async function sendPhotoBuffer(chatId, buf, caption, keyboard) {
  const fd = new FormData();
  fd.append("chat_id", String(chatId));
  fd.append("caption", String(caption).slice(0, 1020));
  fd.append("parse_mode", "HTML");
  if (keyboard) fd.append("reply_markup", JSON.stringify(keyboard));
  fd.append("photo", new Blob([buf], { type: "image/png" }), "offer.png");
  const r = await fetch(`https://api.telegram.org/bot${token()}/sendPhoto`, { method: "POST", body: fd, signal: AbortSignal.timeout(45000) });
  const j = await r.json();
  if (!j.ok) throw new Error("sendPhoto: " + (j.description || "failed"));
  return j.result;
}

function salaryOf(o) {
  const m = String(o.body || "").match(/(?:الأجر|الراتب|salaire|salary)\s*[:：]?\s*([^\n]{2,30}\d[^\n]{0,10})/i);
  return m ? m[1].trim().slice(0, 30) : null;
}

// Send one offer as an IMAGE: the source's own picture when there is one,
// otherwise a card we render ourselves. Text is only the last resort.
export async function sendOffer(chatId, o, extraKeyboard) {
  const caption = UI.offerMessage(o);
  if (o.image) {
    try {
      const payload = { chat_id: chatId, photo: o.image, caption: caption.slice(0, 1020), parse_mode: "HTML" };
      if (extraKeyboard) payload.reply_markup = extraKeyboard;
      return await tg("sendPhoto", payload);
    } catch (e) { /* fall through to our own card */ }
  }
  try {
    const view = { ...o, wilaya_name: o.wilaya && o.wilaya !== "all" ? UI.wilayaName(o.wilaya) : "كل الولايات", level: null, salary: salaryOf(o), source_name: o.source };
    const png = await cardPng(view);
    return await sendPhotoBuffer(chatId, png, caption, extraKeyboard);
  } catch (e) {
    return send(chatId, caption, extraKeyboard);
  }
}

const HELP = `🤖 <b>وظيفتي — تنبيهات الوظائف</b>

/start — القائمة الرئيسية
/me — ملفك
/offers — العروض اللي تخصك
/week — كل عروض آخر 7 أيام اللي تخصك
/settings — بدّل التخصص، الولاية، المستوى
/mode — نمط التنبيه (فوري / خلاصة يومية)
/stop — وقّف التنبيهات
/help — هاذ القائمة

كلشي يخدم بالضغط على الأزرار — بلا ما تفتح حتى موقع.`;

// Website -> Telegram linking. The deep link carries a random single-use token
// (not the profile id); it expires after 30 minutes and dies on first use.
export async function consumeLinkToken(rawToken, chatId, username) {
  if (!rawToken || rawToken.length < 16 || rawToken.length > 200) return null;
  const hash = crypto.createHash("sha256").update(String(rawToken)).digest("hex");
  const now = new Date().toISOString();
  const rows = await store.all("SELECT * FROM link_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?", [hash, now]);
  if (!rows.length) return null;
  const userId = rows[0].user_id;
  const users = await store.all("SELECT * FROM users WHERE id = ?", [userId]);
  if (!users.length) return null;
  // One Telegram chat owns one profile: release any other profile bound to it.
  await store.run("UPDATE users SET tg_chat_id = NULL WHERE tg_chat_id = ? AND id <> ?", [String(chatId), userId]);
  await store.run("UPDATE users SET tg_chat_id=?, tg_username=?, linked_at=?, active=1 WHERE id=?", [String(chatId), username || null, now, userId]);
  await store.run("UPDATE link_tokens SET used_at = ? WHERE token_hash = ?", [now, hash]);
  await store.run("DELETE FROM link_tokens WHERE user_id = ? AND used_at IS NULL", [userId]);
  return { ...users[0], tg_chat_id: String(chatId), active: 1 };
}

async function userByChat(chatId) {
  return (await store.all("SELECT * FROM users WHERE tg_chat_id = ?", [String(chatId)]))[0] || null;
}

async function saveProfile(chatId, username, d) {
  const existing = await userByChat(chatId);
  if (existing) {
    await store.run("UPDATE users SET specialty=?, spec_keys=?, wilaya=?, level=?, active=1 WHERE id=?",
      [d.specialty, JSON.stringify(keysFor(d)), d.wilaya, d.level, existing.id]);
    return { ...existing, specialty: d.specialty, wilaya: d.wilaya, level: d.level, active: 1 };
  }
  const id = "u_" + crypto.randomBytes(6).toString("hex");
  await store.run(
    "INSERT INTO users (id, tg_chat_id, tg_username, specialty, spec_keys, wilaya, level, alert_mode, active, created_at, linked_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [id, String(chatId), username || null, d.specialty, JSON.stringify(keysFor(d)), d.wilaya, d.level, "instant", 1, new Date().toISOString(), new Date().toISOString()]
  );
  return { id, tg_chat_id: String(chatId), specialty: d.specialty, wilaya: d.wilaya, level: d.level, alert_mode: "instant", active: 1 };
}

function keysFor(d) {
  const spec = SPECIALTIES.find(s => s.id === d.specialty);
  if (!spec) return [];
  if (spec.id === "other" && d.free_text) return [UI.norm ? UI.norm(d.free_text) : d.free_text];
  return spec.keys.map(k => k.toLowerCase());
}

async function editOrSend(chatId, msgId, view) {
  if (msgId) {
    try {
      await tg("editMessageText", { chat_id: chatId, message_id: msgId, text: view.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: view.keyboard });
      return;
    } catch (e) { /* fall through to a new message */ }
  }
  await send(chatId, view.text, view.keyboard);
}

async function showMenu(chatId, msgId, user) {
  if (!user) return editOrSend(chatId, msgId, UI.welcomeNew());
  const matches = await UI.matchingOffers(user, 200);
  return editOrSend(chatId, msgId, UI.menu(user, matches.length));
}

async function handleMessage(msg, log) {
  const chatId = msg.chat.id;
  const username = msg.from && msg.from.username;
  const text = (msg.text || "").trim();
  const user = await userByChat(chatId);
  const cmd = text.split(/\s+/)[0].replace(/@\w+$/, "").toLowerCase();

  if (!text) return send(chatId, "استعمل /start ولا الأزرار 👇");

  if (cmd === "/start") {
    const payload = text.split(/\s+/)[1];
    if (payload) {
      await UI.clearDraft(chatId);
      // Old links carried the profile id itself; they are no longer accepted.
      if (payload.startsWith("u_")) {
        return send(chatId, "الرابط هذا قديم وما بقاش يخدم 🔒\n\nسجّل من جديد من الموقع، ولا دير ملفك هنا مباشرة 👇", UI.welcomeNew().keyboard);
      }
      const linked = await consumeLinkToken(payload, chatId, username);
      if (linked) return showMenu(chatId, null, linked);
      return send(chatId, "الرابط هذا انتهت صلاحيته ولا تعاود استعمل 🔒\n\nسجّل من جديد من الموقع، ولا دير ملفك هنا مباشرة 👇", UI.welcomeNew().keyboard);
    }
    await UI.clearDraft(chatId);
    if (user) return showMenu(chatId, null, user);
    return send(chatId, UI.welcomeNew().text, UI.welcomeNew().keyboard);
  }

  if (cmd === "/help") return send(chatId, HELP);
  if (cmd === "/cancel") { await UI.clearDraft(chatId); return showMenu(chatId, null, user); }
  if (!user) {
    if (["/me", "/offers", "/latest", "/settings", "/mode", "/stop"].includes(cmd)) {
      return send(chatId, "أول حاجة: اكتب /start ونجهزو ملفك في 3 ضغطات 👇", UI.welcomeNew().keyboard);
    }
    return send(chatId, UI.welcomeNew().text, UI.welcomeNew().keyboard);
  }

  if (cmd === "/me") return send(chatId, UI.menu(user, (await UI.matchingOffers(user)).length).text);
  if (cmd === "/settings") return send(chatId, UI.settingsMenu(user).text, UI.settingsMenu(user).keyboard);
  if (cmd === "/week") {
    const m = await UI.matchingOffersSince(user, 7);
    const v = UI.offersPage(m, 0, 5, `🗓 <b>عروض السيمانة</b> — ${m.length} عرض يخصك في آخر 7 أيام`);
    return send(chatId, v.text, v.keyboard);
  }
  if (cmd === "/offers" || cmd === "/latest") {
    const m = await UI.matchingOffers(user);
    const v = UI.offersPage(m, 0);
    return send(chatId, v.text, v.keyboard);
  }
  if (cmd === "/mode") {
    const arg = (text.split(/\s+/)[1] || "").toLowerCase();
    if (arg === "instant" || arg === "daily") {
      await store.run("UPDATE users SET alert_mode=? WHERE id=?", [arg, user.id]);
      return send(chatId, "✅ تبدّل النمط: " + UI.modeName(arg));
    }
    return send(chatId, UI.modeMenu(user).text, UI.modeMenu(user).keyboard);
  }
  if (cmd === "/stop") {
    await store.run("UPDATE users SET active=0 WHERE id=?", [user.id]);
    return send(chatId, "🔕 وقّفنا التنبيهات. رجّعها بـ /start");
  }
  return send(chatId, HELP);
}

async function handleCallback(cb, log) {
  const chatId = cb.message.chat.id;
  const msgId = cb.message.message_id;
  const data = cb.data || "";
  const username = cb.from && cb.from.username;
  try { await tg("answerCallbackQuery", { callback_query_id: cb.id }); } catch {}

  let user = await userByChat(chatId);
  let draft = (await UI.getDraft(chatId)) || {};
  const [action, arg] = [data.split(":")[0], data.split(":")[1]];

  if (data === "noop") return;

  if (data === "about") {
    return editOrSend(chatId, msgId, {
      text: `ℹ️ <b>كيفاش يخدم؟</b>\n\n🔎 نراقبو مواقع وقنوات التوظيف الجزائرية كل 5 دقائق.\n🧠 نطابقو كل عرض مع تخصصك وولايتك ومستواك.\n⚡ أول ما ينزل عرض يخصك، يوصلك هنا في تلغرام.\n\nكلشي مجاني، بلا بطاقة وبلا اشتراك.`,
      keyboard: { inline_keyboard: [[btnBack("🚀 نبدا", "setup")], [btnBack("🏠 القائمة", "menu")]] }
    });
  }

  if (data === "menu") {
    await UI.clearDraft(chatId);
    return showMenu(chatId, msgId, user);
  }

  if (data === "setup") {
    if (user) { await UI.setDraft(chatId, { edit: "full", specialty: user.specialty, wilaya: user.wilaya, level: user.level }); }
    else await UI.setDraft(chatId, {});
    return editOrSend(chatId, msgId, UI.specStep());
  }

  if (action === "s" && arg) {
    draft.specialty = arg;
    await UI.setDraft(chatId, draft);
    return editOrSend(chatId, msgId, UI.wilayaStep(draft, 0));
  }

  if (action === "wp" && arg !== undefined) {
    return editOrSend(chatId, msgId, UI.wilayaStep(draft, Number(arg) || 0));
  }

  if (action === "w" && arg) {
    draft.wilaya = arg;
    await UI.setDraft(chatId, draft);
    if (draft.edit === "wilaya" && user) {
      await store.run("UPDATE users SET wilaya=? WHERE id=?", [arg, user.id]);
      const u = await userByChat(chatId);
      await UI.clearDraft(chatId);
      return editOrSend(chatId, msgId, UI.settingsMenu(u));
    }
    return editOrSend(chatId, msgId, UI.levelStep());
  }

  if (action === "l" && arg) {
    draft.level = arg;
    if (draft.edit === "level" && user) {
      await store.run("UPDATE users SET level=? WHERE id=?", [arg, user.id]);
      await UI.clearDraft(chatId);
      return editOrSend(chatId, msgId, UI.settingsMenu(await userByChat(chatId)));
    }
    if (!draft.specialty || !draft.wilaya) {
      await UI.setDraft(chatId, draft);
      return editOrSend(chatId, msgId, UI.specStep());
    }
    const u = await saveProfile(chatId, username, draft);
    await UI.clearDraft(chatId);
    return editOrSend(chatId, msgId, UI.setupDone(u));
  }

  if (data === "wizard:wilaya") { await UI.setDraft(chatId, { edit: "wilaya" }); return editOrSend(chatId, msgId, UI.wilayaStep({}, 0)); }
  if (data === "wizard:level") { await UI.setDraft(chatId, { edit: "level" }); return editOrSend(chatId, msgId, UI.levelStep()); }
  if (data === "wizard:mode") return editOrSend(chatId, msgId, UI.modeMenu(user));

  if (action === "m" && arg) {
    await store.run("UPDATE users SET alert_mode=? WHERE id=?", [arg, user.id]);
    return editOrSend(chatId, msgId, UI.modeMenu(await userByChat(chatId)));
  }

  if (data === "st") { await UI.clearDraft(chatId); return editOrSend(chatId, msgId, UI.settingsMenu(user)); }
  if (data === "me") { await UI.clearDraft(chatId); return showMenu(chatId, msgId, user); }

  if (data === "pause") { await store.run("UPDATE users SET active=0 WHERE id=?", [user.id]); return showMenu(chatId, msgId, await userByChat(chatId)); }
  if (data === "resume") { await store.run("UPDATE users SET active=1 WHERE id=?", [user.id]); return showMenu(chatId, msgId, await userByChat(chatId)); }

  if (action === "o" && user) {
    const offers = await UI.matchingOffers(user);
    return editOrSend(chatId, msgId, UI.offersPage(offers, Number(arg) || 0));
  }

  if (action === "wk" && user) {
    const offers = await UI.matchingOffersSince(user, 7);
    return editOrSend(chatId, msgId, UI.offersPage(offers, Number(arg) || 0, 5, `🗓 <b>عروض السيمانة</b> — ${offers.length} عرض يخصك في آخر 7 أيام`));
  }

  if (action === "d" && arg) {
    const rows = await store.all("SELECT * FROM offers WHERE id = ?", [arg]);
    if (!rows.length) return editOrSend(chatId, msgId, { text: "العرض ما لقيتوش.", keyboard: { inline_keyboard: [[btnBack("⬅️ رجوع", "o:0")]] } });
    const o = rows[0];
    const kb = { inline_keyboard: [[{ text: "🔗 افتح العرض", url: o.url }], [btnBack("⬅️ رجوع للعروض", "o:0")], [btnBack("🗓 عروض السيمانة", "wk:0")]] };
    // the offer itself goes out as a photo when the source had one
    try { await sendOffer(chatId, o, kb); } catch (e) { await editOrSend(chatId, msgId, { text: UI.offerMessage(o), keyboard: kb }); }
    return;
  }

  return showMenu(chatId, msgId, user);
}

function btnBack(text, data) { return { text, callback_data: data }; }

export async function startBot(log = () => {}) {
  if (!token()) { log("telegram: no token, bot disabled"); return; }
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const me = await tg("getMe", {}, 30000);
      botUsername = me.username;
      log("telegram: bot @" + me.username);
      break;
    } catch (e) {
      log(`telegram getMe failed (attempt ${attempt}): ${e.message}`);
      if (attempt === 5) { setTimeout(() => startBot(log), 60000); return; }
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  let offset = Number((await store.getKV("tg_offset")) || 0);
  const loop = async () => {
    try {
      const updates = await tg("getUpdates", { offset, timeout: 15, allowed_updates: ["message", "callback_query"] }, 25000);
      for (const u of updates) {
        offset = u.update_id + 1;
        await store.setKV("tg_offset", offset);
        try {
          await store.setKV("last_update", JSON.stringify({ id: u.update_id, kind: u.callback_query ? "cb:" + (u.callback_query.data || "").slice(0, 40) : "msg:" + ((u.message && u.message.text) || "").slice(0, 40) }));
        } catch {}
        try {
          if (u.callback_query) await handleCallback(u.callback_query, log);
          else if (u.message) await handleMessage(u.message, log);
        } catch (e) { log("update error: " + e.message); }
      }
    } catch (e) {
      log("poll error: " + e.message);
      await new Promise(r => setTimeout(r, 4000));
    }
    setTimeout(loop, 300);
  };
  loop();
  log("telegram: polling started (inline keyboards)");
}
