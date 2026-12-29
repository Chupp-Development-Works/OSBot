export async function api(method, path, body) {
  const raw = body instanceof Blob;
  const r = await fetch(`/api/${path}`, { method, headers: body === undefined || raw ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error ?? `The server answered ${r.status}`), { status: r.status, data });
  return data;
}
export const get = (p) => api('GET', p);
export const enc = encodeURIComponent;
export const uid = () => Math.random().toString(36).slice(2, 10);

// Server flow <-> React Flow shapes.
export const toCanvas = (flow) => flow.pages.map((p) => ({ ...p, nodes: p.nodes.map((n) => ({ id: n.id, type: 'block', position: n.position, data: { block: n.type, f: n.data } })), edges: p.edges.map((e) => ({ ...e, type: 'wire' })) }));
export const toFlow = (pages) => ({ version: 1, pages: pages.map((p) => ({ id: p.id, name: p.name, nodes: p.nodes.map((n) => ({ id: n.id, type: n.data.block, position: n.position, data: n.data.f })), edges: p.edges.map(({ id, source, target, sourceHandle }) => ({ id, source, target, sourceHandle })) })) });

export const exitsOf = (f) => String(f?.exits ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10);
/** Every function in the bot, by name. */
export const functionsIn = (pages) => new Map((pages ?? []).flatMap((p) => p.nodes.filter((n) => n.data.block === 'start.function' && n.data.f.name).map((n) => [n.data.f.name, { page: p.id, id: n.id, about: n.data.f.about, inputs: (n.data.f.inputs ?? []).filter((x) => x.name), exits: exitsOf(n.data.f) }])).reverse());
/** The functions a block could belong to: the starts its wires lead back to. */
export function homesOf(page, nodeId) { const seen = new Set([nodeId]); const queue = [nodeId]; while (queue.length) { const id = queue.shift(); for (const e of page.edges) if (e.target === id && !seen.has(e.source)) { seen.add(e.source); queue.push(e.source); } } return page.nodes.filter((n) => seen.has(n.id) && n.data.block === 'start.function'); }
export const portsOf = (def, f, fns) => (def.type === 'logic.call' && fns?.get(f.name)?.exits.length ? fns.get(f.name).exits.map((x) => `exit:${x}`) : def.dynamicPorts ? [...(f[def.dynamicPorts] ?? []).map((_, i) => `case${i}`), ...def.ports] : def.ports);
export const portLabel = (p, f) => { if (p.startsWith('exit:')) return p.slice(5); const m = p.match(/^case(\d+)$/); return m ? f.cases?.[m[1]]?.is || `case ${Number(m[1]) + 1}` : p; };
export const tone = (def) => (def?.kind === 'trigger' ? 'start' : def?.category === 'Voice' ? 'voice' : def?.kind === 'action' ? 'act' : def?.kind === 'logic' ? 'logic' : 'data');
export const isShown = (field, f, fields) => !field.show || Object.entries(field.show).every(([k, want]) => want.includes(f[k] ?? fields.find((x) => x.key === k)?.default));

const PEOPLE = ['name', 'mention', 'id', 'username', 'avatar', 'joined', 'roles', 'voice_channel'];
const SUB = { user: PEOPLE, member: PEOPLE, target: PEOPLE, channel: ['name', 'mention', 'id', 'topic', 'category'], thread: ['name', 'mention', 'id'], server: ['name', 'id', 'members', 'icon', 'owner'], message: ['content', 'id', 'url', 'mentioned.mention', 'mentioned.name', 'mentioned.id', 'mentions', 'files', 'author.name', 'author.id'], before: ['content', 'mentions', 'files'], sent: ['id', 'url', 'content', 'mentioned.mention', 'mentioned.name', 'mentioned.id'], role: ['name', 'mention', 'id'], error: ['message', 'block'], emoji: ['name', 'mention', 'id'], track: ['title', 'link', 'requested_by.name'], queue: ['now.title', 'position', 'text', 'length'], click: ['id', 'extra', 'values', 'user.name'], answer: ['content', 'mentioned.mention', 'mentioned.name', 'mentioned.id', 'author.name', 'files'], webhook: ['id', 'name', 'url'], template: ['url', 'code', 'name'], planned: ['id', 'relative', 'full'], found: PEOPLE, response: ['status', 'ok', 'body'], top: ['text', 'rows'], time: ['relative', 'full', 'unix', 'hour', 'weekday'], cooldown: ['left', 'ready_at'], event: ['name', 'id', 'starts', 'url'], invite: ['code', 'url', 'uses'], new_channel: ['id', 'mention', 'name'], voice: ['name', 'id', 'members'], stage: ['topic', 'id'], entry: ['action', 'reason', 'user_id', 'target_id'] };

