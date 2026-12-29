import { ApplicationCommandOptionType as T, ApplicationCommandType, InteractionContextType, PermissionFlagsBits } from 'discord.js';
import { BLOCKS } from './blocks/index.js';
import { OPTION_TYPES } from './blocks/starts.js';
import { schedule } from './when.js';
import { fill } from './engine.js';

const NAME = /^[-_\p{L}\p{N}]{1,32}$/u;
const optionName = (n) => { const s = String(n ?? '').trim(); if (!NAME.test(s) || s !== s.toLowerCase()) throw new Error(`"${s}" cannot be a name. Use 1 to 32 lower-case letters, numbers, - or _`); return s; };

function option(o) {
  const type = OPTION_TYPES[o.type ?? 'text']; const out = { type, name: optionName(o.name), description: o.description || o.name, required: !!o.required };
  const has = (v) => v !== undefined && v !== '' && v !== null;
  if ([T.String, T.Integer, T.Number].includes(type)) {
    if (o.autocomplete) out.autocomplete = true;
    else if (o.choices) out.choices = String(o.choices).split(',').map((c) => c.trim()).filter(Boolean).slice(0, 25).map((c) => ({ name: c, value: type === T.String ? c : Number(c) }));
    const [lo, hi] = type === T.String ? ['minLength', 'maxLength'] : ['minValue', 'maxValue'];
    if (has(o.min)) out[lo] = o.min; if (has(o.max)) out[hi] = o.max;
  }
  return out;
}

