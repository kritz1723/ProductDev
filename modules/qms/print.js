// QMS: master document list, CAPA status, audit cover, and the complete file of one case.
import { deflateRawSync } from 'node:zlib';
import { CLAUSES } from '../../server/clauses.js';
import { MODULES, TYPES } from '../../server/modules/index.js';
import { HttpError, today } from '../../server/util.js';
import { recordPdf, tablePdf } from '../../shared/export.js';
import { xlsx, zip } from '../../shared/zip.js';
import { caseRecords, qmsReport } from './logic.js';

const MAIN = { documents: 'document', capas: 'capa', audits: 'audit' }, CASES = ['nc', 'complaint', 'capa', 'audit'];
export function qmsFiles(e, { ctx, need, out, options, safe, orBrowser, pdfAssets, MIME }) {
  return (user, kind, id, format, body) => {
    const c = ctx({}), r = kind === 'case' ? e.mustRead(user, id) : null; if (r && !CASES.includes(r.type)) throw new HttpError(404, 'Unknown report.');
    const main = r?.type ?? MAIN[kind]; need(format, e.can(user, main, 'P'), e.can(user, main, 'X'));
    const table = qmsReport(kind, e, { today: today(), clauses: CLAUSES, since: (x) => e.db.get("SELECT max(at) at FROM signatures WHERE record_id=? AND to_status='approved'", x.id)?.at, state: c.stateLabel, dept: (k) => MODULES.find((m) => m.key === k)?.name ?? '', user: (x) => c.users[x]?.name ?? '', typeName: (t) => TYPES[t].name, ref: (x) => e.brief(user, e.get(x)) }, r?.id);
    if (format !== 'zip') return out(user, format, table, body, c, r ? `case of ${r.number}` : kind);
    if (!r) throw new HttpError(422, 'Unknown file format.');
    const at = new Date().toISOString(), files = [], left = [], o = { ...options({}), by: user.name, at };
    for (const x of caseRecords(e, r.id)) {
      const y = e.get(x), dir = safe(TYPES[y.type].name); if (!e.can(user, y.type, 'X')) { left.push(y.number); continue; }
      const v = e.view(user, x); files.push({ name: `${dir}/${safe(`${y.number} r${y.rev} ${y.title}`).slice(0, 90)}.pdf`, data: orBrowser(() => recordPdf(pdfAssets(), TYPES[y.type], v, ctx(v.refs), o)) });
      for (const a of v.attachments) files.push({ name: `${dir}/${y.number} files/${a.id} ${safe(a.name)}`, data: e.attachment(user, a.id).content });
    }
    if (left.length) table.note += ` Not in this file because your role cannot export them: ${left.join(', ')}.`;
    files.unshift({ name: 'Index.pdf', data: orBrowser(() => tablePdf(pdfAssets(), table, c, { ...o, landscape: true })) }, { name: 'Index.xlsx', data: xlsx([{ name: 'Index', head: true, filter: true, rows: table.rows }], { deflate: deflateRawSync }) });
    const data = zip(files, { deflate: deflateRawSync }); e.db.tx(() => e.audit(user, r.id, 'downloaded', { format, files: files.length, ...(left.length && { left }) }));
    return { name: `${safe(`${r.number} case file ${r.title}`)} ${at.slice(0, 10)}.zip`, type: MIME.zip, data };
  };
}
