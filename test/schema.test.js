import test from 'node:test'; import assert from 'node:assert/strict';
import { TYPES, MODULES } from '../server/modules/index.js'; import { CLAUSES } from '../server/clauses.js'; import { guards, effects, tools } from '../server/rules.js';
import { samplingPlan, capability } from '../server/sampling.js'; import { addMonths } from '../server/util.js';

test('every clause is owned by at least one function', () => { const used = new Set(Object.values(TYPES).flatMap((t) => t.clauses)); assert.deepEqual(Object.keys(CLAUSES).filter((c) => !used.has(c)), []); });
test('every rule and tool refers to a real step', () => {
  for (const k of [...Object.keys(guards), ...Object.keys(effects)]) { const [t, a] = k.split('.'); assert.ok(TYPES[t]?.flow.transitions.some((x) => x.action === a), k); }
  for (const t of Object.values(TYPES)) for (const x of t.tools ?? []) assert.ok(tools[`${t.id}.${x.id}`], `${t.id}.${x.id}`);
});
test('every non-initial state can be reached and required fields can be filled before they are needed', () => {
  for (const t of Object.values(TYPES)) {
    const seen = new Set([t.flow.initial]); for (let n = -1; n !== seen.size;) { n = seen.size; for (const x of t.flow.transitions) if (x.from.some((f) => seen.has(f))) seen.add(x.to); }
    for (const x of t.flow.transitions) for (const n of x.needs) { const s = t.fields[n].section; assert.ok([...seen].some((k) => { const e = t.flow.states[k].edit; return e === '*' || e.includes(s); }), `${t.id}.${x.action} ${n}`); }
  }
  assert.equal(new Set(Object.values(TYPES).map((t) => t.prefix)).size, Object.keys(TYPES).length); assert.equal(MODULES.length, 19);
});
test('AQL plans match published table values', () => {
  // lot, AQL -> sample, accept (ISO 2859-1, level II, normal)
  for (const [lot, aql, n, ac] of [[1000, '1.0', 80, 2], [1000, '0.65', 80, 1], [500, '1.0', 50, 1], [200, '1.0', 50, 1], [200, '2.5', 32, 2], [3200, '0.10', 125, 0], [3200, '1.0', 125, 3], [10000, '0.65', 200, 3], [90, '4.0', 13, 1], [50, '0.65', 20, 0], [150, '0.65', 20, 0], [100, '1.0', 13, 0], [35000, '1.0', 315, 7]]) { const p = samplingPlan(lot, aql); assert.deepEqual([p.sample, p.accept], [n, ac], `${lot}@${aql}`); }
  assert.equal(samplingPlan(5, '0.10').sample, 5); assert.equal(samplingPlan(0, '1.0'), null);
});
test('capability and month arithmetic', () => { const c = capability([1, 2, 3], 0, 4); assert.ok(Math.abs(c.ppk - 2 / 3) < 1e-9); assert.ok(Math.abs(c.cpk - 2 / (3 / 1.128)) < 1e-9); assert.equal(addMonths('2024-01-31', 1), '2024-02-29'); assert.equal(addMonths('2025-11-30', 3), '2026-02-28'); });
test('departments with more than five functions sort them into groups for the menu', () => {
  for (const m of MODULES) { const types = Object.values(m.types), groups = [...new Set(types.map((t) => t.stage))]; if (types.length > 5) assert.ok(groups.length > 1 && !groups.includes(undefined), m.key); else assert.deepEqual(groups, [undefined], m.key); for (const g of groups.filter(Boolean)) assert.ok(types.filter((t) => t.stage === g).length > 1, `${m.key} ${g}`); }
});
