import crypto from 'node:crypto';
import { MessageFlags } from 'discord.js';
import { BLOCKS } from './blocks/index.js';
import { render, show } from './template.js';
import { BREAK, STOP } from './signals.js';
import { DryStore, SCOPES, fileIn } from './store.js';
import { download } from './net.js';
import * as P from './public.js';
import { explain } from './permissions.js';

const MAX_STEPS = 1000; // a wire looped back on itself ends here
const ID = /^(?:<[@#][!&]?)?(\d{15,21})>?$/;
let nextRun = 1;

const isBlank = (v) => v === undefined || v === null || v === '';
const ID_KINDS = new Set(['channel', 'role', 'user']);

/** Fills in one block's fields. */
export function fill(fields, data, vars) {
  const out = {};
  for (const f of fields) {
    let v = data?.[f.key];
    if (f.kind === 'list') {
      const rows = Array.isArray(v) ? v : [];
      out[f.key] = rows.map((row) => fill(f.item, row, f.raw ? null : vars));
      continue;
    }
    if (v === undefined) v = f.default;
    if (f.kind === 'map') { out[f.key] = Object.fromEntries(Object.entries(v ?? {}).map(([k, x]) => [k, vars ? render(x, vars) : x])); continue; }
    if (vars && !f.raw) v = render(v, vars);
    if (f.kind === 'number' && !isBlank(v)) { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`"${f.label}" is "${show(v)}", not a number`); v = n; }
    if (f.kind === 'bool') v = v === true || v === 'true';
    if (ID_KINDS.has(f.kind) && v && typeof v === 'object' && !v.id) throw new Error(`"${f.label}" got something that is not a ${f.kind}`);
    const shown = !f.show || Object.entries(f.show).every(([k, want]) => want.includes(out[k] ?? data?.[k] ?? fields.find((x) => x.key === k)?.default));
    if (f.required && shown && isBlank(v)) throw new Error(`"${f.label}" is empty`);
    out[f.key] = v;
  }
  return out;
}

export const exitsOf = (d) => String(d?.exits ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10);

export function matches(pattern, value) {
  pattern = String(pattern); value = String(value);
  if (!pattern.endsWith('*')) return pattern === value ? '' : null;
  return value.startsWith(pattern.slice(0, -1)) ? value.slice(pattern.length - 1) : null;
}

const clip = (v) => { const s = JSON.stringify(v); return s === undefined ? null : s.length > 4000 ? `${s.slice(0, 4000)}… (cut)` : JSON.parse(s); };

/** An option called lynchar is also just {{lynchar}}, and {{lynchar.name}} when it's a person.
 *  The command's own name works too: {{lynch.lynchar}}, or {{lynch.name}} when it asks for one person. */
function commandVars(start, vars) {
  if (start.type !== 'start.command' || !vars.options || !start.data?.name) return {};
  const people = (start.data.options ?? []).filter((o) => o.type === 'user' && o.name); const one = people.length === 1 ? vars.options[people[0].name] : null;
  return { [String(start.data.name).trim().replace(/^\//, '').toLowerCase().replace(/\s+/g, '_')]: { ...one, ...vars.options }, ...vars.options };
}

/** One journey through the wires. */
export class Run {
  constructor(bot, { page, node, vars, interaction = null, source = null, dry = false }) {
    Object.assign(this, { bot, page, start: node, vars, interaction, source, dry, client: bot.client, voice: bot.voice, steps: 0, depth: 0 });
    this.store = dry ? new DryStore(bot.store) : bot.store;
    this.abort = new AbortController(); this.signal = this.abort.signal;
    this.lock = Promise.resolve();
    this.record = { id: nextRun++, page: page.id, start: node.id, title: BLOCKS.get(node.type).title, name: node.data?.name ?? node.data?.id ?? '', at: Date.now(), status: 'running', dry, who: vars.user?.name ?? null, steps: [] };
  }
  allVars() { const me = this.client?.user; return { now: Math.floor(Date.now() / 1000), bot: P.user(me) ?? { name: this.bot.settings.name }, ...commandVars(this.start, this.vars), ...this.vars, secret: this.bot.secrets, saved: this.saved }; }
  /** {{saved.member.xp}}: reads stored data only when a template asks for it. */
  saved = new Proxy({}, { getOwnPropertyDescriptor: (_, scope) => (SCOPES.includes(scope) ? { configurable: true, enumerable: true, value: null } : undefined), get: (_, scope) => (SCOPES.includes(scope) ? new Proxy({}, { getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true, value: null }), get: (__, name) => (typeof name === 'string' ? this.savedValue(name, scope) : undefined) }) : undefined) });
  savedValue(name, scope) { const { user, server, channel } = this.vars; const owner = { member: user?.id && server?.id && `${server.id}:${user.id}`, user: user?.id, server: server?.id, channel: channel?.id, global: '-' }[scope]; return owner ? this.store.get(name, scope, owner) : undefined; }
  mask(v) {
    let s = JSON.stringify(v); if (s === undefined) return null;
    for (const secret of Object.values(this.bot.secrets)) if (secret.length > 3) s = s.replaceAll(JSON.stringify(secret).slice(1, -1), '•••');
    return clip(JSON.parse(s));
  }
  step(node, more) {
    const s = { n: this.record.steps.length + 1, node: node.id, title: BLOCKS.get(node.type)?.title ?? node.type, ...more };
    if (this.record.steps.length < 300) this.record.steps.push(s);
    this.bot.emit('step', { run: this.record.id, page: this.record.page, dry: this.dry, step: s });
  }
  note(text) { this.bot.log(text, this.record.id); }

  async go() {
    this.bot.emit('run', { ...this.record, steps: [] });
    this.startAck();
    this.step(this.start, { in: null, out: this.mask(this.vars), port: 'next', ms: 0 });
    try { await this.follow(this.page, this.start.id, 'next'); this.record.status = 'ok'; } catch (e) {
      if (e === STOP || e === BREAK) this.record.status = 'ok';
      else { this.record.status = this.signal.aborted ? 'stopped' : 'failed'; this.record.error = e.message; }
    }
    clearTimeout(this.ackTimer);
    await this.finish().catch((e) => this.note(`Could not finish the reply: ${e.message}`));
    this.record.ms = Date.now() - this.record.at;
    if (this.dry) this.store.close();
    this.abort.abort();
    this.bot.emit('run', { ...this.record, steps: undefined });
    return this.record;
  }
  async follow(page, id, port) {
    const next = page.edges.filter((e) => e.source === id && (e.sourceHandle ?? 'next') === port)
      .map((e) => page.nodes.find((n) => n.id === e.target)).filter(Boolean).sort((a, b) => a.position.y - b.position.y);
    for (const node of next) await this.exec(page, node); // top wire first
    return next.length;
  }
  async exec(page, node) {
    if (this.signal.aborted) throw new Error('The bot was stopped');
    if (++this.steps > MAX_STEPS) throw new Error(`Stopped after ${MAX_STEPS} blocks. There is probably a loop in the wires.`);
    const def = BLOCKS.get(node.type);
    if (!def || def.kind === 'trigger') throw new Error(`"${node.type}" cannot run here`);
    const t = performance.now(); const ms = () => Math.round((performance.now() - t) * 10) / 10;
    let cfg = null; let res;
    this.node = node;
    try {
      cfg = fill(def.fields, node.data, this.allVars());
      if (this.dry && def.discord) res = { port: def.dryPort, result: def.saveAs ? this.pretend(def, cfg) : undefined };
      else res = await def.run(cfg, this, (port) => this.follow(page, node.id, port));
    } catch (e) {
      if (e === STOP || e === BREAK) { this.step(node, { in: this.mask(cfg), port: null, ms: ms() }); throw e; }
      if (e.handled) throw e; // failed deeper inside a loop body
      const why = explain(e, node.type, this.client?.guilds.cache.get(this.vars.server?.id)?.members.me);
      this.step(node, { in: this.mask(cfg), error: why, port: 'error', ms: ms() });
      this.vars.error = { message: why, block: def.title };
      if (!this.signal.aborted && await this.follow(page, node.id, 'error')) return;
      throw Object.assign(new Error(`${def.title}: ${why}`), { handled: true });
    }
    const port = res?.port ?? def.ports[0] ?? null;
    if (res && 'result' in res && def.saveAs) this.vars[node.data?.saveAs || def.saveAs] = res.result;
    this.step(node, { in: this.mask(cfg), out: this.mask(res?.result), port, ms: ms() });
    if (port) await this.follow(page, node.id, port);
  }
  /** Stand-in results so a test run can carry on without touching Discord. */
  pretend(def, cfg) {
    const id = '100000000000000000';
    if (/list|search|members|bans|invites|entries|events|sounds|webhooks|emojis|servers|channels|messages|threads|templates|integrations|roles|purchases|rules|stickers|votes/.test(def.saveAs)) return [];
    if (def.saveAs === 'queue') return { now: null, position: 0, tracks: [], length: 0, text: 'The queue is empty' };
    return { id, name: show(cfg.name ?? cfg.title ?? 'example'), mention: `<#${id}>`, content: show(cfg.content), url: 'https://discord.com', author: this.vars.user, user: this.vars.user, values: [], extra: '', code: 'example' };
  }
  fn(name) { const t = this.bot.triggers.find((x) => x.node.type === 'start.function' && x.node.data?.name === name); if (!t) throw new Error(`There is no function called "${name}"`); return t; }
  /** A function that asks for things by name gets them as {{input.name}}. An older one has a single {{input}}. */
  inputFor(t, given, single) { const asks = (t.node.data?.inputs ?? []).filter((x) => x.name); return asks.length ? Object.fromEntries(asks.map((x) => [x.name, given?.[x.name] ?? null])) : single; }
  async call(name, given, single) {
    const found = this.fn(name); const exits = exitsOf(found.node.data);
    if (++this.depth > 20) throw new Error('Functions are calling each other in a circle');
    const { vars, node } = this; this.returned = undefined;
    this.vars = { ...vars, input: this.inputFor(found, given, single) };
    try { await this.follow(found.page, found.node.id, 'next'); } catch (e) { if (e !== STOP) throw e; } finally { this.vars = vars; this.node = node; this.depth--; }
    const r = this.returned; this.returned = undefined; const result = r?.value ?? null; if (!exits.length) return { result };
    if (!exits.includes(r?.exit)) throw new Error(`"${name}" ended without choosing ${exits.join(' or ')}. End it with "Return a value".`);
    return { result, port: `exit:${r.exit}` };
  }
  plan(name, given, single, at) {
    const found = this.fn(name); const { user, member, channel, server } = this.vars; const id = crypto.randomUUID().slice(0, 8); const unix = Math.floor(at / 1000);
    this.store.plan(id, Math.round(at), name, { user, member, channel, server, input: this.inputFor(found, given, single) });
    return { id, unix, relative: `<t:${unix}:R>`, full: `<t:${unix}:F>` };
  }

  // ---- finding things. IDs, mentions and names all work, so flows can move between servers.
  need(key) { if (!this[key]) throw new Error('This only works after a command, button, menu or form'); return this[key]; }
  idOf(v) { const raw = show(v?.id ?? v).trim(); const m = raw.match(ID); if (!m) throw new Error(`"${raw}" is not a user or an ID`); return m[1]; }
  async guild() {
    const id = this.vars.server?.id;
    const g = id ? this.client.guilds.cache.get(id) : this.client.guilds.cache.size === 1 ? this.client.guilds.cache.first() : null;
    if (!g) throw new Error(id ? 'The bot is not in that server' : 'This run is not tied to a server');
    return g;
  }
  async channel(v) {
    const raw = show(v?.id ?? v).trim(); const m = raw.match(ID);
    if (m) { const c = await this.client.channels.fetch(m[1]); if (c) return c; }
    if (!m) { const n = raw.replace(/^#/, '').toLowerCase(); const c = (await this.guild()).channels.cache.find((x) => x.name.toLowerCase() === n); if (c) return c; }
    throw new Error(`There is no channel "${raw}"`);
  }
  /** By its exact name, a mention or an ID. Null when there is none. */
  async findRole(v) {
    const raw = show(v?.id ?? v).trim(); const g = await this.guild(); const n = raw.replace(/^@/, '').toLowerCase(); if (!n) return null;
    const id = raw.match(ID)?.[1];
    return g.roles.cache.find((x) => x.name.trim().toLowerCase() === n) ?? (id ? await g.roles.fetch(id).catch((e) => { if (e.code === 10011) return null; throw e; }) : null) ?? null;
  }
  async role(v) { const r = await this.findRole(v); if (!r) throw new Error(`There is no role "${show(v?.id ?? v).trim()}"`); return r; }
  async member(v) { return (await this.guild()).members.fetch(this.idOf(v)); }
  async user(v) { return this.client.users.fetch(this.idOf(v)); }
  async message(ch, id) { return (await this.channel(ch)).messages.fetch(show(id?.id ?? id).split('/').at(-1)); }
  async attachment(from, name) {
    const src = show(from?.url ?? from).trim();
    if (!src) throw new Error('A file has no address');
    if (/^https?:\/\//i.test(src)) {
      const r = await download(src, { signal: this.signal });
      if (r.status >= 400) throw new Error(`The file address answered ${r.status}`);
      return { attachment: r.body, name: show(name) || from?.name || decodeURIComponent(new URL(src).pathname.split('/').at(-1)) || 'file' };
    }
    return { attachment: fileIn(this.bot.filesDir, src), name: show(name) || src.split('/').at(-1) };
  }
  track(from, title, by) {
    const src = show(from?.url ?? from).trim();
    if (/^https?:\/\//i.test(src)) return { kind: 'url', url: src, title: title || from?.name || decodeURIComponent(new URL(src).pathname.split('/').at(-1) || src), by };
    return { kind: 'file', path: fileIn(this.bot.filesDir, src), title: title || src, by };
  }
  matches = matches;

  // ---- waiting
  sleep(ms) { return new Promise((ok, no) => { const t = setTimeout(ok, ms); this.signal.addEventListener('abort', () => { clearTimeout(t); no(new Error('The bot was stopped')); }, { once: true }); }); }
  waitFor(event, test, seconds) {
    return new Promise((resolve, reject) => {
      const w = { event, test, done: (x) => { clearTimeout(t); this.bot.waiters.delete(w); resolve(x); } };
      const t = setTimeout(() => w.done(null), Math.min(Math.max(seconds, 1), 86400) * 1000);
      this.bot.waiters.add(w);
      this.signal.addEventListener('abort', () => { clearTimeout(t); this.bot.waiters.delete(w); reject(new Error('The bot was stopped')); }, { once: true });
    });
  }

  // ---- answering interactions. Discord drops an interaction after 3 seconds, so
  // a slow flow is acknowledged automatically. The lock keeps that from racing a real reply.
  locked(fn) { const p = this.lock.then(fn); this.lock = p.catch(() => {}); return p; }
  startAck() {
    const i = this.interaction; this.silentAck = false;
    if (!i || this.dry || i.isAutocomplete()) return;
    this.ackTimer = setTimeout(() => this.locked(async () => {
      if (i !== this.interaction || i.deferred || i.replied) return;
      if (i.isMessageComponent()) { await i.deferUpdate(); this.silentAck = true; } else await i.deferReply(this.bot.repliesPrivately(this.page, this.start.id) ? { flags: MessageFlags.Ephemeral } : {});
      this.autoAcked = true;
    }).catch((e) => this.note(`Could not acknowledge in time: ${e.message}`)), 2000);
  }
  adopt(interaction) { clearTimeout(this.ackTimer); const old = this.interaction; this.interaction = interaction; this.autoAcked = false; if (old && !old.replied && !old.deferred && !old.isAutocomplete()) this.closeOut(old).catch(() => {}); this.startAck(); }
  reply(msg, priv) {
    const i = this.interaction;
    if (!i) {
      const m = this.source;
      if (!m) throw new Error('There is nothing to reply to. Use "Send message" instead.');
      return m.reply({ ...msg, failIfNotExists: false });
    }
    if (i.isAutocomplete()) throw new Error('Typing suggestions can only be answered with "Show suggestions"');
    return this.locked(async () => {
      const flags = (msg.flags ?? 0) | (priv ? MessageFlags.Ephemeral : 0);
      if (i.deferred && !i.replied && !this.silentAck) return i.editReply({ ...msg, flags: (msg.flags ?? 0) & MessageFlags.IsComponentsV2 || undefined });
      if (i.replied || i.deferred) return i.followUp({ ...msg, flags });
      const r = await i.reply({ ...msg, flags, withResponse: true });
      return r.resource?.message;
    });
  }
  update(msg) {
    const i = this.need('interaction');
    if (!i.isMessageComponent() && !(i.isModalSubmit() && i.isFromMessage())) throw new Error('Only buttons, menus and the forms they open have a message to change');
    return this.locked(async () => { if (!i.deferred && !i.replied) return i.update(msg); return this.silentAck ? i.editReply(msg) : i.message.edit(msg); });
  }
  defer(priv) { const i = this.need('interaction'); return this.locked(async () => { if (!i.deferred && !i.replied) await i.deferReply(priv ? { flags: MessageFlags.Ephemeral } : {}); }); }
  form(modal) {
    const i = this.need('interaction');
    if (i.isModalSubmit()) throw new Error('Discord does not allow a form straight after a form. Put a button in between.');
    return this.locked(async () => {
      if (i.deferred || i.replied) throw new Error(this.autoAcked ? 'The flow took over 2 seconds before opening the form, which is too late for Discord' : 'A form has to be the first answer');
      await i.showModal(modal);
    });
  }
  /** Whoever runs the server also gets the reason, where only they can see it. */
  excuse(i) { return i.memberPermissions?.has('ManageGuild') && this.record.error ? `Something went wrong.\n${this.mask(this.record.error)}`.slice(0, 1900) : 'Something went wrong.'; }
  async closeOut(i, failed) {
    if (i.isMessageComponent()) return failed ? i.reply({ content: this.excuse(i), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } }) : i.deferUpdate();
    return i.reply({ content: failed ? this.excuse(i) : 'Done.', allowedMentions: { parse: [] }, flags: MessageFlags.Ephemeral });
  }
  finish() {
    const i = this.interaction; const failed = this.record.status !== 'ok';
    if (!i || this.dry) return Promise.resolve();
    return this.locked(async () => {
      if (i.isAutocomplete()) { if (!i.responded) await i.respond([]); return; }
      if (!i.deferred && !i.replied) return this.closeOut(i, failed);
      if (i.deferred && !i.replied && !this.silentAck) {
        if (!failed) return i.deleteReply();
        const text = this.excuse(i); if (i.ephemeral) return i.editReply({ content: text, allowedMentions: { parse: [] } });
        await i.editReply('Something went wrong.'); if (text.includes('\n')) await i.followUp({ content: this.mask(this.record.error).slice(0, 1900), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      }
    });
  }
}

export const optionValue = (o) => (o.user ? P.member(o.member) ?? P.user(o.user) : o.channel ? P.channel(o.channel) : o.role ? P.role(o.role) : o.attachment ? P.file(o.attachment) : o.value);
