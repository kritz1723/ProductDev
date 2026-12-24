// Design and company defaults: every look, layout, format and print choice in one list. The defaults page is drawn from this.
import { NUMBER_LOCALES } from './export.js';
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrastOnWhite = (hex) => 1.05 / (lum(hex) + 0.05);
const pick = (key, label, def, options, help) => ({ key, label, def, options, help, kind: 'pick' });
const whole = (key, label, def, min, max, help) => ({ key, label, def, min, max, help, kind: 'number' });
const text = (key, label, def, max, help) => ({ key, label, def, max, help, kind: 'text' });
/** personal: a user may choose their own value on their device. */
export const GROUPS = [
  { name: 'Brand', fields: [text('company', 'Company name', 'Your company', 120), text('address', 'Address on printed pages', '', 300), { key: 'brand', label: 'Brand colour', def: '#00463c', kind: 'color', help: 'Buttons, links, menu and print headings follow it. It must be dark enough for white text.' }, { key: 'logo', label: 'Logo', def: '', kind: 'logo', help: 'Shown in the menu and on every printed page.' }] },
  { name: 'Look', fields: [
    { ...pick('theme', 'Theme', 'system', { system: 'Follow device', light: 'Light', dark: 'Dark' }), personal: true }, pick('font', 'Typeface', 'inter', { inter: 'Inter', system: 'Device font', serif: 'Serif' }, 'Printed PDFs always use Inter, which is embedded.'),
    { ...pick('textSize', 'Text size', 'normal', { small: 'Small', normal: 'Normal', large: 'Large' }), personal: true }, pick('corners', 'Corners', 'soft', { square: 'Square', soft: 'Soft', round: 'Round' }), { ...pick('density', 'Spacing', 'comfortable', { comfortable: 'Comfortable', compact: 'Compact' }), personal: true },
    { ...pick('contrast', 'Contrast', 'standard', { standard: 'Standard', high: 'High' }), personal: true }, { ...pick('motion', 'Movement', 'on', { on: 'Subtle', off: 'None' }), personal: true }] },
  { name: 'Navigation', fields: [pick('menu', 'Menu style', 'brand', { brand: 'Brand colour', plain: 'Plain' }), pick('start', 'Start page', 'home', { home: 'Home', 'd-qa': 'Quality system', 'd-rnd': 'Design and Development', 't-page': 'Pages' }), { ...pick('levels', 'Menu levels', '4', { 2: 'Departments', 3: 'Functions', 4: 'Function groups' }, 'How deep the menu goes: section and department, then functions, then functions sorted into groups.'), personal: true }, { ...pick('sections', 'Sections of a record', 'tabs', { tabs: 'Tabs', page: 'One long page' }), personal: true }, pick('groups', 'Menu sections', 'open', { open: 'All open', auto: 'Only the current one' })] },
  { name: 'Tables', fields: [pick('pageSize', 'Rows per page', '50', { 25: '25', 50: '50', 100: '100' }), pick('listView', 'Registers open as', 'table', { table: 'Table', board: 'Board' }), pick('lines', 'Row style', 'lines', { lines: 'Lines', stripes: 'Stripes' })] },
  { name: 'Forms', fields: [pick('columns', 'Columns', 'auto', { auto: 'As many as fit', 1: 'One', 2: 'Two' }), pick('required', 'Mark required fields with', 'star', { star: 'An asterisk', word: 'The word "required"' })] },
  { name: 'Dates and numbers', fields: [pick('dateFormat', 'Date', 'dd MMM yyyy', { 'dd MMM yyyy': '03 Dec 2026', 'yyyy-MM-dd': '2026-12-03', 'dd/MM/yyyy': '03/12/2026', 'MM/dd/yyyy': '12/03/2026' }), pick('timeFormat', 'Time', '24', { 24: '14:30', 12: '2:30 PM' }), pick('numberFormat', 'Numbers', '1,234.56', Object.fromEntries(Object.keys(NUMBER_LOCALES).map((k) => [k, k])))] },
  { name: 'Print and PDF', fields: [pick('paper', 'Paper', 'A4', { A4: 'A4', Letter: 'Letter' }), text('footer', 'Footer', 'Uncontrolled when printed. Check the system for the current revision.', 200), { key: 'copies', label: 'Number each printed copy', def: true, kind: 'check' }] },
  { name: 'Quality time limits', fields: [whole('ncDays', 'Close a nonconformity within (days)', 30, 1, 365), whole('capaDays', 'Complete a CAPA within (days)', 60, 1, 365), whole('complaintDays', 'Close a complaint within (days)', 30, 1, 365), whole('reviewMonths', 'Review documents every (months)', 24, 1, 60)] },
];
export const FIELDS = Object.fromEntries(GROUPS.flatMap((g) => g.fields).map((f) => [f.key, f]));
export const DEFAULTS = Object.fromEntries(Object.values(FIELDS).map((f) => [f.key, f.def]));
/** Returns a message when a value is not allowed. */
export function problem(key, v) {
  const f = Object.hasOwn(FIELDS, key) && FIELDS[key]; if (!f) return `Unknown setting ${key}`;
  if (f.kind === 'pick') return typeof v === 'string' && Object.hasOwn(f.options, v) ? null : `${f.label}: choose one of the options`;
  if (f.kind === 'number') return Number.isInteger(v) && v >= f.min && v <= f.max ? null : `${f.label}: a whole number from ${f.min} to ${f.max}`;
  if (f.kind === 'check') return typeof v === 'boolean' ? null : `${f.label}: yes or no`;
  if (key === 'company' && !String(v ?? '').trim()) return 'Company name is required';
  if (f.kind === 'text') return typeof v === 'string' && v.length <= f.max ? null : `${f.label}: up to ${f.max} characters`;
  if (f.kind === 'color') return /^#[0-9a-f]{6}$/i.test(v) && contrastOnWhite(v) >= 4.5 ? null : 'Brand colour: choose a darker one, so white text on it stays readable (contrast 4.5 or more)';
  return v === '' || (typeof v === 'string' && v.length < 400000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(v)) ? null : 'Logo: a JPEG under 300 KB';
}
