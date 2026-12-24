// Design and Development: printable matrices and the complete design file.
import { deflateRawSync } from 'node:zlib';
import { TYPES } from '../../server/modules/index.js';
import { HttpError } from '../../server/util.js';
import { recordPdf, tablePdf } from '../../shared/export.js';
import { xlsx, zip } from '../../shared/zip.js';
import { FILE, designReport, projectView } from './logic.js';

export function designFiles(e, { ctx, need, out, options, safe, orBrowser, pdfAssets, MIME }) {
  /** Trace matrix, risk register or index of one design project; the index as ZIP is the whole design file. */
  return (user, kind, id, format, body) => {
    const p = e.mustRead(user, id); if (p.type !== 'design_project') throw new HttpError(404, 'Unknown report.');
    const main = { trace: 'design_input', risks: 'risk', file: 'design_project' }[kind], c = ctx({}), d = projectView(e, p, new Date().toISOString().slice(0, 10)); need(format, e.can(user, 'design_project', 'P') && e.can(user, main, 'P'), e.can(user, 'design_project', 'X') && e.can(user, main, 'X'));
    const table = designReport(kind, p, d, { ref: (x) => e.brief(user, e.get(x)), state: c.stateLabel, typeName: (t) => TYPES[t].name, data: (x) => (e.canRead(user, e.get(x).type) ? e.get(x).data : null) });
    if (format !== 'zip') return out(user, format, table, body, c, `${kind} of ${p.number}`);
    if (kind !== 'file') throw new HttpError(422, 'Unknown file format.');
    const at = new Date().toISOString(), files = [], left = [], o = { ...options({}), by: user.name, at };
    for (const [type, ids] of [['design_project', [p.id]], ...FILE.map(([t, k]) => [t, d[k]])]) for (const x of ids) {
      const r = e.get(x), dir = safe(TYPES[type].name); if (!e.can(user, type, 'X')) { left.push(r.number); continue; }
      const v = e.view(user, x); files.push({ name: `${dir}/${safe(`${r.number} r${r.rev} ${r.title}`).slice(0, 90)}.pdf`, data: orBrowser(() => recordPdf(pdfAssets(), TYPES[type], v, ctx(v.refs), o)) });
      for (const a of v.attachments) files.push({ name: `${dir}/${r.number} files/${a.id} ${safe(a.name)}`, data: e.attachment(user, a.id).content });
    }
    const book = ['file', 'trace', ...(e.can(user, 'risk', 'X') ? ['risks'] : [])].map((k) => designReport(k, p, d, { ref: (x) => e.brief(user, e.get(x)), state: c.stateLabel, typeName: (t) => TYPES[t].name, data: (x) => (e.canRead(user, e.get(x).type) ? e.get(x).data : null) }));
    if (left.length) table.note += ` Not in this file because your role cannot export them: ${left.join(', ')}.`;
    files.unshift({ name: 'Index.pdf', data: orBrowser(() => tablePdf(pdfAssets(), table, c, { ...o, landscape: true })) }, { name: 'Matrices.xlsx', data: xlsx(book.map((b, i) => ({ name: ['Index', 'Trace matrix', 'Risk register'][i], head: true, filter: true, rows: b.rows })), { deflate: deflateRawSync }) });
    const data = zip(files, { deflate: deflateRawSync }); e.db.tx(() => e.audit(user, p.id, 'downloaded', { format, files: files.length, ...(left.length && { left }) }));
    return { name: `${safe(`${p.number} design file ${p.title}`)} ${at.slice(0, 10)}.zip`, type: MIME.zip, data };
  };
}
