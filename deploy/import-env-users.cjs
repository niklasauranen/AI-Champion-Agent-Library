// One-time import: copies the addresses in AUTH_ALLOWED_EMAILS into the user list of the sign-in database
// (AUTH_DB_PATH), where the admin panel (/admin) shows and manages them. Run it once after the first deploy
// with the admin panel, through deploy/import-env-users.sh (inside the running container, which has the
// env file's values and the database volume). Safe to run again: addresses already on the list are skipped.
//
//   --dry-run   report what would be imported, change nothing
//
// Admins (AUTH_ADMIN_EMAILS) are not imported: the env file already lets them in. AUTH_ALLOWED_EMAIL_DOMAINS
// cannot be imported (the user list holds addresses, not domains) and keeps working from the env file.
// Prints counts only, no addresses. The tables are created exactly as src/lib/server/auth.ts creates them
// (src/lib/server/auth.admin.test.ts keeps the two equal).
const Database = require('better-sqlite3');
const { mkdirSync } = require('node:fs');
const { dirname } = require('node:path');

const ACTOR = 'import from the server env file';
const dryRun = process.argv.includes('--dry-run');
const env = process.env;
const list = (value) => (value ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
const isEmail = (email) => email.length <= 254 && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email);

const dbPath = env.AUTH_DB_PATH || 'runtime/auth/auth.db';
const admins = new Set(list(env.AUTH_ADMIN_EMAILS));
const emails = [...new Set(list(env.AUTH_ALLOWED_EMAILS))];
const domains = list(env.AUTH_ALLOWED_EMAIL_DOMAINS);

mkdirSync(dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('busy_timeout = 5000');
db.pragma('journal_mode = WAL');
db.exec(`
      CREATE TABLE IF NOT EXISTS allowed_users (
        email TEXT PRIMARY KEY,
        added_by TEXT NOT NULL,
        added_at INTEGER NOT NULL,
        last_sign_in_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS access_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        email TEXT NOT NULL
      );
    `);

const counts = { imported: 0, already: 0, admins: 0, invalid: 0 };
const exists = db.prepare('SELECT 1 FROM allowed_users WHERE email = ?');
const insert = db.prepare('INSERT INTO allowed_users (email, added_by, added_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING');
const audit = db.prepare('INSERT INTO access_audit (at, actor, action, email) VALUES (?, ?, ?, ?)');
const now = Date.now();
db.transaction(() => {
  for (const email of emails) {
    if (!isEmail(email)) counts.invalid++;
    else if (admins.has(email)) counts.admins++;
    else if (exists.get(email)) counts.already++;
    else {
      if (!dryRun) {
        insert.run(email, ACTOR, now);
        audit.run(now, ACTOR, 'import', email);
      }
      counts.imported++;
    }
  }
})();
const total = db.prepare('SELECT COUNT(*) AS n FROM allowed_users').get().n;
db.close();

console.log(
  `${dryRun ? 'Dry run, nothing changed. Would import' : 'Imported'} ${counts.imported} of ${emails.length} addresses ` +
    `from AUTH_ALLOWED_EMAILS into ${dbPath}: ${counts.already} already on the user list, ` +
    `${counts.admins} admins (not imported), ${counts.invalid} not valid email addresses (not imported). ` +
    `The user list has ${total} users.`,
);
if (domains.length) {
  console.log(`AUTH_ALLOWED_EMAIL_DOMAINS (${domains.length} domains) is not imported and keeps working from the env file.`);
}
if (!dryRun && counts.invalid === 0) {
  console.log('Every address is now on the user list: AUTH_ALLOWED_EMAILS can be removed from the env file (keep AUTH_ADMIN_EMAILS).');
}
