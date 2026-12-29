// The variables library: what a block can use, sorted the way people look for it.
import { sample, valuesAt } from './api.js';

const KIND = { user: 'people', member: 'people', target: 'people', options: 'options', fields: 'options', values: 'options', typed: 'options', extra: 'options', custom_id: 'options', message: 'messages', before: 'messages', channel: 'places', thread: 'places', server: 'places' };
const ROOT = { user: 'Whoever did it', member: 'The member', target: 'Whoever was picked', message: 'The message', before: 'The message before the change', channel: 'The channel', thread: 'The thread', server: 'The server' };
const LEAF = { name: 'Name', mention: 'Mention', id: 'ID', username: 'Username', avatar: 'Profile picture', joined: 'When they joined', roles: 'Roles', voice_channel: 'Voice channel they are in', topic: 'Topic', category: 'Category', members: 'How many members', icon: 'Icon', owner: 'Owner ID', content: 'Text', url: 'Link', files: 'Attached files', mentions: 'Everyone mentioned', 'mentioned.mention': 'First person mentioned', 'mentioned.name': 'Name of the first person mentioned', 'mentioned.id': 'ID of the first person mentioned', 'author.name': 'Who wrote it', 'author.id': 'ID of who wrote it', 'user.name': 'Who clicked', extra: 'Rest of the ID', values: 'What was chosen', custom_id: 'Button, menu or form ID', typed: 'What they typed so far', locale: 'Their language', count: 'How many', now: 'The time now' };
const tidy = (s) => { const t = s.replace(/[._]/g, ' '); return t[0].toUpperCase() + t.slice(1); };
export const low = (s) => (/^ID\b/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
const at = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
const WHOSE = { member: 'The member who did it, in this server', user: 'Whoever did it, in every server', server: 'This server', channel: 'This channel', global: 'The whole bot' };

/** Names that already mean something else, so an option called this keeps its long form. */
const TAKEN = ['user', 'member', 'channel', 'server', 'options', 'locale', 'now', 'bot', 'secret', 'saved', 'error', 'input', 'item', 'index', 'message'];
/** The insides of what a webhook got last, as paths. */
const insides = (v, path = 'body', depth = 0) => (v && typeof v === 'object' && depth < 5 ? Object.entries(v).slice(0, Array.isArray(v) ? 2 : 40).filter(([k]) => !/[.|{}]/.test(k)).flatMap(([k, x]) => insides(x, `${path}.${k}`, depth + 1)) : [[path, v]]);

export function libraryAt({ page, nodeId, blocks, trace, kept, secrets, pages, heard = {} }) {
  const cats = [['options', 'Command and form', 'Commands'], ['people', 'People', 'Members'], ['messages', 'Messages', 'Messages'], ['results', 'Results of blocks', 'flow'], ['places', 'Channels and server', 'Channels'], ['saved', 'Saved data', 'Data'], ['more', 'Bot and time', 'Bot'], ['secrets', 'Secrets', 'settings']].map(([id, title, icon]) => ({ id, title, icon, groups: [], tip: null })); const by = Object.fromEntries(cats.map((c) => [c.id, c]));
  const put = (cat, id, title, item) => { const c = by[cat]; let g = c.groups.find((x) => x.id === id); if (!g) c.groups.push(g = { id, title, items: [] }); if (!g.items.some((x) => x.path === item.path)) g.items.push(item); };
  const all = valuesAt(page, nodeId, blocks); const results = new Set(all.flatMap((v) => v.paths.filter((p) => !p.startsWith('options.')).map((p) => p.split('.')[0])));
  for (const v of all) {
    const n = page.nodes.find((x) => x.id === v.id); const def = n && blocks.get(n.data.block); const f = n?.data.f ?? {}; const ran = trace?.nodes.get(v.id)?.out; const from = `${v.title}${v.name ? ` ${v.name}` : ''}`;
    const given = new Set(def?.gives ?? []); const own = def?.saveAs ? f.saveAs || def.saveAs : def?.type === 'tool.var' ? f.name : null; const vars = def?.kind === 'trigger' ? { ...sample(def, f), ...(ran ?? {}) } : own ? { [own]: ran } : {};
    for (const path of v.paths) {
      const [root, ...rest] = path.split('.'); const leaf = rest.join('.'); const example = at(vars, path);
      if (v.id === 'error') { put('results', 'error', 'What went wrong', { path, label: leaf === 'message' ? 'The reason' : 'The block that failed' }); continue; }
      if (root === 'member' && given.has('user')) continue; // the same person
      if (root === 'options') { const [name, ...more] = rest; const o = (f.options ?? []).find((x) => x.name === name); put('options', `${v.id}options`, f.name ? `/${String(f.name).replace(/^\//, '')}` : from, { path: TAKEN.includes(name) || results.has(name) ? path : rest.join('.'), also: path, example, label: more.length ? `${tidy(name)}: ${low(LEAF[more.join('.')] ?? more.join(' '))}` : tidy(name) }); continue; }
      if (root === 'body') { const last = heard[f.name]; if (last) for (const [p, x] of insides(last.body).slice(0, 80)) put('results', `${v.id}body`, `What ${f.name} sent last`, { path: p, example: x, label: tidy(p.split('.').slice(1).join(' ') || 'everything') }); else { put('results', `${v.id}body`, from, { path: 'body', label: 'Everything it sent' }); by.results.tip = 'Send something to the webhook once, and every part of it shows here.'; } continue; }
      if (root === 'input') { put('options', `${v.id}input`, `Function ${f.name ?? ''}`, { path, example, label: leaf ? tidy(leaf) : 'What it was given' }); continue; }
      if (root === 'fields') { put('options', `${v.id}fields`, from, { path, example, label: leaf ? tidy(leaf) : 'Everything filled in' }); continue; }
      const cat = root === own ? 'results' : KIND[root] ?? (root === 'locale' || root === 'now' ? 'more' : 'results');
      put(cat, `${v.id}${root}`, root === own ? from : ROOT[root] ?? from, { path, example, label: LEAF[leaf || root] ?? tidy(leaf || root) });
    }
    if (def?.type === 'start.command' && !(f.options ?? []).some((o) => o.type === 'user')) by.options.tip = `To let people pick someone, add an option of the type "user" to /${f.name || 'your command'}. It then shows here.`;
  }
  if (!all.some((v) => blocks.get(page.nodes.find((n) => n.id === v.id)?.data.block)?.kind === 'trigger')) by.options.tip = "This block isn't joined to a start yet. Pull a wire from your command to it, and the command's values show here.";
  // Saved data: what is stored already, plus every name a block here will store.
  const names = [...kept, ...pages.flatMap((p) => p.nodes.filter((n) => /^data\.(set|add|push|get)$/.test(n.data.block) && n.data.f.name).map((n) => ({ name: n.data.f.name, scope: n.data.f.scope || 'member' })))];
  for (const { name, scope } of names) if (!/[.|{}]/.test(name)) put('saved', scope, WHOSE[scope], { path: `saved.${scope}.${name}`, label: tidy(name) });
  by.saved.tip = by.saved.groups.length ? 'For someone else, use a "Get value" block and fill in Whose.' : 'A "Save value" or "Add to number" block makes these. You can then use them in any field.';
  put('more', 'bot', 'The bot', { path: 'bot.name', label: 'Name' }); put('more', 'bot', 'The bot', { path: 'bot.mention', label: 'Mention' }); put('more', 'bot', 'The bot', { path: 'bot.id', label: 'ID' }); put('more', 'time', 'Time', { path: 'now', label: 'The time now, for "Show it"', example: Math.floor(Date.now() / 1000) });
  for (const s of secrets) put('secrets', 's', '', { path: `secret.${s}`, label: s });
  return cats.filter((c) => c.groups.length || c.tip);
}
