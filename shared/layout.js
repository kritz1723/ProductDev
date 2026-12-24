// How the fields of a record are grouped for reading, filling in and printing. Most types show their sections;
// a type with a `layout` can offer another form over the same fields, such as the 8D form of a CAPA.
const blank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
/** [[name, fields]]. layout: { by: field, forms: { value: { name: [keys] } }, only: [keys of those forms alone], titles } */
export function layoutOf(type, data = {}) {
  const own = Object.entries(type.sections), l = type.layout; if (!l) return own;
  const all = own.flatMap(([, fs]) => fs), form = l.forms[data[l.by]];
  if (!form) return own.map(([k, fs]) => [k, fs.filter((f) => !l.only.includes(f.key) || !blank(data[f.key]))]).filter(([, fs]) => fs.length);
  const used = new Set(Object.values(form).flat()), rest = all.filter((f) => !used.has(f.key) && !blank(data[f.key]));
  return [...Object.entries(form).map(([k, keys]) => [k, keys.map((x) => all.find((f) => f.key === x))]), ...(rest.length ? [['Other', rest]] : [])];
}
export const formTitle = (type, data = {}) => type.layout?.titles?.[data[type.layout.by]] ?? type.name;
