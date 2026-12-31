// Storage layer: Postgres in production (Neon free), SQLite locally.
// Same SQL for both; "?" placeholders are rewritten to "$n" for Postgres.

let mode = "sqlite";
let sqlite = null;
let pool = null;

function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => "$" + (++i));
}

export function dbMode() { return mode; }

export async function init() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pg = (await import("pg")).default;
    const needsSsl = /neon\.tech|sslmode=require|render\.com/.test(url);
    pool = new pg.Pool({ connectionString: url, ssl: needsSsl ? { rejectUnauthorized: false } : undefined, max: 4 });
    mode = "postgres";
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    sqlite = new DatabaseSync(process.env.SQLITE_PATH || "/tmp/jobs-alerts.db");
    sqlite.exec("PRAGMA journal_mode=WAL;");
    mode = "sqlite";
  }
  await migrate();
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    tg_chat_id TEXT UNIQUE,
    tg_username TEXT,
    name TEXT,
    specialty TEXT,
    spec_keys TEXT,
    wilaya TEXT,
    level TEXT,
    alert_mode TEXT DEFAULT 'instant',
    active INTEGER DEFAULT 1,
    created_at TEXT,
    linked_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS offers (
    id TEXT PRIMARY KEY,
    source TEXT,
    external_id TEXT,
    title TEXT,
    employer TEXT,
    wilaya TEXT,
    body TEXT,
    url TEXT,
    published_at TEXT,
    deadline TEXT,
    image TEXT,
    title_ar TEXT,
    body_ar TEXT,
    first_seen TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS deliveries (
    user_id TEXT,
    offer_id TEXT,
    sent_at TEXT,
    PRIMARY KEY (user_id, offer_id)
  )`,
  `CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT,
    created_at TEXT,
    expires_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS link_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT,
    created_at TEXT,
    expires_at TEXT,
    used_at TEXT
  )`
];

async function migrate() {
  for (const s of SCHEMA) await run(s);
  try { await run("ALTER TABLE offers ADD COLUMN image TEXT"); } catch (e) { /* already there */ }
  try { await run("ALTER TABLE offers ADD COLUMN title_ar TEXT"); } catch (e) {}
  try { await run("ALTER TABLE offers ADD COLUMN body_ar TEXT"); } catch (e) {}
  await run("CREATE INDEX IF NOT EXISTS offers_first_seen ON offers (first_seen)");
  await run("CREATE INDEX IF NOT EXISTS offers_wilaya ON offers (wilaya)");
  await run("CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)");
  await run("CREATE INDEX IF NOT EXISTS link_tokens_user ON link_tokens (user_id)");
}

export async function all(sql, params = []) {
  if (mode === "postgres") {
    const r = await pool.query(toPg(sql), params);
    return r.rows;
  }
  const st = sqlite.prepare(sql);
  return st.all(...params);
}

export async function run(sql, params = []) {
  if (mode === "postgres") {
    const r = await pool.query(toPg(sql), params);
    return { changes: r.rowCount };
  }
  const st = sqlite.prepare(sql);
  return st.run(...params);
}

export async function getKV(k) {
  const rows = await all("SELECT v FROM kv WHERE k = ?", [k]);
  return rows.length ? rows[0].v : null;
}

export async function setKV(k, v) {
  if (mode === "postgres") {
    await run("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v", [k, String(v)]);
  } else {
    await run("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", [k, String(v)]);
  }
}
