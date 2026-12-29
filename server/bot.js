import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ApplicationCommandType, ChannelFlags, Client, GatewayIntentBits, InteractionContextType, Partials } from 'discord.js';
import { BLOCKS } from './blocks/index.js';
import { PRIVILEGED } from './blocks/events.js';
import { clock, schedule } from './when.js';
import { Run, fill, matches, optionValue } from './engine.js';
import { Store, readJson, writeJson } from './store.js';
import { Voice } from './voice.js';
import { bits, lacking, needed, say } from './permissions.js';
import { checkShape, commands, rejected, validate } from './validate.js';
import * as P from './public.js';

const PRIVILEGED_NAMES = { GuildMembers: 'Server Members Intent', GuildPresences: 'Presence Intent', MessageContent: 'Message Content Intent' };
const KEEP_RUNS = 50; const MAX_ACTIVE = 200;

/** A bot is one folder: flow.json, data.db, files/, plus settings and secrets that are never exported. */
export class Bot {
  constructor(id, dir, broadcast) {
    Object.assign(this, { id, dir, broadcast, client: null, status: 'off', error: null, runs: [], active: new Set(), waiters: new Set(), heard: new Map(), triggers: [], timers: [], count: { runs: 0, failed: 0 } });
    this.filesDir = path.join(dir, 'files'); fs.mkdirSync(this.filesDir, { recursive: true });
    this.settings = readJson(path.join(dir, 'settings.json'), { name: id, testServer: '', autostart: false });
    this.private = readJson(path.join(dir, 'secrets.json'), { token: '', values: {} });
    this.flow = readJson(path.join(dir, 'flow.json'), { version: 1, pages: [{ id: 'main', name: 'Main', nodes: [], edges: [] }] });
    this.rev = 1;
    this.store = new Store(path.join(dir, 'data.db'), (change) => this.emit('data', change));
    this.voice = new Voice(this);
    this.index();
  }
  get secrets() { return this.private.values; }
  emit(type, data) { this.broadcast({ type, bot: this.id, data }); }
  log(text, run) { this.emit('log', { at: Date.now(), text: String(text).slice(0, 2000), run }); }
  setStatus(status, error = null) { this.status = status; this.error = error; this.emit('status', this.summary()); }
  summary() {
    const u = this.client?.user; const want = needed(this.used);
    const short = [...(this.client?.guilds.cache.values() ?? [])].map((g) => ({ server: g.name, names: say(lacking(g.members.me, want)) })).filter((x) => x.names.length);
    return { id: this.id, name: this.settings.name, status: this.status, error: this.error, user: u ? { name: u.displayName, avatar: u.displayAvatarURL({ size: 128 }), id: u.id } : this.settings.lastUser ?? null, servers: this.client?.guilds.cache.size ?? 0, hasToken: !!this.token, testServer: this.settings.testServer, autostart: this.settings.autostart, needs: this.intents().filter((i) => PRIVILEGED.includes(i)).map((i) => PRIVILEGED_NAMES[i]), foreign: this.foreign ?? null, commandState: this.commandState ?? null, since: this.since ?? null, runs: this.count.runs, failed: this.count.failed, permissions: bits(want), short };
  }
  /** For its card: a small picture of its biggest page. */
  card() {
    const page = this.flow.pages.reduce((a, b) => (b.nodes.length > a.nodes.length ? b : a)); const nodes = page.nodes.slice(0, 60); const at = new Map(nodes.map((n, i) => [n.id, i]));
    return { ...this.summary(), pages: this.flow.pages.length, commands: commands(this.flow).list.length, edited: fs.statSync(path.join(this.dir, 'flow.json'), { throwIfNoEntry: false })?.mtimeMs ?? null, look: { nodes: nodes.map((n) => [Math.round(n.position.x), Math.round(n.position.y), n.type]), wires: page.edges.filter((e) => at.has(e.source) && at.has(e.target)).map((e) => [at.get(e.source), at.get(e.target)]) } };
  }
  get token() { return this.private.token || (this.id === 'main' ? process.env.DISCORD_TOKEN : '') || ''; }
  saveSettings(patch) { Object.assign(this.settings, patch); writeJson(path.join(this.dir, 'settings.json'), this.settings); this.emit('status', this.summary()); }
  savePrivate() { writeJson(path.join(this.dir, 'secrets.json'), this.private, 0o600); }

