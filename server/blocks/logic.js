import { download } from '../net.js';
import { lookup, renderUrl, show } from '../template.js';
import * as P from '../public.js';
import { BREAK, STOP } from '../signals.js';
import { SCOPES } from '../store.js';

const OPS = {
  'is': (a, b) => show(a).toLowerCase() === show(b).toLowerCase(),
  'is not': (a, b) => show(a).toLowerCase() !== show(b).toLowerCase(),
  'is more than': (a, b) => Number(a) > Number(b),
  'is at least': (a, b) => Number(a) >= Number(b),
  'is less than': (a, b) => Number(a) < Number(b),
  'is at most': (a, b) => Number(a) <= Number(b),
  'contains': (a, b) => (Array.isArray(a) ? a.some((x) => show(x?.id ?? x) === show(b?.id ?? b)) : show(a).toLowerCase().includes(show(b).toLowerCase())),
  'starts with': (a, b) => show(a).toLowerCase().startsWith(show(b).toLowerCase()),
  'ends with': (a, b) => show(a).toLowerCase().endsWith(show(b).toLowerCase()),
  'is empty': (a) => a == null || a === '' || (Array.isArray(a) && !a.length),
  'is not empty': (a) => !(a == null || a === '' || (Array.isArray(a) && !a.length)),
  'is true': (a) => a === true || a === 'true' || a === 1,
};
const num = (v, what) => { const n = Number(v); if (v === '' || v == null || !Number.isFinite(n)) throw new Error(`${what} is "${show(v)}", not a number`); return n; };
const int = (lo, hi) => { [lo, hi] = [Math.ceil(Math.min(lo, hi)), Math.floor(Math.max(lo, hi))]; return lo + Math.floor(Math.random() * (hi - lo + 1)); };
const L = (type, title, fields, run, more = {}) => ({ type, kind: 'logic', category: 'Logic', title, fields, run, ...more });
const D = (type, title, fields, run, more = {}) => ({ type, kind: 'data', category: 'Data', title, fields, run, ...more });
const listField = { key: 'list', label: 'List', kind: 'text', required: true };

