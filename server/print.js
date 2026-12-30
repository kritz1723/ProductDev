// PDF, Excel, CSV and ZIP output. Every file that leaves the system is written to the audit trail.
import { readFileSync } from 'node:fs';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { TYPES } from './modules/index.js';
import { HttpError } from './util.js';
import * as rep from './reports.js';
import { designFiles } from '../modules/design/print.js';
import { qmsFiles } from '../modules/qms/print.js';
import { prodFiles } from '../modules/production/print.js';
import { qcFiles } from '../modules/qc/print.js';
import { mntFiles } from '../modules/maintenance/print.js';
import { purFiles } from '../modules/purchase/print.js';
import { regFiles } from '../modules/regulatory/print.js';
import { storesFiles } from '../modules/stores/print.js';
import { MissingGlyphs } from '../shared/pdf.js';
import { csv, xlsx, zip } from '../shared/zip.js';
import { recordPdf, recordSheets, registerRows, reportRows, tablePdf } from '../shared/export.js';

const font = (n) => readFileSync(new URL(`fonts/${n}.ttf`, import.meta.url));
let assets; const pdfAssets = () => (assets ??= { regular: font('Inter-Regular'), bold: font('Inter-SemiBold'), deflate: deflateSync });
export const MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8', zip: 'application/zip' };
const safe = (s) => s.replace(/[\x00-\x1f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
const orBrowser = (fn) => { try { return fn(); } catch (x) { if (x instanceof MissingGlyphs) throw new HttpError(422, 'This text uses a script the built-in PDF font does not have.', [x.message, 'Use "Print from the browser" instead, or download it as Excel.']); throw x; } };
const options = (b) => ({ ...(['A4', 'Letter'].includes(b.paper) && { paper: b.paper }), ...(typeof b.landscape === 'boolean' && { landscape: b.landscape }), signatures: b.signatures !== false, links: !!b.links, files: !!b.files, history: !!b.history });

export function makePrinter(e) {
  const ctx = (refs) => ({ refs, users: Object.fromEntries(e.auth.list().map((u) => [u.id, u])), settings: e.settings.get(), stateLabel: (r) => TYPES[r.type].flow.states[r.status].label });
  const need = (format, print, download) => {
    if (!MIME[format]) throw new HttpError(422, 'Unknown file format.');
    if (format === 'pdf' ? !print && !download : !download) throw new HttpError(403, format === 'pdf' ? 'Your role does not allow printing this.' : 'Your role does not allow downloading this data.');
  };
  const api = {
    record(user, id, body = {}) {
      const v = e.view(user, id), r = v.record, t = TYPES[r.type], format = body.format ?? 'pdf', c = ctx(v.refs), at = new Date().toISOString(); need(format, v.canPrint, v.canExport);
      if (format === 'csv') throw new HttpError(422, 'Unknown file format.');
      const copy = c.settings.copies && format !== 'xlsx' ? e.db.get("SELECT count(*) n FROM audit WHERE record_id=? AND action='printed'", r.id).n + 1 : 0;
      const pdf = () => orBrowser(() => recordPdf(pdfAssets(), t, v, c, { ...options(body), by: user.name, at, copy })), book = () => xlsx(recordSheets(t, r, c), { deflate: deflateRawSync });
      const name = safe(`${r.data.code ? `${r.data.code} ` : ''}${r.number} r${r.rev} ${r.title}`); let data;
      if (format === 'pdf') data = pdf(); else if (format === 'xlsx') data = book();
      else { const seen = new Set(), files = v.attachments.map((a) => { let n = `files/${safe(a.name) || a.id}`; if (seen.has(n.toLowerCase())) n = `files/${a.id} ${safe(a.name)}`; seen.add(n.toLowerCase()); return { name: n, data: e.attachment(user, a.id).content }; }); data = zip([{ name: `${name}.pdf`, data: pdf() }, { name: `${name}.xlsx`, data: book() }, ...files], { deflate: deflateRawSync }); }
      e.db.tx(() => e.audit(user, r.id, format === 'xlsx' ? 'downloaded' : 'printed', { format, ...(copy && { copy }) }));
      return { name: `${name}.${format}`, type: MIME[format], data };
    },
    register(user, type, body = {}) {
      if (!Object.hasOwn(TYPES, type)) throw new HttpError(404, 'Unknown record type.');
      const format = body.format ?? 'pdf'; need(format, e.can(user, type, 'P'), e.can(user, type, 'X'));
      const t = TYPES[type], d = e.list(user, { type, status: body.status, q: body.q, limit: 5000 }), c = ctx(d.refs), rows = registerRows(t, d.rows, c, format === 'pdf' ? 'shown' : body.columns);
      if (d.total > d.rows.length) throw new HttpError(422, `This register has ${d.total} matching records. Filter it to 5,000 or fewer.`);
      return this.out(user, format, { title: t.name, note: [t.desc, body.status && `Status: ${t.flow.states[body.status]?.label}`, body.q && `Filter: ${body.q}`].filter(Boolean).join('  ·  '), rows }, body, c, type);
    },
    report(user, name, body = {}) {
      const format = body.format ?? 'pdf', job = /^(trace|risks|file)_(\d+)$/.exec(name); if (job) return design(user, job[1], job[2], format, body);
      const own = /^qms_(documents|capas|audits)$|^(case)_(\d+)$/.exec(name); if (own) return qms(user, own[1] ?? own[2], own[3], format, body);
      const make = /^prod_(orders|yield)$|^(batch)_(\d+)$/.exec(name); if (make) return production(user, make[1] ?? make[2], make[3], format, body);
      const lab = /^qc_(results|capability|instruments)$/.exec(name); if (lab) return qc(user, lab[1], null, format, body);
      const keep = /^mnt_(due|reliability)$|^(equipment)_(\d+)$/.exec(name); if (keep) return maintenance(user, keep[1] ?? keep[2], keep[3], format, body);
      const law = /^reg_(deadlines|licences)$|^reg_(market|dossier)_(\d+)(?:_(in|eu|us))?$/.exec(name); if (law && (law[2] !== 'market' || law[4])) return regulatory(user, law[1] ?? law[2], law[3], law[4], format, body);
      const buy = /^pur_(approved|orders|performance)$|^(supplier)_(\d+)$/.exec(name); if (buy) return purchase(user, buy[1] ?? buy[2], buy[3], format, body);
      const shelf = /^stores_(stock|levels)$|^(item|lot)_(\d+)$/.exec(name); if (shelf) return stores(user, shelf[1] ?? shelf[2], shelf[3], format, body);
      const sees = (...types) => types.every((x) => e.can(user, x, format === 'pdf' ? 'P' : 'X'));
      const source = { clauses: () => rep.clauseMatrix(e, user), skills: () => rep.skillMatrix(e), roles: () => e.rbac.list() }[name]; if (!source) throw new HttpError(404, 'Unknown report.');
      need(format, true, true); if (name === 'skills' && !sees('employee', 'training', 'course') || name === 'clauses' && !sees('document') || name === 'roles' && !user.admin) throw new HttpError(403, 'Your role does not allow this report.');
      return this.out(user, format, reportRows(name, source(), rep.modulesFor(user)), body, ctx({}), name);
    },
    out(user, format, table, body, c, what) {
      const data = format === 'pdf' ? orBrowser(() => tablePdf(pdfAssets(), table, c, { ...options(body), by: user.name, at: new Date().toISOString() })) : format === 'csv' ? Buffer.from(csv(table.rows)) : format === 'xlsx' ? xlsx([{ name: table.title, head: true, filter: true, rows: table.rows }], { deflate: deflateRawSync }) : null;
      if (!data) throw new HttpError(422, 'Unknown file format.');
      e.db.tx(() => e.audit(user, null, format === 'pdf' ? 'printed' : 'downloaded', { register: what, format, rows: table.rows.length - 1 }));
      return { name: `${safe(table.title)} ${new Date().toISOString().slice(0, 10)}.${format}`, type: MIME[format], data };
    },
  };
  /** Every record of a file as PDF, with its attachments and an index. */
  const bundle = (user, r, table, ids, name) => {
    const c = ctx({}), at = new Date().toISOString(), files = [], left = [], o = { ...options({}), by: user.name, at };
    for (const x of ids) {
      const y = e.get(x), dir = safe(TYPES[y.type].name); if (!e.can(user, y.type, 'X')) { left.push(y.number); continue; }
      const v = e.view(user, x); files.push({ name: `${dir}/${safe(`${y.number} r${y.rev} ${y.title}`).slice(0, 90)}.pdf`, data: orBrowser(() => recordPdf(pdfAssets(), TYPES[y.type], v, ctx(v.refs), o)) });
      for (const a of v.attachments) files.push({ name: `${dir}/${y.number} files/${a.id} ${safe(a.name)}`, data: e.attachment(user, a.id).content });
    }
    if (left.length) table.note += ` Not in this file because your role cannot export them: ${left.join(', ')}.`;
    files.unshift({ name: 'Index.pdf', data: orBrowser(() => tablePdf(pdfAssets(), table, c, { ...o, landscape: true })) }, { name: 'Index.xlsx', data: xlsx([{ name: 'Index', head: true, filter: true, rows: table.rows }], { deflate: deflateRawSync }) });
    const data = zip(files, { deflate: deflateRawSync }); e.db.tx(() => e.audit(user, r.id, 'downloaded', { format: 'zip', files: files.length, ...(left.length && { left }) }));
    return { name: `${safe(name)} ${at.slice(0, 10)}.zip`, type: MIME.zip, data };
  };
  const kit = { ctx, need, bundle, out: api.out, options, safe, orBrowser, pdfAssets, MIME }, design = designFiles(e, kit), qms = qmsFiles(e, kit), production = prodFiles(e, kit), qc = qcFiles(e, kit), maintenance = mntFiles(e, kit), purchase = purFiles(e, kit), stores = storesFiles(e, kit), regulatory = regFiles(e, kit);
  return api;
}
