// The guided workflows of the demo run on the real engine, so every step must pass the real rules.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLOWS, perform, progress } from '../demo/flows.js';
import { seed } from '../server/demo.js';
import { TYPES } from '../server/modules/index.js';

const e = seed(':memory:'), top = () => e.db.get('SELECT max(id) n FROM records').n;
for (const f of FLOWS) test(`guided workflow: ${f.title}`, () => {
  for (const round of [1, 2]) {
    const since = top();
    for (let i = 0; i < f.steps.length; i++) {
      const p = progress(e, TYPES, f, since); assert.deepEqual(p.map((s) => s.done), f.steps.map((_, k) => k < i), `round ${round}, before step ${i + 1}: ${f.steps[i].text}`);
      try { perform(e, p[i], since); } catch (x) { assert.fail(`round ${round}, "${p[i].text}": ${x.message} ${x.problems ?? ''}`); }
    }
    assert.ok(progress(e, TYPES, f, since).every((s) => s.done));
  }
});
test('the audit trail stays intact', () => assert.ok(e.verifyAudit().ok));