/** Every value available at a block, by walking its wires backwards. */
export function valuesAt(page, nodeId, blocks) {
  const seen = new Set(); const queue = [nodeId]; const groups = [];
  while (queue.length) {
    const id = queue.shift();
    for (const e of page.edges) if (e.target === id && !seen.has(e.source)) { seen.add(e.source); queue.push(e.source); }
    if (id === nodeId) continue;
    const n = page.nodes.find((x) => x.id === id); const def = n && blocks.get(n.data.block); if (!def) continue;
    const f = n.data.f; const names = [...(def.gives ?? []), ...(def.saveAs ? [f.saveAs || def.saveAs] : []), ...(def.type === 'tool.var' && f.name ? [f.name] : [])];
    const paths = names.flatMap((g) => {
      if (g === 'options' && def.type === 'start.command') return (f.options ?? []).filter((o) => o.name).flatMap((o) => (['user', 'channel', 'role'].includes(o.type) ? [`options.${o.name}.mention`, `options.${o.name}.name`, `options.${o.name}.id`, ...(o.type === 'user' ? [`options.${o.name}.avatar`] : [])] : [`options.${o.name}`]));
      if (g === 'input') return f.inputs?.some((x) => x.name) ? f.inputs.filter((x) => x.name).map((x) => `input.${x.name}`) : ['input'];
      if (g === 'fields') { const form = page.nodes.find((x) => x.data.block === 'int.form' && x.data.f.id === f.id); return form?.data.f.parts?.filter((p) => p.id).map((p) => `fields.${p.id}`) ?? ['fields']; }
      const key = def.saveAs && g === (f.saveAs || def.saveAs) ? def.saveAs : g; return SUB[key] ? SUB[key].map((s) => `${g}.${s}`) : [g];
    });
    if (paths.length) groups.push({ id, title: def.title, name: f.name ?? f.id ?? '', paths });
  }
  if (page.edges.some((e) => e.target === nodeId && e.sourceHandle === 'error')) groups.unshift({ id: 'error', title: 'What went wrong', name: '', paths: ['error.message', 'error.block'] });
  return groups;
}

const THING = { channel: 'channel', thread: 'channel', new_channel: 'channel', changed: 'channel', voice: 'channel', role: 'role', user: 'user', member: 'user', target: 'user' };
const HERE = { channel: 'Where it happened', thread: 'The thread it is about', role: 'The role it is about', user: 'Whoever did it', member: 'The member it is about', target: 'Whoever was picked' };
/** Channels, roles or people that this flow already knows about at a block. */
export function refsAt(page, nodeId, blocks, kind) {
  const out = new Map(); const add = (path, title, hint) => { if (!out.has(path)) out.set(path, { value: `{{${path}}}`, title, hint }); };
  for (const g of valuesAt(page, nodeId, blocks)) {
    const n = page.nodes.find((x) => x.id === g.id); if (!n) continue; const def = blocks.get(n.data.block); const f = n.data.f; const from = `${def.title}${g.name ? ` ${g.name}` : ''}`;
    if (def.saveAs) { const name = f.saveAs || def.saveAs; const is = { 'chan.get': 'channel', 'mem.get': 'user', 'role.get': 'role' }[def.type] ?? THING[def.saveAs]; if (is === kind) add(`${name}.id`, name.replace(/_/g, ' '), `From ${from}`); }
    if (kind === 'user') for (const name of [...(def.gives ?? []).filter((x) => x === 'message'), ...(['sent', 'answer'].includes(def.saveAs) ? [f.saveAs || def.saveAs] : [])]) add(`${name}.mentioned.id`, 'First person mentioned', `In the message from ${from}`);
    for (const x of def.gives ?? []) { if (x === 'options') for (const o of f.options ?? []) if (o.name && o.type === kind) add(`options.${o.name}.id`, o.name, `Picked in ${f.name ? `/${f.name}` : 'the command'}`); if (THING[x] === kind && !(x === 'member' && def.gives.includes('user'))) add(`${x}.id`, HERE[x], from); if (kind === 'user' && x === 'message' && !def.gives.includes('user')) add('message.author.id', 'Who wrote the message', from); }
  }
  return [...out.values()];
}

const ME = { id: '100000000000000001', name: 'Sam', username: 'sam', mention: '<@100000000000000001>', avatar: '', bot: false, roles: [] };
const ALEX = { ...ME, id: '100000000000000007', name: 'Alex', username: 'alex', mention: '<@100000000000000007>' };
export function sample(def, f) {
  const all = { user: ME, member: ME, target: ALEX, channel: { id: '100000000000000002', name: 'general', mention: '<#100000000000000002>' }, thread: { id: '100000000000000003', name: 'a thread' }, server: { id: '100000000000000004', name: 'My server', members: 42 }, message: { id: '100000000000000005', content: 'hello there', author: ME, files: [], mentions: [ALEX], mentioned: ALEX }, role: { id: '100000000000000006', name: 'Member' }, values: ['first'], extra: f.id?.endsWith('*') ? 'example' : '', typed: 'he', emoji: { name: '👍', mention: '👍' }, count: 1, fields: { about: 'My example answer' }, input: 'example', locale: 'en-US', now: Math.floor(Date.now() / 1000), action: 'joined' };
  const o = Object.fromEntries((def.gives ?? []).filter((g) => g in all).map((g) => [g, all[g]]));
  if (def.type === 'start.function' && f.inputs?.some((x) => x.name)) o.input = Object.fromEntries(f.inputs.filter((x) => x.name).map((x) => [x.name, 'example']));
  if (def.type === 'start.webhook') Object.assign(o, { body: { text: 'Hello' }, query: {} });
  if (def.type === 'start.command') o.options = Object.fromEntries((f.options ?? []).filter((x) => x.name).map((x) => [x.name, { text: x.choices?.split(',')[0].trim() || 'example', 'whole number': Number(x.min) || 1, number: Number(x.min) || 1, 'yes/no': true, user: ALEX, channel: all.channel, role: all.role }[x.type ?? 'text'] ?? null]));
  return o;
}
