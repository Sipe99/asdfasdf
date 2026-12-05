/* ---------------------------------------------------------------- Datenbank (Cloudflare D1 = SQLite) */
// Das Schema richtet sich beim ersten Aufruf selbst ein („CREATE IF NOT EXISTS“). Spätere Änderungen laufen über MIGRATIONS.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users(
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    email_norm TEXT NOT NULL UNIQUE,
    name TEXT,
    pw_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'pending',
    email_verified_at INTEGER,
    created_at INTEGER NOT NULL,
    last_login_at INTEGER,
    totp_secret_enc TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    totp_last_step INTEGER NOT NULL DEFAULT 0,
    trial_started_at INTEGER,
    trial_ends_at INTEGER,
    trial_denied INTEGER NOT NULL DEFAULT 0,
    dropbox_connected INTEGER NOT NULL DEFAULT 0,
    dropbox_since INTEGER,
    dropbox_last_seen INTEGER,
    dropbox_ref TEXT,
    terms_accepted_at INTEGER,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at)`,
  `CREATE TABLE IF NOT EXISTS sessions(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    mfa_at INTEGER,
    ua TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS email_tokens(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tokens_user ON email_tokens(user_id, purpose)`,
  `CREATE TABLE IF NOT EXISTS trial_ledger(
    email_hash TEXT PRIMARY KEY,
    granted_at INTEGER NOT NULL,
    is_test INTEGER NOT NULL DEFAULT 0,
    first_user_id TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS subscriptions(
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL,
    status TEXT NOT NULL,
    paypal_status TEXT,
    mode TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    activated_at INTEGER,
    paid_until INTEGER,
    access_until INTEGER,
    cancelled_at INTEGER,
    last_payment_at INTEGER,
    last_failed_at INTEGER,
    failures INTEGER NOT NULL DEFAULT 0,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sub_user ON subscriptions(user_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_one_live ON subscriptions(user_id) WHERE status IN ('approval_pending','active','payment_failed','suspended')`,
  `CREATE TABLE IF NOT EXISTS payments(
    id TEXT PRIMARY KEY,
    subscription_id TEXT,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL,
    paid_at INTEGER NOT NULL,
    mode TEXT NOT NULL,
    event_id TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pay_user ON payments(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_pay_paid ON payments(paid_at)`,
  `CREATE TABLE IF NOT EXISTS webhook_events(
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    received_at INTEGER NOT NULL,
    status TEXT NOT NULL,
    error TEXT,
    mode TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS codes(
    id TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL UNIQUE,
    hint TEXT NOT NULL,
    type TEXT NOT NULL,
    duration_days INTEGER,
    max_uses INTEGER NOT NULL DEFAULT 1,
    uses INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    created_by TEXT,
    expires_at INTEGER,
    revoked_at INTEGER,
    note TEXT,
    batch TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_codes_batch ON codes(batch)`,
  `CREATE TABLE IF NOT EXISTS code_redemptions(
    id TEXT PRIMARY KEY,
    code_id TEXT REFERENCES codes(id) ON DELETE SET NULL,
    code_hint TEXT NOT NULL,
    code_type TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    redeemed_at INTEGER NOT NULL,
    license_id TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_red_unique ON code_redemptions(code_id, user_id) WHERE code_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_red_user ON code_redemptions(user_id)`,
  `CREATE TABLE IF NOT EXISTS licenses(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    source TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER,
    created_at INTEGER NOT NULL,
    created_by TEXT,
    revoked_at INTEGER,
    revoke_reason TEXT,
    note TEXT,
    code_hint TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_lic_user ON licenses(user_id)`,
  `CREATE TABLE IF NOT EXISTS audit_log(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    actor_id TEXT,
    actor_kind TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    detail TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_log(target_id)`,
  `CREATE TABLE IF NOT EXISTS rate_limits(k TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_usage(
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS email_outbox(
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL
  )`
];
const SCHEMA_READY = new WeakSet();
const DB_ENV = new WeakMap();

function dbOf(c) {
  const db = c.env && c.env.DB;
  if (!db || typeof db.prepare !== "function") fail(503, "no_db", "Die Datenbank ist nicht verbunden (D1-Binding „DB“ fehlt).");
  return db;
}
async function ensureSchema(c) {
  const db = dbOf(c);
  if (!SCHEMA_READY.has(db)) {
    await db.batch(SCHEMA.map((s) => db.prepare(s)));
    const ins = "INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)";
    await db.batch([
      db.prepare(ins).bind("schema_version", String(SCHEMA_VERSION)),
      db.prepare(ins).bind("environment", c.cfg.environment),
      db.prepare(ins).bind("created_at", String(Date.now()))
    ]);
    SCHEMA_READY.add(db);
  }
  if (DB_ENV.get(db) !== c.cfg.environment) {
    // Nur ein passender Wert wird dauerhaft gemerkt. Ein unpassender wird bei jeder Anfrage neu gelesen: So wirkt die Korrektur
    // der Markierung (ein UPDATE in der D1-Konsole) sofort – ohne dass eine neue Bereitstellung nötig ist.
    const row = await db.prepare("SELECT value FROM settings WHERE key='environment'").first();
    DB_ENV.set(db, row ? row.value : c.cfg.environment);
  }
  c.dbEnvironment = DB_ENV.get(db);
  // Sicherungsnetz: Eine Datenbank gehört genau zu einer Umgebung. Stimmt das nicht, wird nichts ausgeführt.
  if (c.dbEnvironment !== c.cfg.environment) {
    fail(503, "environment_mismatch", "Die Datenbank gehört zu einer anderen Umgebung (" + c.dbEnvironment + ") als dieser Server (" + c.cfg.environment + "). Zur Sicherheit ist alles gesperrt.");
  }
}

/* ---- kleine Helfer */
function first(c, sql, ...args) { return dbOf(c).prepare(sql).bind(...args).first(); }
async function all(c, sql, ...args) { const r = await dbOf(c).prepare(sql).bind(...args).all(); return (r && r.results) || []; }
function run(c, sql, ...args) { return dbOf(c).prepare(sql).bind(...args).run(); }
function stmt(c, sql, ...args) { return dbOf(c).prepare(sql).bind(...args); }
function batch(c, stmts) { return dbOf(c).batch(stmts); }
function changes(r) { return (r && r.meta && Number(r.meta.changes)) || 0; }

async function getSetting(c, key, dflt) {
  const r = await first(c, "SELECT value FROM settings WHERE key=?", key);
  return r ? r.value : (dflt === undefined ? null : dflt);
}
async function setSetting(c, key, value) {
  await run(c, "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, String(value));
}

/* ---- Zeit: echte Serverzeit. Nur Testkonten im Testlabor (Staging/Test) dürfen eine simulierte Zeit haben. */
function realNow() { return Date.now(); }
function userClock(c, user) {
  if (user && user.is_test && testLabAllowed(c) && c.testOffset) return Date.now() + c.testOffset;
  return Date.now();
}
async function loadTestOffset(c) {
  c.testOffset = 0;
  if (testLabAllowed(c)) {
    const v = Number(await getSetting(c, "test_offset_ms", "0"));
    c.testOffset = Number.isFinite(v) ? v : 0;
  }
}

/* ---- Protokoll (ohne Passwörter, Tokens, Codes oder IP-Adressen im Klartext) */
async function audit(c, kind, action, o) {
  o = o || {};
  let detail = null;
  if (o.detail !== undefined && o.detail !== null) {
    try { detail = JSON.stringify(o.detail).slice(0, 2000); } catch (e) { detail = null; }
  }
  try {
    await run(c, "INSERT INTO audit_log(at,actor_id,actor_kind,action,target_type,target_id,detail) VALUES(?,?,?,?,?,?,?)",
      Date.now(), o.actor || null, kind, action, o.targetType || null, o.target || null, detail);
  } catch (e) { console.error("audit failed", action, e && e.message); }
}
function auditStmt(c, kind, action, o) {
  o = o || {};
  let detail = null;
  try { detail = o.detail == null ? null : JSON.stringify(o.detail).slice(0, 2000); } catch (e) { detail = null; }
  return stmt(c, "INSERT INTO audit_log(at,actor_id,actor_kind,action,target_type,target_id,detail) VALUES(?,?,?,?,?,?,?)",
    Date.now(), o.actor || null, kind, action, o.targetType || null, o.target || null, detail);
}

/* ---- Begrenzung (feste Zeitfenster, in der Datenbank gezählt – wirkt über alle Server-Instanzen) */
async function rateLimit(c, name, keyPart, limit, windowMs) {
  const now = Date.now();
  const bucket = Math.floor(now / windowMs);
  const k = name + ":" + keyPart + ":" + bucket;
  const row = await first(c, "INSERT INTO rate_limits(k,count,expires_at) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET count=count+1 RETURNING count", k, (bucket + 2) * windowMs);
  if (Math.random() < 0.02) await run(c, "DELETE FROM rate_limits WHERE expires_at < ?", now);
  if (row && Number(row.count) > limit) {
    fail(429, "rate_limited", "Zu viele Versuche. Bitte warte einen Moment und versuche es dann erneut.", { retryAfterSec: Math.max(1, Math.ceil(((bucket + 1) * windowMs - now) / 1000)) });
  }
}
