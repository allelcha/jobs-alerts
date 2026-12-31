// Headless sync: fetch the sources, store new offers, send the Telegram alerts.
// Runs inside GitHub Actions on a schedule, so alerting does not depend on the web
// service being awake.
import * as store from "../lib/store.js";
import { syncSources } from "../lib/sources.js";
import { deliverInstant, deliverDaily } from "../lib/alerts.js";
import { hasToken } from "../lib/telegram.js";

const log = (...a) => console.log(new Date().toISOString(), ...a);

async function main() {
  await store.init();
  log("db ready:", store.dbMode(), "| telegram:", hasToken() ? "on" : "off");
  const { inserted, errors } = await syncSources(store, log);
  const alerts = await deliverInstant(inserted, log);
  const digest = await deliverDaily(log);
  log(`done: ${inserted.length} new offers, ${alerts} alerts, ${digest} digest messages, ${errors.length} source errors`);
  if (errors.length) log("errors:", JSON.stringify(errors));
  const stats = await store.all("SELECT count(*) AS n FROM offers");
  log("offers in db:", stats[0].n);
  process.exit(0);
}

main().catch(e => { log("fatal", e && e.message); process.exit(1); });
