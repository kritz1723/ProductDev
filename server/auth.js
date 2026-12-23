import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { HttpError } from './util.js';

const N = { N: 16384, r: 8, p: 1 };
export const hashPassword = (pw) => { const s = randomBytes(16); return `${s.toString('hex')}:${scryptSync(pw, s, 64, N).toString('hex')}`; };
const matches = (pw, stored) => { const [s, h] = stored.split(':'); return timingSafeEqual(scryptSync(String(pw), Buffer.from(s, 'hex'), 64, N), Buffer.from(h, 'hex')); };
const DUMMY = hashPassword(randomBytes(12).toString('hex'));
const sha = (t) => createHash('sha256').update(t).digest('hex');
const IDLE = 30 * 60e3, MAX = 12 * 3600e3, LOCK = 15 * 60e3, TRIES = 5;

export function makeAuth(db, audit, rbac) {
  /** roles: level per department; can: letters per function. Both are worked out from the assigned roles on every request. */
  const publicUser = (u) => { if (!u) return u; const ids = JSON.parse(u.roles); return { id: u.id, username: u.username, name: u.name, active: !!u.active, admin: !!u.admin, must_change: !!u.must_change, role_ids: ids, role_names: rbac.names(ids), ...rbac.effective(ids) }; };
  const check = (u, pw, action) => {
    if (u && u.locked_until > Date.now()) throw new HttpError(429, 'Account locked after failed attempts. Try again in 15 minutes.');
    const ok = matches(pw ?? '', u?.pass ?? DUMMY) && !!u?.active;
    if (!u) return false;
    if (ok) { if (u.failed) db.run('UPDATE users SET failed=0, locked_until=0 WHERE id=?', u.id); return true; }
    const failed = u.failed + 1;
    db.tx(() => {
      db.run('UPDATE users SET failed=?, locked_until=? WHERE id=?', failed >= TRIES ? 0 : failed, failed >= TRIES ? Date.now() + LOCK : 0, u.id);
      audit(u, null, action, { failed });
    });
    return false;
  };
  const policy = (pw) => { if (typeof pw !== 'string' || pw.length < 10 || pw.length > 200) throw new HttpError(422, 'Password must have 10 to 200 characters.'); };
  const byId = (id) => db.get('SELECT * FROM users WHERE id=?', id);
  return {
    levels: (id) => rbac.effective(JSON.parse(byId(id).roles)).roles,
    managers: (dept) => db.all('SELECT * FROM users WHERE active=1 ORDER BY id').map(publicUser).filter((u) => u.roles[dept] === 'manager'),
    hasUsers: () => !!db.get('SELECT 1 x FROM users'),
    login(username, password) {
      const u = db.get('SELECT * FROM users WHERE username=?', String(username ?? ''));
      if (!check(u, password, 'login failed')) throw new HttpError(401, 'Wrong user name or password.');
      const token = randomBytes(32).toString('hex'), now = Date.now();
      db.tx(() => { db.run('DELETE FROM sessions WHERE created<? OR seen<?', now - MAX, now - IDLE); db.run('INSERT INTO sessions VALUES(?,?,?,?)', sha(token), u.id, now, now); audit(u, null, 'login', {}); });
      return token;
    },
    session(token) {
      if (!token) return null;
      const s = db.get('SELECT * FROM sessions WHERE token=?', sha(token)), now = Date.now();
      if (!s || now - s.seen > IDLE || now - s.created > MAX) return null;
      if (now - s.seen > 30e3) db.run('UPDATE sessions SET seen=? WHERE token=?', now, s.token);
      const u = byId(s.user_id);
      return u.active ? publicUser(u) : null;
    },
    logout: (token) => { if (token) db.run('DELETE FROM sessions WHERE token=?', sha(token)); },
    /** Re-authentication for an electronic signature. */
    confirm(user, password) { if (!check(byId(user.id), password, 'signature failed')) throw new HttpError(403, 'Password is wrong. Nothing was signed.'); },
    changePassword(user, old, next) {
      this.confirm(user, old); policy(next);
      if (old === next) throw new HttpError(422, 'Choose a different password.');
      db.tx(() => { db.run('UPDATE users SET pass=?, must_change=0 WHERE id=?', hashPassword(next), user.id); db.run('DELETE FROM sessions WHERE user_id=?', user.id); audit(user, null, 'password changed', {}); });
    },
    list: () => db.all('SELECT * FROM users ORDER BY name').map(publicUser),
    create(actor, { username, name, password, admin, role_ids }, mustChange = true) {
      if (!/^[\w.@-]{3,60}$/.test(username ?? '')) throw new HttpError(422, 'User name needs 3 to 60 letters, digits or . _ - @');
      if (!name?.trim()) throw new HttpError(422, 'Name is required.');
      policy(password); const r = rbac.ids(role_ids);
      if (db.get('SELECT 1 x FROM users WHERE username=?', username)) throw new HttpError(409, 'User name is taken. User names are never reused.');
      return db.tx(() => {
        const id = Number(db.run('INSERT INTO users(username,name,pass,admin,roles,must_change) VALUES(?,?,?,?,?,?)', username, name.trim(), hashPassword(password), admin ? 1 : 0, JSON.stringify(r), mustChange ? 1 : 0).lastInsertRowid);
        audit(actor ?? { id, name }, null, 'user created', { username, name, admin: !!admin, roles: rbac.names(r) });
        return publicUser(byId(id));
      });
    },
    update(actor, id, { name, active, admin, role_ids, password }) {
      const u = byId(id); if (!u) throw new HttpError(404, 'User not found.');
      if (password) policy(password);
      const next = { name: name?.trim() || u.name, active: active ?? !!u.active, admin: admin ?? !!u.admin, roles: role_ids ? rbac.ids(role_ids) : JSON.parse(u.roles) };
      const changesAccess = next.admin !== !!u.admin || JSON.stringify([...next.roles].sort()) !== JSON.stringify(JSON.parse(u.roles).sort());
      if (actor.id === id && changesAccess && db.get('SELECT count(*) n FROM users WHERE admin=1 AND active=1').n > 1) throw new HttpError(422, 'Another administrator must change your access.');
      if (u.admin && (!next.admin || !next.active) && db.get('SELECT count(*) n FROM users WHERE admin=1 AND active=1').n < 2) throw new HttpError(422, 'Keep at least one active administrator.');
      db.tx(() => {
        db.run('UPDATE users SET name=?, active=?, admin=?, roles=? WHERE id=?', next.name, +next.active, +next.admin, JSON.stringify(next.roles), id);
        if (password) db.run('UPDATE users SET pass=?, must_change=1, failed=0, locked_until=0 WHERE id=?', hashPassword(password), id);
        if (password || !next.active) db.run('DELETE FROM sessions WHERE user_id=?', id);
        audit(actor, null, 'user changed', { username: u.username, before: { name: u.name, active: !!u.active, admin: !!u.admin, roles: rbac.names(JSON.parse(u.roles)) }, after: { ...next, roles: rbac.names(next.roles) }, password_reset: !!password });
      });
      return publicUser(byId(id));
    },
  };
}
