import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL, name TEXT NOT NULL, pass TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, admin INTEGER NOT NULL DEFAULT 0, roles TEXT NOT NULL DEFAULT '[]', failed INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, must_change INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), seen INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS roles(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, description TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, grants TEXT NOT NULL, caps TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS counters(prefix TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY, type TEXT NOT NULL, number TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, title TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_by INTEGER NOT NULL REFERENCES users(id), updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, supersedes INTEGER REFERENCES records(id), UNIQUE(number, rev));
CREATE INDEX IF NOT EXISTS records_type ON records(type, status);
CREATE TABLE IF NOT EXISTS refs(from_id INTEGER NOT NULL REFERENCES records(id), field TEXT NOT NULL, to_id INTEGER NOT NULL REFERENCES records(id));
CREATE INDEX IF NOT EXISTS refs_to ON refs(to_id); CREATE INDEX IF NOT EXISTS refs_from ON refs(from_id);
CREATE TABLE IF NOT EXISTS moves(id INTEGER PRIMARY KEY, lot_id INTEGER NOT NULL REFERENCES records(id), qty REAL NOT NULL, kind TEXT NOT NULL, ref_id INTEGER NOT NULL REFERENCES records(id), parent_id INTEGER REFERENCES records(id), user_id INTEGER NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS moves_lot ON moves(lot_id); CREATE INDEX IF NOT EXISTS moves_parent ON moves(parent_id);
CREATE TABLE IF NOT EXISTS signatures(id INTEGER PRIMARY KEY, record_id INTEGER NOT NULL REFERENCES records(id), meaning TEXT NOT NULL, from_status TEXT NOT NULL, to_status TEXT NOT NULL, user_id INTEGER NOT NULL, user_name TEXT NOT NULL, at TEXT NOT NULL, comment TEXT, content_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY, record_id INTEGER NOT NULL REFERENCES records(id), name TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, content BLOB NOT NULL, user_id INTEGER NOT NULL, user_name TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER, user_name TEXT NOT NULL, record_id INTEGER, action TEXT NOT NULL, detail TEXT NOT NULL, prev TEXT NOT NULL, hash TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS audit_record ON audit(record_id);
`;
// Regulated records are append-only at database level, not just in the application.
const locked = ['audit', 'signatures', 'moves', 'attachments'].flatMap((t) => ['UPDATE', 'DELETE'].map((op) =>
  `CREATE TRIGGER IF NOT EXISTS ${t}_no_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT, '${t} is append-only'); END;`)).join('\n')
  + `CREATE TRIGGER IF NOT EXISTS records_no_delete BEFORE DELETE ON records BEGIN SELECT RAISE(ABORT, 'records cannot be deleted'); END;`;

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  raw.exec(SCHEMA + locked);
  const cache = new Map();
  const stmt = (sql) => { if (!cache.has(sql)) cache.set(sql, raw.prepare(sql)); return cache.get(sql); };
  let depth = 0;
  return {
    raw,
    all: (sql, ...a) => stmt(sql).all(...a),
    get: (sql, ...a) => stmt(sql).get(...a),
    run: (sql, ...a) => stmt(sql).run(...a),
    tx(fn) {
      if (depth) return fn();
      raw.exec('BEGIN IMMEDIATE'); depth++;
      try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } finally { depth--; }
    },
  };
}