  // ---- flow
  index() {
    this.triggers = []; this.used = new Set();
    for (const page of this.flow.pages) for (const node of page.nodes) {
      const def = BLOCKS.get(node.type); if (!def) continue;
      this.used.add(node.type);
      if (def.kind === 'trigger') this.triggers.push({ page, node, def });
    }
  }
  uses(type) { return this.used.has(type); }
  intents() { const s = new Set(['Guilds']); for (const t of this.used) for (const i of BLOCKS.get(t).intents) s.add(i); return [...s].sort(); }
  /** Saves and switches over live. Only a change in what the bot listens to needs a reconnect. */
  async setFlow(input) {
    const flow = checkShape(input); const before = this.intents().join();
    writeJson(path.join(this.dir, 'flow.json'), flow);
    this.flow = flow; this.rev++; this.index();
    this.emit('flow', { rev: this.rev }); this.emit('status', this.summary());
    let sent = 'off';
    if (this.status === 'on') {
      const send = this.intents().join() !== before ? this.stop().then(() => this.start()) : (this.schedule(), this.register());
      const work = send.then(() => 'sent', (e) => { this.log(`Commands were not updated: ${e.message}`); return 'failed'; });
      sent = await Promise.race([work, new Promise((ok) => setTimeout(ok, 5000, 'sending').unref())]); // Discord can make us wait, a save shouldn't
    }
    return { rev: this.rev, issues: validate(flow), sent, commandState: this.commandState ?? null, since: this.since ?? null, runs: this.count.runs, failed: this.count.failed };
  }
  repliesPrivately(page, from) {
    const seen = new Set(); const queue = [from];
    while (queue.length) {
      const id = queue.shift(); if (seen.has(id)) continue; seen.add(id);
      const n = page.nodes.find((x) => x.id === id);
      if (n && ['msg.reply', 'msg.layout', 'int.defer'].includes(n.type) && n.data?.private) return true;
      for (const e of page.edges) if (e.source === id) queue.push(e.target);
    }
    return false;
  }

