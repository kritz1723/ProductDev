// Consistent copy of a live database, then an integrity and audit-chain check of the copy.
import { existsSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createEngine } from './engine.js';
const from = process.env.DB_PATH ?? 'data/qms.db', dir = process.env.BACKUP_DIR ?? 'data/backup', to = `${dir}/qms-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
if (!existsSync(from)) { console.error(`No database at ${from}`); process.exit(1); }
mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(from); db.prepare('VACUUM INTO ?').run(to); db.close();
const e = createEngine(to), chain = e.verifyAudit(), ok = e.db.get('PRAGMA integrity_check').integrity_check === 'ok';
console.log(`${to}\nIntegrity: ${ok ? 'ok' : 'FAILED'}. Audit chain: ${chain.ok ? `ok, ${chain.entries} entries` : `BROKEN at ${chain.brokenAt}`}.`);
if (!ok || !chain.ok) process.exit(1);
