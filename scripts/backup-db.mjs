// Safe online backup of the SQLite database (works while the app is running).
// Usage: node --env-file-if-exists=.env scripts/backup-db.mjs [backup-folder]   (or: npm run backup)
// Reads DATA_DIR (same as the app); backups go to DATA_DIR/backups unless BACKUP_DIR or a folder argument is given.
// Keeps the newest BACKUP_KEEP_DAYS (default 14) daily copies. Run it daily from hPanel → Advanced → Cron Jobs.
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Same rule as server/db.js; cron usually has no NODE_ENV, so also use ~/shootkaro-data whenever it holds the database.
const homeData = path.join(os.homedir(), 'shootkaro-data');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR)
  : process.env.NODE_ENV === 'production' || fs.existsSync(path.join(homeData, 'shootkaro.db')) ? homeData
  : path.join(root, 'data');
const dbPath = path.join(dataDir, 'shootkaro.db');
const dir = process.argv[2] || process.env.BACKUP_DIR || path.join(dataDir, 'backups');
const keep = Number(process.env.BACKUP_KEEP_DAYS) || 14;

if (!fs.existsSync(dbPath)) { console.error(`[backup] database not found: ${dbPath}`); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace(/[T:]/g, '-');
const out = path.join(dir, `shootkaro-${stamp}.db`);

const db = new DatabaseSync(dbPath, { readOnly: true });
db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`); // consistent snapshot, includes WAL contents
db.close();

const check = new DatabaseSync(out, { readOnly: true });
const res = check.prepare('PRAGMA integrity_check').get();
const n = check.prepare('SELECT COUNT(*) n FROM bookings').get().n;
check.close();
if (Object.values(res)[0] !== 'ok') { console.error('[backup] integrity check failed for', out); process.exit(1); }

const cutoff = Date.now() - keep * 864e5;
for (const f of fs.readdirSync(dir)) {
  const p = path.join(dir, f);
  if (/^shootkaro-.*\.db$/.test(f) && fs.statSync(p).mtimeMs < cutoff) fs.unlinkSync(p);
}
console.log(`[backup] ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${n} bookings)`);