const saved = [
  { key: 'name', label: 'Name', kind: 'text', required: true, default: 'xp' },
  { key: 'scope', label: 'Belongs to', kind: 'select', options: SCOPES, default: 'member' },
  { key: 'owner', label: 'Whose', kind: 'text', help: 'Empty means whoever triggered this.', show: { scope: ['member', 'user', 'channel'] } },
];
/** member values are per server, so the same person has separate XP in each one. */
export function ownerOf(cfg, ctx) {
  const id = cfg.owner?.id ?? (cfg.owner ? String(cfg.owner).replace(/^<[@#][!&]?(\d+)>$/, '$1') : null);
  const guild = ctx.vars.server?.id;
  const need = (v, what) => { if (!v) throw new Error(`This run has no ${what}, so "${cfg.name}" has nobody to belong to. Fill in "Whose".`); return v; };
  if (cfg.scope === 'member') return `${need(guild, 'server')}:${need(id ?? ctx.vars.user?.id, 'user')}`;
  if (cfg.scope === 'user') return need(id ?? ctx.vars.user?.id, 'user');
  if (cfg.scope === 'channel') return need(id ?? ctx.vars.channel?.id, 'channel');
  if (cfg.scope === 'server') return need(guild, 'server');
  return '-';
}

const FN = [{ key: 'name', label: 'Function', kind: 'function', required: true }, { key: 'in', label: 'Inputs', kind: 'map' }, { key: 'input', label: 'Input', kind: 'text' }];

export default [
  L('logic.if', 'If', [
    { key: 'mode', label: 'Match', kind: 'select', options: ['all', 'any'], default: 'all' },
    { key: 'rules', label: 'Conditions', kind: 'list', item: [
      { key: 'a', label: 'Value', kind: 'text' }, { key: 'op', label: 'Check', kind: 'select', options: Object.keys(OPS), default: 'is' }, { key: 'b', label: 'Compare with', kind: 'text' }] },
  ], ({ mode, rules }) => {
    if (!rules.length) throw new Error('Add at least one condition');
    const f = (r) => OPS[r.op ?? 'is'](r.a, r.b);
    return { port: (mode === 'any' ? rules.some(f) : rules.every(f)) ? 'yes' : 'no' };
  }, { ports: ['yes', 'no'] }),
  L('logic.switch', 'Switch', [{ key: 'value', label: 'Value', kind: 'text', required: true }, { key: 'cases', label: 'Cases', kind: 'list', raw: true, item: [{ key: 'is', label: 'Is', kind: 'text' }] }],
    ({ value, cases }) => { const i = cases.findIndex((c) => OPS.is(value, c.is)); return { port: i < 0 ? 'other' : `case${i}` }; }, { ports: ['other'], dynamicPorts: 'cases' }),
  L('logic.permission', 'Has permission?', [{ key: 'permission', label: 'Permission', kind: 'select', options: ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MoveMembers', 'MuteMembers', 'MentionEveryone'], default: 'ManageMessages' }, { key: 'user', label: 'Who', kind: 'user', default: '{{user.id}}' }],
    async ({ permission, user }, ctx) => ({ port: (await ctx.member(user)).permissions.has(permission) ? 'yes' : 'no' }), { ports: ['yes', 'no'], discord: true, dryPort: 'yes' }),
  L('logic.role', 'Has role?', [{ key: 'role', label: 'Role', kind: 'role', required: true }, { key: 'user', label: 'Who', kind: 'user', default: '{{user.id}}' }],
    async ({ role, user }, ctx) => ({ port: (await ctx.member(user)).roles.cache.has((await ctx.role(role)).id) ? 'yes' : 'no' }), { ports: ['yes', 'no'], discord: true, dryPort: 'yes' }),
  L('logic.cooldown', 'Cooldown', [{ key: 'seconds', label: 'Seconds', kind: 'number', default: 30, required: true }, { key: 'per', label: 'For each', kind: 'select', options: ['user', 'channel', 'server', 'everyone'], default: 'user' }],
    ({ seconds, per }, ctx) => {
      const left = ctx.store.cooldown(`${ctx.node.id}:${per === 'everyone' ? '' : ctx.vars[per]?.id}`, seconds);
      ctx.vars.cooldown = { left, ready_at: Math.floor(Date.now() / 1000) + left };
      return { port: left ? 'wait' : 'ready' };
    }, { ports: ['ready', 'wait'], gives: ['cooldown'] }),
  L('logic.role', 'If role exists', [{ key: 'name', label: 'Role name', kind: 'text', required: true, help: 'Mix text and variables, such as {{user.name}}-team. Capitals make no difference.' }],
    async ({ name }, ctx) => { const r = await ctx.findRole(name); return { port: r ? 'true' : 'false', result: P.role(r) ?? null }; },
    { ports: ['true', 'false'], saveAs: 'role', discord: true, dryPort: 'true', help: 'Looks for a role with this name in the server.' }),
  L('logic.chance', 'Random chance', [{ key: 'percent', label: 'Percent', kind: 'number', default: 50, required: true }], ({ percent }) => ({ port: Math.random() * 100 < percent ? 'yes' : 'no' }), { ports: ['yes', 'no'] }),
  L('logic.wait', 'Wait', [{ key: 'amount', label: 'How long', kind: 'number', default: 5, required: true }, { key: 'unit', label: 'Unit', kind: 'select', options: ['seconds', 'minutes', 'hours'], default: 'seconds' }],
    async ({ amount, unit }, ctx) => { const ms = amount * { seconds: 1e3, minutes: 6e4, hours: 36e5 }[unit]; if (!(ms >= 0) || ms > 6048e5) throw new Error('Wait can be 0 seconds to 7 days'); if (!ctx.dry) await ctx.sleep(ms); }, { help: 'Waits are lost if the bot restarts.' }),
  L('logic.each', 'For each', [listField], async ({ list }, ctx, go) => {
    if (!Array.isArray(list)) throw new Error('That is not a list');
    for (const [i, item] of list.entries()) { Object.assign(ctx.vars, { item, index: i + 1 }); try { await go('each'); } catch (e) { if (e === BREAK) break; throw e; } }
    return { port: 'done' };
  }, { ports: ['each', 'done'], gives: ['item', 'index'] }),
  L('logic.repeat', 'Repeat', [{ key: 'times', label: 'Times', kind: 'number', default: 3, required: true }], async ({ times }, ctx, go) => {
    for (let i = 1; i <= times; i++) { ctx.vars.index = i; try { await go('each'); } catch (e) { if (e === BREAK) break; throw e; } }
    return { port: 'done' };
  }, { ports: ['each', 'done'], gives: ['index'] }),
  L('logic.break', 'Leave loop', [], () => { throw BREAK; }, { ports: [] }),
  L('logic.stop', 'Stop', [], () => { throw STOP; }, { ports: [] }),
  L('logic.fail', 'Fail with a message', [{ key: 'text', label: 'Message', kind: 'text', required: true }], ({ text }) => { throw new Error(show(text)); }, { ports: [] }),
  L('logic.call', 'Run function', FN, async (c, ctx) => ctx.call(c.name, c.in, c.input), { saveAs: 'output', category: 'Functions' }),
  L('logic.return', 'Return a value', [{ key: 'exit', label: 'Leave by', kind: 'exit' }, { key: 'value', label: 'Value', kind: 'text' }], ({ value, exit }, ctx) => { ctx.returned = { value, exit }; throw STOP; }, { ports: [], help: 'Ends a function and hands the value back.', category: 'Functions' }),
  L('logic.later', 'Run function later', [...FN, { key: 'after', label: 'After', kind: 'number', default: 10, help: 'Leave it at 0 to use a time.' }, { key: 'unit', label: 'Unit', kind: 'select', options: ['minutes', 'hours', 'days'], default: 'minutes' }, { key: 'at', label: 'Or at', kind: 'text', help: 'From a "Date and time" block.' }], (c, ctx) => {
    const at = c.after > 0 ? Date.now() + c.after * { minutes: 6e4, hours: 36e5, days: 864e5 }[c.unit] : Number(c.at?.unix ?? c.at) * 1000 || Date.parse(show(c.at)); const top = Date.now() + 366 * 864e5;
    if (!(at > 0)) throw new Error('Fill in after how long, or a time'); if (at > top) throw new Error('A year ahead is the most');
    return { result: ctx.plan(c.name, c.in, c.input, at) };
  }, { saveAs: 'planned', category: 'Functions', help: 'Still happens when OSBot restarts in between. Good for reminders.' }),
  L('logic.unplan', 'Cancel a planned run', [{ key: 'id', label: 'Planned ID', kind: 'text', required: true, default: '{{planned.id}}' }], ({ id }, ctx) => ({ port: ctx.store.unplan(show(id)) ? 'cancelled' : 'not found' }), { ports: ['cancelled', 'not found'], category: 'Functions' }),
  L('logic.log', 'Write to log', [{ key: 'text', label: 'Text', kind: 'area' }], ({ text }, ctx) => { ctx.note(show(text)); }),

  D('data.get', 'Get value', [...saved, { key: 'fallback', label: 'If nothing is saved', kind: 'text', default: '0' }], (c, ctx) => {
    const v = ctx.store.get(c.name, c.scope, ownerOf(c, ctx));
    return { result: v ?? (c.fallback !== '' && !isNaN(c.fallback) ? Number(c.fallback) : c.fallback) };
  }, { saveAs: 'value' }),
  D('data.set', 'Save value', [...saved, { key: 'value', label: 'Value', kind: 'text' }, { key: 'as', label: 'Save as', kind: 'select', options: ['automatic', 'text', 'number'], default: 'automatic' }], (c, ctx) => {
    let v = c.value;
    // Long digit strings are Discord IDs; turning them into numbers would corrupt them.
    if (c.as === 'number') v = num(v, 'Value'); else if (c.as === 'text') v = show(v);
    else if (typeof v === 'string' && /^-?\d{1,15}(\.\d+)?$/.test(v)) v = Number(v);
    return { result: ctx.store.set(c.name, c.scope, ownerOf(c, ctx), v) };
  }, { saveAs: 'value' }),
  D('data.add', 'Add to number', [...saved, { key: 'by', label: 'Add', kind: 'number', default: 1, required: true, help: 'Use a minus number to take away.' }], (c, ctx) => ({ result: ctx.store.add(c.name, c.scope, ownerOf(c, ctx), c.by) }), { saveAs: 'value' }),
  D('data.delete', 'Delete value', saved, (c, ctx) => { ctx.store.del(c.name, c.scope, ownerOf(c, ctx)); }),
  D('data.push', 'Add to list', [...saved, { key: 'value', label: 'Item', kind: 'text' }, { key: 'unique', label: 'Skip duplicates', kind: 'bool' }], (c, ctx) => {
    const o = ownerOf(c, ctx); const list = ctx.store.get(c.name, c.scope, o) ?? [];
    if (!Array.isArray(list)) throw new Error(`"${c.name}" is not a list`);
    if (!(c.unique && list.some((x) => show(x) === show(c.value)))) { list.push(c.value); ctx.store.set(c.name, c.scope, o, list); }
    return { result: list };
  }, { saveAs: 'list' }),
  D('data.pull', 'Remove from list', [...saved, { key: 'value', label: 'Item', kind: 'text' }], (c, ctx) => {
    const o = ownerOf(c, ctx); const list = (ctx.store.get(c.name, c.scope, o) ?? []).filter((x) => show(x) !== show(c.value));
    return { result: ctx.store.set(c.name, c.scope, o, list) };
  }, { saveAs: 'list' }),
  D('data.top', 'Leaderboard', [{ ...saved[0] }, { ...saved[1], options: ['member', 'user', 'channel'] }, { key: 'limit', label: 'How many', kind: 'number', default: 10 }], (c, ctx) => {
    const g = ctx.vars.server?.id;
    if (c.scope === 'member' && !g) throw new Error('A member leaderboard needs a server');
    const rows = ctx.store.top(c.name, c.scope, Math.min(c.limit || 10, 100), c.scope === 'member' ? `${g}:` : '').map((r, i) => { const id = r.owner.split(':').at(-1); return { rank: i + 1, id, mention: c.scope === 'channel' ? `<#${id}>` : `<@${id}>`, value: r.value }; });
    return { result: { rows, text: rows.map((r) => `${r.rank}. ${r.mention}: ${r.value.toLocaleString('en-US')}`).join('\n') || 'Nobody yet' } };
  }, { saveAs: 'top', help: 'Use {{top.text}} for a ready list, or loop over {{top.rows}}.' }),

  D('tool.var', 'Set variable', [{ key: 'name', label: 'Name', kind: 'text', required: true }, { key: 'value', label: 'Value', kind: 'text' }], ({ name, value }, ctx) => {
    if (!/^[A-Za-z_]\w*$/.test(name)) throw new Error('Variable names use letters, numbers and _'); ctx.vars[name] = value; }, { category: 'Tools', help: 'Lasts for this run only.' }),
  D('tool.math', 'Calculate', [{ key: 'a', label: 'First', kind: 'number', required: true }, { key: 'op', label: 'Do', kind: 'select', options: ['+', '-', '×', '÷', 'remainder', 'power', 'smallest', 'largest'], default: '+' }, { key: 'b', label: 'Second', kind: 'number', required: true }, { key: 'round', label: 'Round', kind: 'select', options: ['no', 'nearest', 'down', 'up'], default: 'no' }], ({ a, op, b, round }) => {
    if ((op === '÷' || op === 'remainder') && b === 0) throw new Error('Cannot divide by zero');
    const v = { '+': a + b, '-': a - b, '×': a * b, '÷': a / b, remainder: a % b, power: a ** b, smallest: Math.min(a, b), largest: Math.max(a, b) }[op];
    return { result: { no: v, nearest: Math.round(v), down: Math.floor(v), up: Math.ceil(v) }[round ?? 'no'] };
  }, { category: 'Tools', saveAs: 'result' }),
  D('tool.random', 'Random number', [{ key: 'min', label: 'From', kind: 'number', default: 1, required: true }, { key: 'max', label: 'To', kind: 'number', default: 6, required: true }], ({ min, max }) => ({ result: int(min, max) }), { category: 'Tools', saveAs: 'number' }),
  D('tool.pick', 'Pick at random', [{ key: 'from', label: 'Items', kind: 'area', required: true, help: 'One per line, or a single {{list}}.' }], ({ from }) => { const l = Array.isArray(from) ? from : show(from).split('\n').map((s) => s.trim()).filter(Boolean); if (!l.length) throw new Error('Nothing to pick from'); return { result: l[int(0, l.length - 1)] }; }, { category: 'Tools', saveAs: 'picked' }),
  D('tool.text', 'Change text', [{ key: 'text', label: 'Text', kind: 'area', required: true }, { key: 'op', label: 'Do', kind: 'select', options: ['split', 'replace', 'after', 'before', 'word'], default: 'split' }, { key: 'a', label: 'Find, separator or word number', kind: 'text', default: ' ' }, { key: 'b', label: 'Replace with', kind: 'text', show: { op: ['replace'] } }], ({ text, op, a, b }) => {
    const s = show(text); const f = show(a); const i = s.indexOf(f);
    return { result: { split: () => s.split(f), replace: () => s.replaceAll(f, show(b)), after: () => (i < 0 ? '' : s.slice(i + f.length)), before: () => (i < 0 ? s : s.slice(0, i)), word: () => s.trim().split(/\s+/)[Number(f) - 1] ?? '' }[op]() };
  }, { category: 'Tools', saveAs: 'text' }),
  D('tool.list', 'Change list', [listField, { key: 'op', label: 'Do', kind: 'select', options: ['count', 'reverse', 'shuffle', 'sort', 'unique', 'first', 'last', 'take', 'field'], default: 'count' }, { key: 'arg', label: 'Amount or field name', kind: 'text', show: { op: ['take', 'field', 'sort'] } }], ({ list, op, arg }) => {
    if (!Array.isArray(list)) throw new Error('That is not a list');
    const by = (x) => (arg ? lookup(x, arg) : x);
    const shuffled = () => { const l = [...list]; for (let i = l.length - 1; i > 0; i--) { const j = int(0, i); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    return { result: { count: () => list.length, reverse: () => [...list].reverse(), shuffle: shuffled, sort: () => [...list].sort((x, y) => (by(x) > by(y) ? 1 : by(x) < by(y) ? -1 : 0)), unique: () => [...new Map(list.map((x) => [show(x), x])).values()], first: () => list[0], last: () => list.at(-1), take: () => list.slice(0, Number(arg) || 1), field: () => list.map(by) }[op]() };
  }, { category: 'Tools', saveAs: 'list' }),
  D('tool.time', 'Date and time', [{ key: 'add', label: 'Add', kind: 'number', default: 0 }, { key: 'unit', label: 'Unit', kind: 'select', options: ['minutes', 'hours', 'days'], default: 'minutes' }], ({ add, unit }) => {
    const d = new Date(Date.now() + (add || 0) * { minutes: 6e4, hours: 36e5, days: 864e5 }[unit]); const unix = Math.floor(d / 1000);
    return { result: { unix, relative: `<t:${unix}:R>`, full: `<t:${unix}:F>`, iso: d.toISOString(), hour: d.getHours(), weekday: d.toLocaleDateString('en-US', { weekday: 'long' }) } };
  }, { category: 'Tools', saveAs: 'time' }),
  D('tool.http', 'Web request', [
    { key: 'url', label: 'Address', kind: 'text', required: true, raw: true, help: 'Values put into the address are escaped for you.' },
    { key: 'method', label: 'Method', kind: 'select', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], default: 'GET' },
    { key: 'headers', label: 'Headers', kind: 'list', item: [{ key: 'name', label: 'Name', kind: 'text' }, { key: 'value', label: 'Value', kind: 'text' }] },
    { key: 'body', label: 'Body', kind: 'list', item: [{ key: 'name', label: 'JSON field', kind: 'text' }, { key: 'value', label: 'Value', kind: 'text' }], show: { method: ['POST', 'PUT', 'PATCH'] } },
    { key: 'local', label: 'Allow home network', kind: 'bool', default: false },
  ], async (c, ctx) => {
    if (ctx.dry && c.method !== 'GET') return { result: { status: 200, ok: true, body: {} } };
    const headers = Object.fromEntries(c.headers.map((h) => [String(h.name).toLowerCase(), show(h.value)]));
    let body;
    if (c.method !== 'GET' && c.method !== 'DELETE' && c.body.length) { body = JSON.stringify(Object.fromEntries(c.body.map((b) => [b.name, b.value]))); headers['content-type'] ??= 'application/json'; }
    const r = await download(renderUrl(c.url, ctx.allVars()), { method: c.method, headers, body, local: c.local, signal: ctx.signal, max: 1_000_000 });
    const text = r.body.toString('utf8'); let data = text;
    try { data = JSON.parse(text); } catch { /* plain text is fine */ }
    return { result: { status: r.status, ok: r.status < 400, body: data } };
  }, { category: 'Tools', saveAs: 'response' }),
];
