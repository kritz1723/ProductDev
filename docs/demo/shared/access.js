// What a set of roles adds up to. Used by the server on every request.
export const ORDER = 'VCEAXP';
/** grants: letters per department key, or per function as "t:<id>", which replaces the department's letters. */
export function effective(roles, types, modules, caps) {
  const can = {}, level = {}, has = (s) => [...ORDER].filter((a) => s.includes(a)).join('');
  for (const t of types) {
    const s = has(roles.map((r) => { const own = r.grants[`t:${t.id}`], g = own ?? r.grants[t.dept] ?? ''; return t.restricted && own === undefined && !g.includes('E') ? '' : g; }).join('')); // confidential files need edit rights or an explicit grant
    if (s) can[t.id] = s;
  }
  for (const m of modules) { const s = roles.map((r) => r.grants[m] ?? '').join(''); if (s.includes('A')) level[m] = 'manager'; else if (s.includes('E')) level[m] = 'member'; }
  return { can, roles: level, caps: caps.filter((c) => roles.some((r) => r.caps.includes(c))) };
}