  // ---- lifecycle
  async start() {
    if (this.status === 'on' || this.status === 'starting') return;
    if (!this.token) throw Object.assign(new Error('Add the bot token first'), { status: 400 });
    this.setStatus('starting');
    const listens = this.intents();
    const client = this.client = new Client({
      intents: listens.map((i) => GatewayIntentBits[i]),
      partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.User, Partials.GuildMember, Partials.ThreadMember, Partials.GuildScheduledEvent],
      allowedMentions: { parse: ['users'] },
      ...(process.env.DISCORD_API ? { rest: { api: process.env.DISCORD_API } } : {}), // tests point this at a fake Discord
    });
    const events = new Set([...BLOCKS.values()].map((b) => b.event).filter((e) => e && !e.startsWith('voice:')));
    for (const e of events) client.on(e, (...args) => this.dispatch(e, args).catch((err) => this.log(`${e}: ${err.message}`)));
    for (const e of ['roleUpdate', 'guildMemberUpdate', 'guildCreate', 'guildDelete']) client.on(e, (_, now) => { if (this.status === 'on' && (e !== 'guildMemberUpdate' || now.id === client.user.id)) this.emit('status', this.summary()); });
    client.on('invalidated', () => { this.stop().then(() => this.setStatus('off', 'Discord ended the session. The token may have been reset.')); });
    const ready = new Promise((ok) => client.once('clientReady', ok));
    try { await client.login(this.token); await ready; } catch (e) {
      if (this.client !== client) return;
      await client.destroy().catch(() => {}); this.client = null;
      const lasting = /disallowed intents|invalid token/i.test(e.message);
      const text = /disallowed intents/i.test(e.message) ? `Turn on ${this.intents().filter((i) => PRIVILEGED.includes(i)).map((i) => PRIVILEGED_NAMES[i]).join(' and ')} for this bot in the Discord Developer Portal, under Bot.` : /invalid token/i.test(e.message) ? 'Discord did not accept the token.' : e.message;
      this.setStatus('off', text); throw Object.assign(new Error(text), { status: 400, lasting });
    }
    if (this.client !== client) return void client.destroy();
    const u = client.user; this.settings.lastUser = { name: u.displayName, avatar: u.displayAvatarURL({ size: 128 }), id: u.id };
    this.since = Date.now(); this.count = { runs: 0, failed: 0 };
    this.saveSettings({ running: true }); this.setStatus('on'); this.schedule();
    if (this.intents().join() !== listens.join()) { await this.stop(); return this.start(); } // saved while it was connecting
    await this.register().catch((e) => this.log(`Commands were not updated: ${e.message}`));
  }
  async stop() {
    for (const t of this.timers) clearInterval(t); this.timers = [];
    for (const r of [...this.active]) r.abort.abort();
    this.voice.close(); this.since = null;
    const c = this.client; this.client = null; this.setStatus('off');
    await c?.destroy();
  }
  /** After OSBot itself restarted. The internet may not be back yet, so it keeps trying. */
  async resume() {
    try { await this.start(); } catch (e) { console.error(`${this.id}: ${e.message}`); if (!e.lasting && !this.closed) this.retry = setTimeout(() => this.resume(), 30_000); }
  }
  async close() { this.closed = true; clearTimeout(this.retry); await this.stop(); this.store.close(); }

  /** One at a time, so two quick saves can't finish in the wrong order. */
  register(again = false) { const p = (this.sending ?? Promise.resolve()).then(() => this.sendCommands(again)); this.sending = p.catch(() => {}); return p; }

  /** Discord replaces the whole command list at once, so this only sends when something changed. */
  async sendCommands(again) {
    if (this.status !== 'on') return; const client = this.client; const me = client.user.id;
    const built = commands(this.flow); let { list } = built; const app = client.application; const target = this.settings.testServer || 'global'; const guildId = target === 'global' ? undefined : target;
    const skipped = built.issues.filter((i) => i.level === 'error').map((i) => ({ name: this.flow.pages.find((p) => p.id === i.page)?.nodes.find((n) => n.id === i.node)?.data.name || 'No name', reason: i.message }));
    const done = (bad, at = Date.now()) => { this.commandState = { live: list.map((c) => ({ name: c.type === ApplicationCommandType.ChatInput ? `/${c.name}` : c.name, adult: c.nsfw, dms: c.contexts.includes(InteractionContextType.BotDM) })), bad: [...skipped, ...bad], at, where: guildId ? client.guilds.cache.get(guildId)?.name ?? 'the test server' : null }; this.emit('status', this.summary()); };
    const hash = crypto.createHash('sha256').update(JSON.stringify([me, target, list], (_, v) => (typeof v === 'bigint' ? String(v) : v))).digest('hex');
    if (hash === this.settings.commandHash && !again) return done([], this.commandState?.at ?? this.settings.commandsAt ?? Date.now());
    if (!this.settings.ownsCommands?.includes(`${me}:${target}`)) {
      const there = await app.commands.fetch({ guildId }); const mine = new Set(list.map((c) => c.name));
      const foreign = [...there.values()].filter((c) => !mine.has(c.name)).map((c) => c.name);
      if (foreign.length && !this.settings.replaceCommands) { this.foreign = foreign; this.emit('status', this.summary()); this.log(`This bot already has commands from another program (${foreign.join(', ')}). Confirm in Settings before OSBot replaces them.`); return; }
    }
    this.foreign = null; const bad = [];
    try { await app.commands.set(list, guildId); } catch (e) {
      // One command Discord won't take shouldn't hold back the others.
      const no = new Map(rejected(e.rawError)); if (!no.size) { this.commandState = { live: [], bad: [{ name: 'All commands', reason: e.message }], at: Date.now(), where: null }; this.emit('status', this.summary()); throw e; }
      for (const [i, reason] of no) bad.push({ name: list[i]?.name ?? 'A command', reason }); list = list.filter((_, i) => !no.has(i)); await app.commands.set(list, guildId);
    }
    for (const own of this.settings.ownsCommands ?? []) { const [who, where] = own.split(':'); if (who === me && where !== target) await app.commands.set([], where === 'global' ? undefined : where).catch(() => {}); }
    this.saveSettings({ commandHash: bad.length ? '' : hash, commandsAt: Date.now(), ownsCommands: [`${me}:${target}`], replaceCommands: false }); done(bad);
    this.log(`${list.length} command${list.length === 1 ? '' : 's'} sent to Discord ${guildId ? 'for the test server' : 'for every server'}`); for (const x of [...skipped, ...bad]) this.log(`Left out ${x.name}: ${x.reason}`);
  }

  // ---- running
  launch(t, vars, more = {}) {
    if (this.active.size >= MAX_ACTIVE) { this.log(`Skipped "${t.def.title}": ${MAX_ACTIVE} runs are already going`); return null; }
    const run = new Run(this, { page: t.page, node: t.node, vars, ...more });
    this.active.add(run); this.runs.unshift(run.record); this.runs.length = Math.min(this.runs.length, KEEP_RUNS);
    const done = run.go().finally(() => this.active.delete(run)); if (!run.dry) done.then((r) => { this.count.runs++; if (r.status === 'failed') this.count.failed++; }, () => {});
    done.catch((e) => this.log(e.message));
    return { record: run.record, done };
  }
  async dispatch(event, args) {
    for (const w of [...this.waiters]) if (w.event === event && w.test(args[0])) { w.done(args[0]); if (event === 'interactionCreate') return; }
    if (event === 'interactionCreate') this.interaction(args[0]);
    const hits = this.triggers.filter((t) => t.def.event === event); if (!hits.length) return;
    if (/^messageReaction(Add|Remove)$/.test(event)) { // old messages arrive as stubs
      if (args[0].message.partial) await args[0].message.fetch().catch(() => {});
      if (args[0].partial) await args[0].fetch().catch(() => {});
    }
    const vars = hits[0].def.map(...args);
    for (const t of hits) { const cfg = fill(t.def.fields, t.node.data, null); if (t.def.accepts(cfg, vars, this.client?.user?.id)) this.launch(t, structuredClone(vars), { source: event === 'messageCreate' ? args[0] : null }); }
  }
  internal(event, vars) { for (const t of this.triggers) if (t.def.event === event) this.launch(t, structuredClone(vars)); }
  interaction(i) {
    const base = { user: P.user(i.user), member: P.member(i.member), channel: P.channel(i.channel), server: P.server(i.guild), locale: i.locale };
    const starts = (type, test) => this.triggers.filter((t) => t.node.type === type && test(t.node.data ?? {}));
    const full = () => [i.commandName, i.options?.getSubcommandGroup?.(false), i.options?.getSubcommand?.(false)].filter(Boolean).join(' ');
    const clean = (s) => String(s ?? '').trim().replace(/^\//, '').replace(/\s+/g, ' ').toLowerCase();
    const flat = (l) => (l ?? []).flatMap((o) => (o.options && o.type < 3 ? flat(o.options) : [o]));
    let hits = []; let vars = base;
    if (i.isChatInputCommand()) {
      hits = starts('start.command', (d) => clean(d.name) === full());
      // Options left out are null rather than missing, so "is empty" checks work.
      vars = { ...base, options: Object.fromEntries([...(hits[0]?.node.data?.options ?? []).map((o) => [o.name, null]), ...flat(i.options.data).map((o) => [o.name, optionValue(o)])]) };
    } else if (i.isAutocomplete()) {
      const f = i.options.getFocused(true); hits = starts('start.autocomplete', (d) => clean(d.command) === full() && d.option === f.name);
      vars = { ...base, typed: f.value, typed_type: f.type, options: Object.fromEntries(flat(i.options.data).map((o) => [o.name, o.value ?? null])) };
    } else if (i.isUserContextMenuCommand()) { hits = starts('start.userMenu', (d) => String(d.name).trim() === i.commandName); vars = { ...base, target: P.member(i.targetMember) ?? P.user(i.targetUser) };
    } else if (i.isMessageContextMenuCommand()) { hits = starts('start.messageMenu', (d) => String(d.name).trim() === i.commandName); vars = { ...base, message: P.message(i.targetMessage) };
    } else if (i.isMessageComponent() || i.isModalSubmit()) {
      const type = i.isButton() ? 'start.button' : i.isModalSubmit() ? 'start.modal' : 'start.select';
      hits = starts(type, (d) => d.id && matches(d.id, i.customId) !== null).sort((a, b) => b.node.data.id.length - a.node.data.id.length);
      vars = { ...base, custom_id: i.customId, extra: hits[0] ? matches(hits[0].node.data.id, i.customId) : '', message: P.message(i.message) };
      if (i.isAnySelectMenu()) vars.values = i.values;
      if (i.isModalSubmit()) vars.fields = Object.fromEntries([...i.fields.fields.values()].map((f) => [f.customId, f.attachments ? P.list(f.attachments, P.file) : f.users && !f.roles ? P.list(f.users, P.user) : f.channels ? P.list(f.channels, P.channel) : f.roles && !f.users ? P.list(f.roles, P.role) : f.value ?? f.values ?? null]));
    }
    // One interaction can only be answered once, so only the closest match runs.
    if (hits[0]) this.launch(hits[0], vars, { interaction: i }); else if (!i.isAutocomplete()) this.log(`Nothing handles ${i.commandName ? `/${full()}` : `"${i.customId}"`}`);
  }
  serverVar(id) { const all = this.client?.guilds.cache; return P.server(id ? all?.get(id) : all?.size === 1 ? all.first() : null) ?? null; }
  /** One tick a minute for the schedules, and one every few seconds for planned runs. */
  schedule() {
    for (const t of this.timers) clearInterval(t); this.timers = [];
    const timed = this.triggers.filter((x) => x.node.type === 'start.schedule').flatMap((t) => { try { const c = fill(t.def.fields, t.node.data, null); return [{ t, c, test: schedule(c) }]; } catch { return []; } }); // what's wrong shows in the editor
    if (timed.length) { let last = Math.floor(Date.now() / 60000); this.timers.push(setInterval(() => { const now = Math.floor(Date.now() / 60000); if (now > last) this.tick(timed, last = now); }, 1000)); }
    const plans = () => { for (const p of this.store.due()) { this.store.unplan(p.id); const t = this.triggers.find((x) => x.node.type === 'start.function' && x.node.data?.name === p.name); if (t) this.launch(t, p.vars); else this.log(`A planned run of "${p.name}" was dropped, because there is no function with that name now`); } };
    plans(); this.timers.push(setInterval(plans, 2000));
  }
  tick(timed, minute) { for (const { t, c, test } of timed) if (test(clock(new Date(minute * 60000), c.zone || undefined), minute)) this.launch(t, { now: minute * 60, server: this.serverVar(c.server) }); }

  // ---- webhooks. The address is the only key, so it lives with the token and is never exported.
  hook(name, renew) { const h = this.private.hooks ??= {}; if (renew || !Object.hasOwn(h, name)) { h[name] = crypto.randomBytes(24).toString('base64url'); this.savePrivate(); } return { path: `/hook/${h[name]}`, last: this.heard.get(name) ?? null }; }
  /** The name behind a key, when a block still uses it. */
  hookName(key) { const name = Object.entries(this.private.hooks ?? {}).find(([, k]) => k === key)?.[0]; return name !== undefined && this.triggers.some((t) => t.node.type === 'start.webhook' && t.node.data?.name === name) ? name : null; }
  receive(name, vars) {
    this.heard.set(name, { at: Date.now(), ...structuredClone(vars) }); this.emit('hook', { name });
    for (const t of this.triggers) if (t.node.type === 'start.webhook' && t.node.data?.name === name) this.launch(t, { ...structuredClone(vars), server: this.serverVar(t.node.data.server) });
  }
  async test(pageId, nodeId, vars) {
    const page = this.flow.pages.find((p) => p.id === pageId); const node = page?.nodes.find((n) => n.id === nodeId); const def = node && BLOCKS.get(node.type);
    if (def?.kind !== 'trigger') throw Object.assign(new Error('Pick a start block to test. Save first if it is new.'), { status: 400 });
    const r = this.launch({ page, node, def }, vars, { dry: true }); return r?.record.id;
  }
  /** What the pickers list. Discord hides the names of channels the bot can't view, so those are only counted. */
  places() {
    const seen = (c) => !c.flags?.has(ChannelFlags.ChannelObfuscated) && c.viewable !== false; const by = (x, y) => x.rawPosition - y.rawPosition || (BigInt(x.id) < BigInt(y.id) ? -1 : 1);
    return [...(this.client?.guilds.cache.values() ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((g) => {
      const all = [...g.channels.cache.values()]; const open = all.filter(seen); const ids = new Set(open.map((c) => c.id));
      return { id: g.id, name: g.name, icon: g.iconURL({ size: 64 }), hidden: all.filter((c) => !c.isThread()).length - open.filter((c) => !c.isThread()).length,
        channels: open.sort(by).map((c) => ({ id: c.id, name: c.name, type: P.channel(c).type, in: c.isThread() ? c.parentId : ids.has(c.parentId) ? c.parentId : null })),
        roles: [...g.roles.cache.values()].filter((r) => r.id !== g.id).sort((a, b) => b.rawPosition - a.rawPosition).map((r) => ({ id: r.id, name: r.name, color: r.hexColor === '#000000' ? null : r.hexColor })) };
    });
  }
  /** Names for the IDs in the data panel. */
  async label(scope, owner) {
    const id = owner.split(':').at(-1); const c = this.client;
    if (scope === 'global') return { name: 'Everyone' };
    if (!c) return { name: id };
    if (scope === 'channel') return { name: `#${c.channels.cache.get(id)?.name ?? id}` };
    if (scope === 'server') return { name: c.guilds.cache.get(id)?.name ?? id };
    const u = c.users.cache.get(id) ?? await c.users.fetch(id).catch(() => null);
    return { name: u?.displayName ?? id, avatar: u?.displayAvatarURL({ size: 32 }), server: scope === 'member' && c.guilds.cache.size > 1 ? c.guilds.cache.get(owner.split(':')[0])?.name : undefined };
  }
}
