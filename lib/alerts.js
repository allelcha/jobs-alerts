// Decides who gets told about what, and sends it.
import * as store from "./store.js";
import { matchesUser } from "./matching.js";
import { send, sendOffer, offerMessage } from "./telegram.js";

export async function deliverInstant(offers, log = () => {}) {
  if (!offers.length) return 0;
  const users = await store.all("SELECT * FROM users WHERE active = 1 AND tg_chat_id IS NOT NULL");
  let sent = 0;
  for (const u of users) {
    if (u.alert_mode === "daily") continue;
    for (const o of offers) {
      if (!matchesUser(o, u)) continue;
      const seen = await store.all("SELECT 1 AS x FROM deliveries WHERE user_id = ? AND offer_id = ?", [u.id, o.id]);
      if (seen.length) continue;
      try {
        await sendOffer(u.tg_chat_id, o);
        await store.run("INSERT INTO deliveries (user_id, offer_id, sent_at) VALUES (?,?,?)", [u.id, o.id, new Date().toISOString()]);
        sent++;
      } catch (e) {
        log(`alert to ${u.tg_chat_id} failed: ${e.message}`);
      }
    }
  }
  return sent;
}

// One digest per day at ~09:00 Algeria time (08:00 UTC), for users on "daily".
export async function deliverDaily(log = () => {}) {
  const now = new Date();
  if (now.getUTCHours() < 8) return 0;
  const today = now.toISOString().slice(0, 10);
  if ((await store.getKV("daily_digest_date")) === today) return 0;
  const users = await store.all("SELECT * FROM users WHERE active = 1 AND tg_chat_id IS NOT NULL AND alert_mode = 'daily'");
  const recent = await store.all("SELECT * FROM offers ORDER BY first_seen DESC LIMIT 200");
  let sent = 0;
  for (const u of users) {
    const mine = [];
    for (const o of recent) {
      if (!matchesUser(o, u)) continue;
      const seen = await store.all("SELECT 1 AS x FROM deliveries WHERE user_id = ? AND offer_id = ?", [u.id, o.id]);
      if (seen.length) continue;
      mine.push(o);
      if (mine.length >= 8) break;
    }
    if (!mine.length) continue;
    try {
      await send(u.tg_chat_id, `🗓 <b>خلاصة اليوم — ${mine.length} عرض جديد يخصك</b>`);
      for (const o of mine) {
        await sendOffer(u.tg_chat_id, o);
        await store.run("INSERT INTO deliveries (user_id, offer_id, sent_at) VALUES (?,?,?)", [u.id, o.id, new Date().toISOString()]);
      }
      sent += mine.length;
    } catch (e) {
      log(`digest to ${u.tg_chat_id} failed: ${e.message}`);
    }
  }
  await store.setKV("daily_digest_date", today);
  return sent;
}
