// {{path.to.value | filter:arg}} templates. Lookups only: there is no code
// evaluation, so text typed by Discord users can never run anything.
const TAG = /\{\{\s*([^{}]+?)\s*\}\}/g;
const WHOLE = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/;

export function lookup(vars, path) {
  let v = vars;
  for (const key of path.split('.')) {
    if (v == null) return undefined;
    if (typeof v === 'string') return key === 'length' ? v.length : undefined;
    if (!Object.hasOwn(Object(v), key)) return undefined;
    v = v[key];
  }
  return v;
}

export function show(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(show).join(', ');
  if (typeof v === 'object') return v.mention ?? v.name ?? JSON.stringify(v);
  return String(v);
}

const FILTERS = {
  default: (v, a) => (v == null || v === '' ? a : v),
  upper: (v) => show(v).toUpperCase(),
  lower: (v) => show(v).toLowerCase(),
  trim: (v) => show(v).trim(),
  length: (v) => (Array.isArray(v) ? v.length : show(v).length),
  round: (v, a) => Number(Number(v).toFixed(Number(a) || 0)),
  number: (v) => Number(v).toLocaleString('en-US'),
  join: (v, a) => (Array.isArray(v) ? v.map(show).join(a ?? ', ') : show(v)),
  first: (v) => (Array.isArray(v) ? v[0] : show(v)[0]),
  last: (v) => (Array.isArray(v) ? v.at(-1) : show(v).at(-1)),
  cut: (v, a) => show(v).slice(0, Number(a) || 100),
  person: (v) => show(v).match(/<@!?(\d{15,21})>/)?.[0] ?? '',
  json: (v) => JSON.stringify(v),
  time: (v, a) => (v ? `<t:${Math.floor(Number(v))}:${a || 'f'}>` : ''),
  // Stops user text from pinging or formatting when it is echoed back.
  plain: (v) => show(v).replace(/([*_`~|>\\[\]#@])/g, '\\$1'),
};

function evaluate(expr, vars) {
  const [path, ...pipes] = expr.split('|');
  let v = lookup(vars, path.trim());
  for (const pipe of pipes) {
    const at = pipe.indexOf(':');
    const name = (at < 0 ? pipe : pipe.slice(0, at)).trim();
    const arg = at < 0 ? undefined : pipe.slice(at + 1).trimEnd();
    if (!FILTERS[name]) throw new Error(`Unknown filter "${name}" in {{${expr}}}`);
    v = FILTERS[name](v, arg);
  }
  return v;
}

/** A field that is only one {{tag}} keeps its type (list, number, object). */
export function render(input, vars, encode = show) {
  if (typeof input !== 'string') return input;
  const whole = input.match(WHOLE);
  if (whole) return evaluate(whole[1], vars);
  return input.replace(TAG, (_, expr) => encode(evaluate(expr, vars)));
}

export const renderUrl = (input, vars) =>
  show(render(input, vars, (v) => encodeURIComponent(show(v))));

export const FILTER_NAMES = Object.keys(FILTERS);
