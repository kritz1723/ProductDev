import { createHash } from 'node:crypto';
import { openDb } from './db.js';
import { makeAuth } from './auth.js';
import { makeRbac } from './rbac.js';
import { makeSettings } from './settings.js';
import { checkBlocks } from '../shared/sheet.js';
import { TYPES } from './modules/index.js';
import { HttpError, today, round, empty } from './util.js';
import { guards, effects, derive, tools } from './rules.js';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const level = { member: 1, manager: 2 };

export function createEngine(path) {
  const db = openDb(path);
  const now = () => new Date().toISOString();

  function audit(user, recordId, action, detail) {
    const prev = db.get('SELECT hash FROM audit ORDER BY id DESC LIMIT 1')?.hash ?? '';
    const row = [now(), user?.id ?? null, user?.name ?? 'system', recordId ?? null, action, JSON.stringify(detail)];
    db.run('INSERT INTO audit(at,user_id,user_name,record_id,action,detail,prev,hash) VALUES(?,?,?,?,?,?,?,?)', ...row, prev, sha(JSON.stringify([...row, prev])));
  }
  function verifyAudit() {
    let prev = '', n = 0;
    for (const r of db.raw.prepare('SELECT * FROM audit ORDER BY id').iterate()) {
      if (r.prev !== prev || r.hash !== sha(JSON.stringify([r.at, r.user_id, r.user_name, r.record_id, r.action, r.detail, r.prev]))) return { ok: false, entries: n, brokenAt: r.id };
      prev = r.hash; n++;
    }
    return { ok: true, entries: n, head: prev };
  }
  const rbac = makeRbac(db, audit), settings = makeSettings(db, audit), auth = makeAuth(db, audit, rbac);

  /* ---------- reading ---------- */
  const hydrate = (r) => r && { ...r, data: JSON.parse(r.data) };
  const get = (id) => hydrate(db.get('SELECT * FROM records WHERE id=?', Number(id)));
  const all = (type, status) => (status ? db.all('SELECT * FROM records WHERE type=? AND status=? ORDER BY id', type, status) : db.all('SELECT * FROM records WHERE type=? ORDER BY id', type)).map(hydrate);
  /** Records of a type that point at `id`, optionally through one field. */
  const pointing = (id, type, field) => db.all('SELECT DISTINCT r.* FROM refs f JOIN records r ON r.id=f.from_id WHERE f.to_id=? AND r.type=? AND (? IS NULL OR f.field=?) ORDER BY r.id', id, type, field ?? null, field ?? null).map(hydrate);
  /** What a work order holds of each item: issued less returned. */
  const issued = (wo) => db.all("SELECT json_extract(r.data,'$.item') item, -sum(m.qty) q FROM moves m JOIN records r ON r.id=m.lot_id WHERE m.parent_id=? AND m.kind IN ('issue','return to stock') GROUP BY 1", wo).map((x) => ({ item: x.item, qty: round(x.q) }));
  /** Movements of a lot, oldest first. */
  const moves = (lot) => db.all('SELECT id,qty,kind,ref_id,parent_id,at FROM moves WHERE lot_id=? ORDER BY id', lot);
  /** Effective revision with the same number, if there is one. */
  const current = (id) => { const r = get(id); return r && hydrate(db.get("SELECT * FROM records WHERE number=? AND status IN ('approved','active') ORDER BY rev DESC LIMIT 1", r.number)); };
  const kindOf = (r) => TYPES[r.type].flow.states[r.status].kind;

  /* ---------- permission ---------- */
  const has = (u, dept, lvl) => level[u.roles[dept]] >= level[lvl];
  /** a: V view, C create, E edit, A approve, X export, P print */
  const can = (u, type, a) => !!u.can[type]?.includes(a);
  const canRead = (u, type) => can(u, type, 'V');
  const isStaff = (u, t) => can(u, t.id, 'E') || (t.also || []).some((d) => (d === '*' ? Object.values(u.roles).includes('manager') : has(u, d, 'member')));
  const isAssigned = (u, rec) => ['owner', 'lead'].some((f) => TYPES[rec.type].fields[f]?.type === 'user' && rec.data[f] === u.id)
    || (rec.type === 'training' && get(rec.data.employee)?.data.user === u.id);
  /** People always see what they raised or own, even without rights to the register. */
  const canReadRec = (u, rec) => canRead(u, rec.type) || (!TYPES[rec.type].restricted && (rec.created_by === u.id || isAssigned(u, rec)));
  const canCreate = (u, type) => { const t = TYPES[type]; return !t.system && (can(u, type, 'C') || (canRead(u, type) && isStaff(u, t)) || (!!t.open && u.caps.includes('raise'))); };
  const canEdit = (u, rec) => {
    const t = TYPES[rec.type];
    return !t.system && canReadRec(u, rec) && (isStaff(u, t) || isAssigned(u, rec) || (t.open && rec.created_by === u.id && rec.status === t.flow.initial));
  };
  const allowed = (u, rec, x) => canReadRec(u, rec) && x.by.some((rule) => {
    if (rule === 'member') return isStaff(u, TYPES[rec.type]) || isAssigned(u, rec) || (!x.strict && TYPES[rec.type].open && rec.created_by === u.id);
    if (rule === 'manager') return can(u, rec.type, 'A');
    const [d, l] = rule.split(':');
    return d === '*' ? Object.values(u.roles).some((v) => level[v] >= level[l]) : has(u, d, l);
  });
  /** Someone who wrote this revision may not approve it. */
  const isAuthor = (u, rec) => !!db.get("SELECT 1 x FROM audit WHERE record_id=? AND user_id=? AND action IN ('created','edited','revised') LIMIT 1", rec.id, u.id);
  const actionsFor = (u, rec) => TYPES[rec.type].flow.transitions.filter((x) => x.from.includes(rec.status) && allowed(u, rec, x))
    .map((x) => ({ action: x.action, label: x.label, sign: x.sign, comment: !!x.comment, blocked: x.independent && isAuthor(u, rec) ? 'Someone who did not write this record must sign it.' : null }));

  /* ---------- validation ---------- */
  function cleanValue(f, v, path, problems, old, user) {
    if (empty(v)) return undefined;
    const bad = (m) => { problems.push(`${path}: ${m}`); };
    switch (f.type) {
      case 'text': case 'area': { const s = String(v).trim(); if (s.length > (f.type === 'text' ? 500 : 100000)) return bad('is too long'); return s || undefined; }
      case 'number': { const n = Number(v); if (!Number.isFinite(n)) return bad('must be a number'); if (f.min !== undefined && n < f.min) return bad(`must be at least ${f.min}`); if (f.max !== undefined && n > f.max) return bad(`must be at most ${f.max}`); if (f.int && !Number.isInteger(n)) return bad('must be a whole number'); return n; }
      case 'date': { const d = new Date(`${v}T00:00:00Z`); if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(d) || d.toISOString().slice(0, 10) !== v) return bad('must be a valid date'); return v; }
      case 'check': return !!v;
      case 'select': case 'multi': {
        const opts = f.options.map((o) => o.value ?? o), list = [].concat(v);
        if ((f.type === 'select' && list.length > 1) || list.some((x) => !opts.includes(x))) return bad('is not one of the choices');
        return f.type === 'multi' ? [...new Set(list)] : v;
      }
      case 'blocks': { const c = checkBlocks(v); c.problems.forEach(bad); return c.blocks.length ? c.blocks : undefined; }
      case 'user': { const n = Number(v); if (n !== old && !db.get('SELECT 1 x FROM users WHERE id=? AND active=1', n)) return bad('unknown or inactive user'); return n; }
      case 'ref': {
        const ids = [...new Set([].concat(v).map(Number))]; if (!f.many && ids.length > 1) return bad('takes one record');
        const was = [].concat(old ?? []);
        for (const id of ids) {
          const r = Number.isInteger(id) && get(id);
          if (!r || (f.target !== '*' && ![].concat(f.target).includes(r.type)) || (user && !canReadRec(user, r) && !was.includes(id))) return bad('record not found');
          if (f.states && !was.includes(id) && !f.states.includes(r.status)) return bad(`${r.number} is ${TYPES[r.type].flow.states[r.status].label.toLowerCase()} and cannot be used here`);
        }
        return f.many ? ids : ids[0];
      }
      case 'table': {
        if (!Array.isArray(v) || v.length > 2000) return bad('must be a list of rows');
        const oldRows = Array.isArray(old) ? old : [];
        return v.map((row, i) => {
          const out = {};
          for (const c of f.cols) {
            // A reference already used anywhere in this table stays valid even if its status changed since.
            const known = c.type === 'ref' ? oldRows.map((r) => r[c.key]).filter(Boolean) : oldRows[i]?.[c.key];
            const x = cleanValue(c, row?.[c.key], `${f.label} row ${i + 1}, ${c.label}`, problems, known, user);
            if (x !== undefined) out[c.key] = x; else if (c.req && empty(row?.[c.key])) problems.push(`${f.label} row ${i + 1}: ${c.label} is required`);
          }
          return out;
        });
      }
    }
  }
  const editable = (t, status, f) => { const e = t.flow.states[status].edit; return !f.sys && (e === '*' || e.includes(f.section)); };

  function clean(t, status, input, old, user) {
    const problems = [], data = { ...old };
    for (const k of Object.keys(input)) if (!t.fields[k]) problems.push(`Unknown field ${k}`);
    for (const f of Object.values(t.fields)) {
      if (!(f.key in input)) continue;
      if (user && !editable(t, status, f)) { if (JSON.stringify(input[f.key] ?? null) !== JSON.stringify(old[f.key] ?? null)) problems.push(`${f.label} cannot be changed in this status`); continue; }
      const v = cleanValue(f, input[f.key], f.label, problems, old[f.key], user);
      if (v === undefined) delete data[f.key]; else data[f.key] = v;
    }
    if (user) for (const f of Object.values(t.fields)) {
      if (f.req && editable(t, status, f) && empty(data[f.key]) && !problems.some((p) => p.startsWith(f.label))) problems.push(`${f.label} is required`);
    }
    if (problems.length) throw new HttpError(422, 'Please correct the record.', problems);
    return data;
  }
  function checkUnique(t, data, number) {
    for (const f of Object.values(t.fields)) if (f.unique && data[f.key] && db.get(`SELECT 1 x FROM records WHERE type=? AND number<>? AND status NOT IN ('void','cancelled') AND lower(json_extract(data,'$.' || ?))=lower(?)`, t.id, number, f.key, String(data[f.key])))
      throw new HttpError(422, 'Please correct the record.', [`${f.label} "${data[f.key]}" is already used`]);
  }

  /* ---------- writing ---------- */
  const titleOf = (t, data) => t.titleT.replace(/\{(\w+)\}/g, (_, k) => {
    const f = t.fields[k], v = data[k]; if (empty(v)) return '';
    if (f.type === 'ref') return [].concat(v).map((id) => { const r = get(id); return ['lot', 'work_order'].includes(r.type) ? r.data.lot_no : r.title; }).join(', ');
    if (f.options) return f.options.find((o) => o.value === v)?.label ?? v;
    return v;
  }).trim().slice(0, 300) || t.name;

  function indexRefs(t, id, data) {
    db.run('DELETE FROM refs WHERE from_id=?', id);
    const put = (field, v) => { for (const to of [].concat(v ?? [])) db.run('INSERT INTO refs VALUES(?,?,?)', id, field, to); };
    for (const f of Object.values(t.fields)) {
      if (f.type === 'ref') put(f.key, data[f.key]);
      if (f.type === 'table') for (const c of f.cols.filter((x) => x.type === 'ref')) for (const row of data[f.key] ?? []) put(`${f.key}.${c.key}`, row[c.key]);
    }
  }
  function insert(ctx, t, data, { action, status, number, rev = 1, supersedes = null, note }) {
    derive[t.id]?.(data, ctx);
    if (!number) {
      db.run('INSERT INTO counters VALUES(?,1) ON CONFLICT(prefix) DO UPDATE SET n=n+1', t.prefix);
      number = `${t.prefix}-${String(db.get('SELECT n FROM counters WHERE prefix=?', t.prefix).n).padStart(4, '0')}`;
    }
    checkUnique(t, data, number);
    const at = now(), u = ctx.user.id;
    const id = Number(db.run('INSERT INTO records(type,number,rev,title,status,data,created_by,created_at,updated_by,updated_at,supersedes) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      t.id, number, rev, titleOf(t, data), status, JSON.stringify(data), u, at, u, at, supersedes).lastInsertRowid);
    indexRefs(t, id, data);
    audit(ctx.user, id, action, { status, data, ...(note && { note }) });
    return get(id);
  }
  function save(ctx, rec, data, action, extra = {}) {
    const t = TYPES[rec.type]; derive[t.id]?.(data, ctx, rec); checkUnique(t, data, rec.number);
    const changes = {};
    for (const k of new Set([...Object.keys(rec.data), ...Object.keys(data)])) if (JSON.stringify(rec.data[k]) !== JSON.stringify(data[k])) changes[k] = [rec.data[k] ?? null, data[k] ?? null];
    if (!Object.keys(changes).length) return rec;
    db.run('UPDATE records SET data=?, title=?, updated_by=?, updated_at=?, version=version+1 WHERE id=?', JSON.stringify(data), titleOf(t, data), ctx.user.id, now(), rec.id);
    indexRefs(t, rec.id, data);
    audit(ctx.user, rec.id, action, { changes, ...extra });
    return get(rec.id);
  }

  /** Helpers handed to cross-department rules. Changes made here are system consequences and audited as such. */
  const makeCtx = (user) => {
    const ctx = {
      user, db, settings: settings.get(), deptsOf: (id) => auth.levels(id), managersOf: (dept) => auth.managers(dept), get, all, pointing, current, issued, moves, kindOf, has: (d, l) => has(user, d, l), today: today(),
      create: (type, data, { status, note } = {}) => insert(ctx, TYPES[type], clean(TYPES[type], TYPES[type].flow.initial, data, {}, null), { action: 'created automatically', status: status ?? TYPES[type].flow.initial, note }),
      patch: (id, data, note) => { const r = get(id); return save(ctx, r, clean(TYPES[r.type], r.status, data, r.data, null), 'updated automatically', { note }); },
      setStatus(id, status, note) {
        const r = get(id); if (r.status === status) return r;
        db.run('UPDATE records SET status=?, updated_at=?, updated_by=?, version=version+1 WHERE id=?', status, now(), user.id, id);
        audit(user, id, 'status changed automatically', { from: r.status, to: status, note }); return get(id);
      },
      /** parent: the work order that consumed or made the lot, or the dispatch; it drives genealogy. */
      move(lotId, qty, kind, refId, parentId = null) {
        const lot = get(lotId), next = round((lot.data.qty ?? 0) + qty);
        if (next < 0) throw new HttpError(422, 'Not enough stock.', [`Lot ${lot.data.lot_no} has only ${lot.data.qty ?? 0} on hand`]);
        db.run('INSERT INTO moves(lot_id,qty,kind,ref_id,parent_id,user_id,at) VALUES(?,?,?,?,?,?,?)', lotId, round(qty), kind, refId, parentId, user.id, now());
        db.run('UPDATE records SET data=json_set(data,\'$.qty\',?), updated_at=?, version=version+1 WHERE id=?', next, now(), lotId);
        audit(user, lotId, 'stock movement', { qty, kind, balance: next, by: get(refId).number });
      },
    };
    return ctx;
  };

  const mustRead = (user, id) => { const r = get(id); if (!r || !canReadRec(user, r)) throw new HttpError(404, 'Record not found.'); return r; };
  const typeOf = (id) => { if (!Object.hasOwn(TYPES, id)) throw new HttpError(404, 'Unknown record type.'); return TYPES[id]; };
  const checkVersion = (r, v) => { if (v !== undefined && Number(v) !== r.version) throw new HttpError(409, 'Someone else changed this record. Reload it and try again.'); };

  function create(user, type, input) {
    const t = typeOf(type);
    if (!canCreate(user, type)) throw new HttpError(403, `You cannot create this record. It belongs to ${t.dept}.`);
    return db.tx(() => insert(makeCtx(user), t, clean(t, t.flow.initial, input, {}, user), { action: 'created', status: t.flow.initial }));
  }
  function update(user, id, input, version) {
    return db.tx(() => {
      const r = mustRead(user, id); if (!canEdit(user, r)) throw new HttpError(403, 'You cannot edit this record.');
      checkVersion(r, version);
      return save(makeCtx(user), r, clean(TYPES[r.type], r.status, input, r.data, user), 'edited');
    });
  }
  function transition(user, id, action, { password, comment, version } = {}) {
    const t = TYPES[mustRead(user, id).type], x = t.flow.transitions.find((y) => y.action === action);
    if (!x) throw new HttpError(404, 'Unknown action.');
    const pre = get(id);
    if (!x.from.includes(pre.status)) throw new HttpError(409, `"${x.label}" is not possible from status ${t.flow.states[pre.status].label}.`);
    if (!allowed(user, pre, x)) throw new HttpError(403, 'Your role does not allow this action.');
    // Outside the transaction so failed attempts are counted even though nothing else is saved.
    if (x.sign) auth.confirm(user, password);
    return db.tx(() => {
      const r = get(id), ctx = makeCtx(user), problems = [];
      checkVersion(r, version);
      if (!x.from.includes(r.status)) throw new HttpError(409, 'Status changed meanwhile. Reload the record.');
      if (x.independent && isAuthor(user, r)) problems.push('Someone who did not write this record must sign it');
      if (x.notOwner && r.data.owner === user.id) problems.push('The owner cannot verify their own work');
      if (x.comment && !comment?.trim()) problems.push('A reason is required');
      const optionalExit = ['void', 'cancel', 'return', 'revise', 'obsolete', 'deactivate'].includes(action);
      for (const f of Object.values(t.fields)) if ((f.req && !optionalExit || x.needs.includes(f.key)) && empty(r.data[f.key])) problems.push(`${f.label} is required`);
      if (!problems.length) guards[`${t.id}.${action}`]?.(ctx, r, (m) => problems.push(m));
      if (problems.length) throw new HttpError(422, `Cannot ${x.label.toLowerCase()} yet.`, [...new Set(problems)]);
      if (x.sign) db.run('INSERT INTO signatures(record_id,meaning,from_status,to_status,user_id,user_name,at,comment,content_hash) VALUES(?,?,?,?,?,?,?,?,?)',
        r.id, x.sign, r.status, x.to, user.id, user.name, now(), comment?.trim() || null, sha(JSON.stringify([r.type, r.number, r.rev, r.data])));
      if (x.revise) {
        if (db.get("SELECT 1 x FROM records WHERE number=? AND rev>?", r.number, r.rev)) { const n = db.get("SELECT max(rev) rev FROM records WHERE number=? AND status<>'void'", r.number).rev; if (n > r.rev) throw new HttpError(409, `Revision ${n} already exists.`); }
        const rev = db.get('SELECT max(rev) rev FROM records WHERE number=?', r.number).rev + 1;
        const data = { ...r.data }; if (t.fields.change_summary) data.change_summary = comment.trim();
        return insert(ctx, t, data, { action: 'revised', status: t.flow.initial, number: r.number, rev, supersedes: r.id, note: comment.trim() });
      }
      db.run('UPDATE records SET status=?, updated_by=?, updated_at=?, version=version+1 WHERE id=?', x.to, user.id, now(), id);
      audit(user, id, x.label, { from: r.status, to: x.to, signed: x.sign, comment: comment?.trim() });
      if (action === 'approve' && r.supersedes) ctx.setStatus(r.supersedes, 'superseded', `Replaced by revision ${r.rev}`);
      effects[`${t.id}.${action}`]?.(ctx, get(id), comment?.trim());
      return get(id);
    });
  }
  function runTool(user, id, tool) {
    return db.tx(() => {
      const r = mustRead(user, id), t = TYPES[r.type];
      if (!t.tools?.some((x) => x.id === tool)) throw new HttpError(404, 'Unknown tool.');
      if (!canEdit(user, r)) throw new HttpError(403, 'You cannot edit this record.');
      const ctx = makeCtx(user), patch = tools[`${t.id}.${tool}`](ctx, r);
      return save(ctx, r, clean(t, r.status, patch, r.data, user), 'edited', { note: `Filled by tool: ${t.tools.find((x) => x.id === tool).label}` });
    });
  }

  /* ---------- presentation ---------- */
  const brief = (user, r) => (canReadRec(user, r) ? { id: r.id, type: r.type, number: r.number, rev: r.rev, title: r.title, status: r.status } : { id: r.id, type: r.type, number: r.number, rev: r.rev, title: 'Restricted', status: r.status });
  function lookups(user, recs) {
    const out = {};
    for (const { id: from } of recs) for (const { to_id } of db.all('SELECT DISTINCT to_id FROM refs WHERE from_id=?', from)) out[to_id] ??= brief(user, get(to_id));
    return out;
  }
  function list(user, { type, status, q, limit = 100, offset = 0, states }) {
    typeOf(type); const own = !canRead(user, type); if (own && !canCreate(user, type)) throw new HttpError(403, 'This register is restricted.');
    const where = ['type=?'], args = [type]; if (own) { where.push('created_by=?'); args.push(user.id); }
    const want = states ? String(states).split(',') : status ? [status] : [];
    if (want.length) { where.push(`status IN (${want.map(() => '?').join(',')})`); args.push(...want); }
    if (q) { where.push("(number LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\')"); const like = `%${String(q).replace(/[\\%_]/g, '\\$&')}%`; args.push(like, like); }
    const n = Math.min(Math.max(parseInt(limit) || 100, 1), 5000), o = Math.max(parseInt(offset) || 0, 0);
    const rows = db.raw.prepare(`SELECT * FROM records WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, n, o).map(hydrate);
    const total = db.raw.prepare(`SELECT count(*) n FROM records WHERE ${where.join(' AND ')}`).get(...args).n;
    const counts = Object.fromEntries(db.all('SELECT status, count(*) n FROM records WHERE type=? AND (?=0 OR created_by=?) GROUP BY status', type, +own, user.id).map((r) => [r.status, r.n]));
    return { rows, total, counts, refs: lookups(user, rows), canCreate: canCreate(user, type), own };
  }
  function view(user, id) {
    const r = mustRead(user, id), t = TYPES[r.type], st = t.flow.states[r.status];
    const incoming = db.all('SELECT DISTINCT r.* FROM refs f JOIN records r ON r.id=f.from_id WHERE f.to_id=? ORDER BY r.id DESC LIMIT 500', r.id).filter((x) => canReadRec(user, x));
    return {
      canExport: can(user, r.type, 'X'), canPrint: can(user, r.type, 'P'),
      record: r, refs: lookups(user, [r]), actions: actionsFor(user, r),
      editable: canEdit(user, r) ? (st.edit === '*' ? Object.keys(t.sections) : st.edit) : [],
      linked: incoming.map((x) => brief(user, x)),
      revisions: db.all('SELECT * FROM records WHERE number=? ORDER BY rev DESC', r.number).map((x) => brief(user, x)),
      signatures: db.all('SELECT id,meaning,from_status,to_status,user_name,at,comment,content_hash FROM signatures WHERE record_id=? ORDER BY id', r.id),
      attachments: db.all('SELECT id,name,size,sha256,user_name,at FROM attachments WHERE record_id=? ORDER BY id', r.id),
      audit: db.all('SELECT id,at,user_name,action,detail FROM audit WHERE record_id=? ORDER BY id DESC LIMIT 300', r.id).map((a) => ({ ...a, detail: JSON.parse(a.detail) })),
      createdBy: db.get('SELECT name FROM users WHERE id=?', r.created_by).name,
    };
  }
  function search(user, q) {
    if (!q || q.length < 2) return [];
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    return db.all("SELECT * FROM records WHERE number LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT 200", like, like).map(hydrate).filter((r) => canReadRec(user, r)).slice(0, 25).map((r) => brief(user, r));
  }
  function attach(user, id, name, content) {
    const r = mustRead(user, id), st = TYPES[r.type].flow.states[r.status];
    if (!canEdit(user, r) || !st.edit.length) throw new HttpError(403, 'Files can be added only while the record is editable.');
    if (!content.length) throw new HttpError(422, 'The file is empty.');
    const clean = String(name).replace(/[\x00-\x1f/\\]/g, '_').slice(0, 200) || 'file', hash = createHash('sha256').update(content).digest('hex');
    db.tx(() => {
      db.run('INSERT INTO attachments(record_id,name,size,sha256,content,user_id,user_name,at) VALUES(?,?,?,?,?,?,?,?)', r.id, clean, content.length, hash, content, user.id, user.name, now());
      audit(user, r.id, 'file attached', { name: clean, sha256: hash });
    });
  }
  function attachment(user, id) { const a = db.get('SELECT * FROM attachments WHERE id=?', Number(id)); if (!a) throw new HttpError(404, 'File not found.'); mustRead(user, a.record_id); return a; }

  return { db, rbac, settings, can, canReadRec, now, auth, audit, verifyAudit, get, all, pointing, current, issued, moves, kindOf, has, canRead, canCreate, allowed, isAuthor, isAssigned, create, update, transition, runTool, list, view, search, attach, attachment, brief, mustRead, makeCtx };
}
