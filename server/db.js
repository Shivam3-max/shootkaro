import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IS_PROD = process.env.NODE_ENV === 'production';
/** Where shootkaro.db lives: DATA_DIR if set, else ./data in development and ~/shootkaro-data in production.
 *  The production default sits in the home folder (on Hostinger the site folder: /home/<user>/domains/<site>/shootkaro-data),
 *  outside the deploy directory and public_html, so redeploys keep it without any folder setup. */
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR)
  : IS_PROD ? path.join(os.homedir(), 'shootkaro-data')
  : path.join(__dirname, '..', 'data');
export const DB_PATH = path.join(DATA_DIR, 'shootkaro.db');

// Hostinger deploys every build into a new versioned folder, so data kept inside the app would be left behind
// on the next deploy and every booking lost. In production the folder must be outside the app.
if (IS_PROD) {
  const appRoot = path.resolve(__dirname, '..');
  const rel = path.relative(appRoot, DATA_DIR);
  const insideApp = !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
  const inPublicHtml = DATA_DIR.split(/[\\/]/).includes('public_html');
  const problem = insideApp ? `DATA_DIR (${DATA_DIR}) is inside the app folder (${appRoot}), which is replaced on every deploy.`
    : inPublicHtml ? `DATA_DIR (${DATA_DIR}) is inside public_html, which is synced on every deploy.`
    : null;
  if (problem) {
    console.error(`[db] ${problem} Set DATA_DIR to a folder outside the deploy directory so bookings survive redeploys. Refusing to start.`);
    process.exit(1);
  }
}
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS cities (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, state TEXT, status TEXT DEFAULT 'soon',
  areas TEXT DEFAULT '[]', min_slots INTEGER DEFAULT 2, sort INTEGER DEFAULT 0);

CREATE TABLE IF NOT EXISTS event_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, name TEXT, category TEXT, icon TEXT,
  blurb TEXT, shotlist TEXT DEFAULT '[]', popular INTEGER DEFAULT 0, quote_only INTEGER DEFAULT 0,
  active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);

CREATE TABLE IF NOT EXISTS packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, hours REAL, price INTEGER,
  payout INTEGER, tagline TEXT, deliverables TEXT DEFAULT '[]', popular INTEGER DEFAULT 0,
  active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);

CREATE TABLE IF NOT EXISTS addons (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, description TEXT,
  price INTEGER, payout INTEGER DEFAULT 0, max_qty INTEGER DEFAULT 1, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, kind TEXT DEFAULT 'flat', value INTEGER,
  min_amount INTEGER DEFAULT 0, max_discount INTEGER DEFAULT 0, expires_on TEXT, usage_limit INTEGER DEFAULT 0,
  used INTEGER DEFAULT 0, first_only INTEGER DEFAULT 0, active INTEGER DEFAULT 1, note TEXT);

CREATE TABLE IF NOT EXISTS showcase (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, style TEXT, event TEXT, video_url TEXT,
  poster TEXT, duration TEXT, palette TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT UNIQUE, email TEXT, created_at TEXT);

CREATE TABLE IF NOT EXISTS shooters (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT UNIQUE, email TEXT, city_id INTEGER,
  areas TEXT DEFAULT '[]', skills TEXT DEFAULT '[]', gear TEXT DEFAULT '{}', experience TEXT,
  portfolio TEXT DEFAULT '[]', languages TEXT DEFAULT '[]', bio TEXT, upi TEXT, has_vehicle INTEGER DEFAULT 0,
  status TEXT DEFAULT 'pending', admin_notes TEXT, rating REAL DEFAULT 0, ratings INTEGER DEFAULT 0,
  created_at TEXT, approved_at TEXT);

CREATE TABLE IF NOT EXISTS shooter_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, shooter_id INTEGER REFERENCES shooters(id) ON DELETE CASCADE,
  date TEXT, note TEXT, UNIQUE(shooter_id, date));

CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, pass_hash TEXT, role TEXT DEFAULT 'owner', created_at TEXT);

CREATE TABLE IF NOT EXISTS otps (
  phone TEXT, role TEXT, code_hash TEXT, expires INTEGER, attempts INTEGER DEFAULT 0, PRIMARY KEY (phone, role));

CREATE TABLE IF NOT EXISTS otp_sends (phone TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS idx_otp_sends ON otp_sends(phone, at);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, customer_id INTEGER REFERENCES customers(id),
  event_type_id INTEGER, package_id INTEGER, city_id INTEGER, area TEXT, address TEXT, pincode TEXT, map_link TEXT,
  date TEXT, start_time TEXT, hours REAL, addons TEXT DEFAULT '[]', guests TEXT,
  contact_name TEXT, contact_phone TEXT, contact_email TEXT, occasion_for TEXT,
  notes TEXT, style TEXT, music TEXT, must_capture TEXT, reference_link TEXT,
  subtotal INTEGER, discount INTEGER DEFAULT 0, coupon_code TEXT, total INTEGER, paid INTEGER DEFAULT 0,
  extra_hours REAL DEFAULT 0, extra_amount INTEGER DEFAULT 0,
  payment_mode TEXT DEFAULT 'full', status TEXT DEFAULT 'pending_payment',
  shooter_id INTEGER REFERENCES shooters(id), payout INTEGER DEFAULT 0, payout_status TEXT DEFAULT 'pending', payout_id INTEGER,
  start_otp TEXT, raw_links TEXT DEFAULT '[]', deliverables TEXT DEFAULT '[]',
  shoot_started_at TEXT, shoot_ended_at TEXT, due_at TEXT, delivered_at TEXT,
  revision_note TEXT, revisions INTEGER DEFAULT 0, rescheduled INTEGER DEFAULT 0,
  cancel_reason TEXT, refund_due INTEGER DEFAULT 0, refund_status TEXT,
  admin_notes TEXT, source TEXT DEFAULT 'web', created_at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS booking_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
  type TEXT, text TEXT, actor TEXT, at TEXT);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER REFERENCES bookings(id), kind TEXT, amount INTEGER,
  rzp_order_id TEXT UNIQUE, rzp_payment_id TEXT, method TEXT, status TEXT DEFAULT 'created',
  refund_id TEXT, refund_amount INTEGER DEFAULT 0, demo INTEGER DEFAULT 0, created_at TEXT, paid_at TEXT);

CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, shooter_id INTEGER REFERENCES shooters(id), amount INTEGER,
  booking_ids TEXT DEFAULT '[]', ref TEXT, note TEXT, paid_at TEXT);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER UNIQUE REFERENCES bookings(id), customer_id INTEGER,
  shooter_id INTEGER, rating INTEGER, text TEXT, featured INTEGER DEFAULT 0, created_at TEXT);

CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, name TEXT, phone TEXT, email TEXT, city TEXT,
  message TEXT, status TEXT DEFAULT 'new', created_at TEXT);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, price INTEGER, shoots INTEGER,
  package_id INTEGER REFERENCES packages(id), validity_days INTEGER DEFAULT 30, tagline TEXT, perks TEXT DEFAULT '[]',
  popular INTEGER DEFAULT 0, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);

-- One paid month of a plan. Credits are counted from bookings (bookings.subscription_id + credit_used), not stored here.
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, customer_id INTEGER REFERENCES customers(id),
  plan_id INTEGER REFERENCES plans(id), plan_name TEXT, price INTEGER, shoots INTEGER, package_id INTEGER, credit_value INTEGER,
  validity_days INTEGER DEFAULT 30, status TEXT DEFAULT 'pending_payment', starts_on TEXT, ends_on TEXT, paid INTEGER DEFAULT 0,
  cancel_reason TEXT, created_at TEXT, paid_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS idx_subs_customer ON subscriptions(customer_id);

CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date);
CREATE INDEX IF NOT EXISTS idx_bookings_shooter ON bookings(shooter_id);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
`);

// lightweight migrations
for (const sql of [
  "ALTER TABLE showcase ADD COLUMN category TEXT DEFAULT 'Events'",
  'ALTER TABLE bookings ADD COLUMN subscription_id INTEGER',   // plan this shoot was booked on
  'ALTER TABLE bookings ADD COLUMN credit INTEGER DEFAULT 0',  // ₹ value of the plan shoot used
  'ALTER TABLE bookings ADD COLUMN credit_used INTEGER DEFAULT 0', // 1 while the booking holds one of the plan's shoots
  'ALTER TABLE payments ADD COLUMN subscription_id INTEGER',
]) { try { db.exec(sql); } catch {} }

export const JSON_COLS = {
  cities: ['areas'],
  event_types: ['shotlist'],
  packages: ['deliverables'],
  plans: ['perks'], subscriptions: [],
  addons: [], coupons: [], showcase: [], customers: [], admins: [], leads: [], reviews: [], payments: [],
  shooters: ['areas', 'skills', 'gear', 'portfolio', 'languages'],
  bookings: ['addons', 'raw_links', 'deliverables'],
  payouts: ['booking_ids'],
  booking_events: [],
};

export function parseRow(table, row) {
  if (!row) return row;
  const out = { ...row };
  for (const c of JSON_COLS[table] || []) {
    try { out[c] = JSON.parse(out[c] ?? 'null'); } catch { out[c] = null; }
  }
  return out;
}

export const now = () => new Date().toISOString();
export const all = (table, where = '', params = []) =>
  db.prepare(`SELECT * FROM ${table} ${where}`).all(...params).map((r) => parseRow(table, r));
export const one = (table, where, params = []) =>
  parseRow(table, db.prepare(`SELECT * FROM ${table} ${where} LIMIT 1`).get(...params));
export const byId = (table, id) => one(table, 'WHERE id = ?', [id]);

export function insert(table, data) {
  const cols = Object.keys(data);
  const vals = cols.map((c) => toDb(table, c, data[c]));
  const r = db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...vals);
  return Number(r.lastInsertRowid);
}
export function update(table, id, data) {
  const cols = Object.keys(data);
  if (!cols.length) return;
  const vals = cols.map((c) => toDb(table, c, data[c]));
  db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(',')} WHERE id = ?`).run(...vals, id);
}
function toDb(table, col, v) {
  if ((JSON_COLS[table] || []).includes(col)) return JSON.stringify(v ?? null);
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v === undefined ? null : v;
}

export function getSettings() {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) {
    try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
  }
  return out;
}
export function setSettings(obj) {
  const st = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(obj)) st.run(k, JSON.stringify(v));
}

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
