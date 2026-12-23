// Stores the company and design defaults. The list of settings and their limits is in shared/settings.js.
import { HttpError } from './util.js';
import { DEFAULTS, problem } from '../shared/settings.js';
export function makeSettings(db, audit) {
  const get = () => ({ ...DEFAULTS, ...Object.fromEntries(db.all('SELECT key, value FROM settings').map((r) => [r.key, JSON.parse(r.value)]).filter(([k, v]) => !problem(k, v))) });
  return {
    get,
    set(actor, input) {
      const old = get(), problems = Object.entries(input).map(([k, v]) => problem(k, v)).filter(Boolean), changes = Object.entries(input).filter(([k, v]) => v !== old[k]);
      if (problems.length) throw new HttpError(422, 'Please correct the defaults.', problems);
      const short = (k, v) => (k === 'logo' ? (v ? 'image' : 'none') : v);
      if (changes.length) db.tx(() => {
        for (const [k, v] of changes) db.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v));
        audit(actor, null, 'defaults changed', { changes: Object.fromEntries(changes.map(([k, v]) => [k, [short(k, old[k]), short(k, v)]])) });
      });
      return get();
    },
  };
}