/** Turns the start blocks into the list Discord wants, plus anything wrong with them. */
export function commands(flow) {
  const tree = new Map(); const issues = []; const seen = new Set(); const plain = new Set();
  for (const page of flow.pages) for (const node of page.nodes) {
    if (!['start.command', 'start.userMenu', 'start.messageMenu'].includes(node.type)) continue;
    try {
      const c = fill(BLOCKS.get(node.type).fields, node.data, null);
      const key = `${node.type}:${node.type === 'start.command' ? String(c.name).trim().toLowerCase() : String(c.name).trim()}`;
      if (seen.has(key)) throw new Error(`There are two "${c.name}" commands`); seen.add(key);
      const top = { defaultMemberPermissions: c.permission && c.permission !== 'everyone' ? PermissionFlagsBits[c.permission] : null, contexts: c.dms ? [InteractionContextType.Guild, InteractionContextType.BotDM] : [InteractionContextType.Guild], nsfw: !!c.nsfw };
      if (node.type !== 'start.command') { const name = c.name.trim(); if (name.length > 32) throw new Error('A menu label can be 32 characters'); tree.set(key, { type: node.type === 'start.userMenu' ? ApplicationCommandType.User : ApplicationCommandType.Message, name, ...top }); continue; }
      const path = c.name.trim().replace(/^\//, '').toLowerCase().split(/\s+/).map(optionName);
      if (path.length > 3) throw new Error('A command can be three words at most');
      const options = c.options.map(option).sort((a, b) => b.required - a.required); // Discord wants required ones first
      if (new Set(options.map((o) => o.name)).size !== options.length) throw new Error('Two options have the same name');
      if (options.length > 25) throw new Error('A command can have 25 options');
      const description = (c.description || path.at(-1)).slice(0, 100);
      if (path.length === 1) {
        if (tree.has(path[0])) throw new Error(`"/${path[0]}" is also used with subcommands, so Discord will not show it by itself`);
        plain.add(path[0]); tree.set(path[0], { type: ApplicationCommandType.ChatInput, name: path[0], description, options, ...top });
      } else {
        const root = tree.get(path[0]) ?? { type: ApplicationCommandType.ChatInput, name: path[0], description: path[0], options: [], ...top };
        if (plain.has(path[0])) throw new Error(`"/${path[0]}" is also a command by itself, so it cannot have subcommands`);
        let at = root;
        if (path.length === 3) { let g = root.options.find((o) => o.name === path[1]); if (!g) root.options.push(g = { type: T.SubcommandGroup, name: path[1], description: path[1], options: [] }); if (g.type !== T.SubcommandGroup) throw new Error(`"${path[1]}" is already a subcommand`); at = g; } else if (root.options.some((o) => o.name === path[1])) throw new Error(`"${path[1]}" is already a subcommand group`);
        at.options.push({ type: T.Subcommand, name: path.at(-1), description, options });
        tree.set(path[0], root);
      }
    } catch (e) { issues.push({ page: page.id, node: node.id, level: 'error', message: e.message }); }
  }
  return { list: [...tree.values()], issues };
}

export function validate(flow) {
  const { issues } = commands(flow); const seenFns = new Set(); const functions = new Set(flow.pages.flatMap((p) => p.nodes.filter((n) => n.type === 'start.function').map((n) => n.data?.name)));
  for (const page of flow.pages) {
    const into = new Set(page.edges.map((e) => e.target)); const from = new Set(page.edges.map((e) => e.source));
    for (const node of page.nodes) {
      const def = BLOCKS.get(node.type); const add = (message, level = 'error') => issues.push({ page: page.id, node: node.id, level, message });
      if (!def) { add(`This version of OSBot has no "${node.type}" block`); continue; }
      const d = node.data ?? {};
      const shown = (f) => !f.show || Object.entries(f.show).every(([k, w]) => w.includes(d[k] ?? def.fields.find((x) => x.key === k)?.default));
      for (const f of def.fields) { const v = d[f.key] === undefined ? f.default : d[f.key]; if (f.required && f.kind !== 'list' && shown(f) && (v === undefined || v === '') && !issues.some((i) => i.node === node.id)) add(`"${f.label}" is empty`); }
      if (def.kind === 'trigger') { if (!from.has(node.id)) add('Nothing is connected to this start', 'warning'); } else if (!into.has(node.id)) add('No wire leads here, so it never runs', 'warning');
      if (node.type === 'start.schedule') { try { schedule(fill(def.fields, d, null)); } catch (e) { add(e.message); } }
      if (node.type === 'start.function' && d.name) { if (seenFns.has(d.name)) add(`There are two functions called "${d.name}", so only the first one runs`); seenFns.add(d.name); }
      if (['logic.call', 'logic.later'].includes(node.type) && d.name && !String(d.name).includes('{{') && !functions.has(d.name)) add(`There is no function called "${d.name}"`);
    }
  }
  return issues;
}

/** Discord names a rejected command by its place in the list. Returns [index, reason] pairs, or none if it's about something else. */
export function rejected(raw) {
  const first = (o, at = []) => { if (Array.isArray(o?._errors) && o._errors[0]) return `${at.filter((k) => !/^\d+$/.test(k)).join(' ')}: ${o._errors[0].message}`; for (const [k, v] of Object.entries(o ?? {})) if (v && typeof v === 'object') { const x = first(v, [...at, k]); if (x) return x; } return ''; };
  return Object.entries(raw?.errors ?? {}).filter(([k]) => /^\d+$/.test(k)).map(([k, v]) => [Number(k), first(v) || 'Discord did not accept it']);
}

/** Rejects anything that is not a flow before it reaches disk. */
export function checkShape(flow) {
  const str = (v, max = 100) => typeof v === 'string' && v.length > 0 && v.length <= max;
  const ok = flow && Array.isArray(flow.pages) && flow.pages.length > 0 && flow.pages.every((p) => p && str(p.id) && str(p.name) && Array.isArray(p.nodes) && Array.isArray(p.edges)
    && p.nodes.every((n) => n && str(n.id) && str(n.type) && Number.isFinite(n.position?.x) && Number.isFinite(n.position?.y))
    && p.edges.every((e) => e && str(e.id, 300) && str(e.source) && str(e.target)));
  if (!ok) throw Object.assign(new Error('That is not an OSBot flow'), { status: 400 });
  return { version: 1, pages: flow.pages.map((p) => ({ id: p.id, name: p.name, nodes: p.nodes.map((n) => ({ id: n.id, type: n.type, position: { x: n.position.x, y: n.position.y }, data: n.data ?? {} })), edges: p.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? 'next' })) })) };
}
