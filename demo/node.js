// Browser stand-ins for the few parts of Node.js that the server uses. The build points every "node:" import here,
// so the demo runs the same engine, rules and signatures as the installed system.
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (x, enc) => { const b = typeof x !== 'string' ? new Uint8Array(x) : enc === 'hex' ? Uint8Array.from(x.match(/../g) ?? [], (h) => parseInt(h, 16)) : new TextEncoder().encode(x); return Object.defineProperty(b, 'toString', { value: (e) => (e === 'hex' ? hex(b) : new TextDecoder().decode(b)), configurable: true }); };
globalThis.Buffer ??= { from: bytes }; globalThis.process ??= { argv: [''], env: {} };

/* ---------- SHA-256, synchronous because the engine works inside one database transaction ---------- */
const K = [], H0 = []; for (let n = 2; K.length < 64; n++) { let prime = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { prime = false; break; } if (!prime) continue; const frac = (x) => ((x - Math.floor(x)) * 2 ** 32) | 0; if (H0.length < 8) H0.push(frac(Math.sqrt(n))); K.push(frac(Math.cbrt(n))); }
function sha256(msg) {
  const len = msg.length, m = new Uint8Array(((len + 72) >> 6) << 6), v = new DataView(m.buffer), h = H0.slice(), w = new Int32Array(64); m.set(msg); m[len] = 128; v.setUint32(m.length - 8, Math.floor(len / 2 ** 29)); v.setUint32(m.length - 4, (len << 3) >>> 0);
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < m.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) | 0; }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) { const t = (k + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, u = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; k = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0; }
    [a, b, c, d, e, f, g, k].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer); h.forEach((x, i) => ov.setInt32(i * 4, x)); return bytes(out);
}
export const createHash = () => { let all = new Uint8Array(); return { update(x) { const b = bytes(x), n = new Uint8Array(all.length + b.length); n.set(all); n.set(b, all.length); all = n; return this; }, digest: (enc) => (enc === 'hex' ? hex(sha256(all)) : sha256(all)) }; };
export const randomBytes = (n) => bytes(crypto.getRandomValues(new Uint8Array(n)));
/** Not scrypt. The demo password is printed on the screen, so a slow hash would protect nothing here. */
export const scryptSync = (pw, salt, n) => { const out = new Uint8Array(n); for (let i = 0; i * 32 < n; i++) out.set(sha256(bytes(`${i}:${hex(salt)}:${pw}`)).slice(0, n - i * 32), i * 32); return bytes(out); };
export const timingSafeEqual = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/* ---------- files ---------- */
export const files = {};
export const readFileSync = (u) => files[String(u).split('/').pop()];
export const mkdirSync = () => {}, rmSync = () => {}, dirname = () => '', pathToFileURL = () => ({ href: '' });
// Files are stored without compression in the browser: the writers accept that.
export const deflateSync = undefined, deflateRawSync = undefined;

/* ---------- node:sqlite on top of sql.js ---------- */
let SQL, load = null, turn = 0;
/** The next database that is opened starts from these bytes. */
export const useSql = (sql, content) => { SQL = sql; load = content ?? null; };
export class DatabaseSync {
  constructor() { this.db = new SQL.Database(load); load = null; }
  exec(sql) { this.db.run(sql); }
  prepare(sql) {
    let s, at; const go = (args, each) => { if (at !== turn) { s = this.db.prepare(sql); at = turn; } try { s.bind(args); while (s.step()) if (each(s.getAsObject()) === false) break; } finally { s.reset(); } }, last = () => this.db.exec('SELECT last_insert_rowid()')[0].values[0][0];
    return { all: (...a) => { const out = []; go(a, (r) => { out.push(r); }); return out; }, get: (...a) => { let out; go(a, (r) => { out = r; return false; }); return out; }, run: (...a) => { go(a, () => {}); return { changes: this.db.getRowsModified(), get lastInsertRowid() { return last(); } }; }, iterate(...a) { return this.all(...a); } };
  }
  /** Copies the database. sql.js closes and opens it again for this, so prepared statements are renewed. */
  bytes() { const b = this.db.export(); turn++; this.db.run('PRAGMA foreign_keys=ON'); return b; }
}
