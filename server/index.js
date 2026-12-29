import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bot } from './bot.js';
import { Auth, isProvider } from './auth.js';
import { Updates } from './updates.js';
import { catalog } from './blocks/index.js';
import { SCOPES, readJson, writeJson } from './store.js';
import { validate, checkShape } from './validate.js';
import { FILTER_NAMES } from './template.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (status, message) => Object.assign(new Error(message), { status });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

/** Cloudflare Access from the environment. Sign-in settings in the editor replace it. */
function accessFrom(env) {
  const team = env.CF_ACCESS_TEAM?.trim().replace(/^https?:\/\//, '').replace(/\.cloudflareaccess\.com.*$/, ''); const aud = env.CF_ACCESS_AUD?.trim();
  if (!!team !== !!aud) throw new Error('Set both CF_ACCESS_TEAM and CF_ACCESS_AUD, or neither');
  return team ? { team, aud } : null;
}

export async function createApp({ dataDir = process.env.DATA_DIR ?? path.join(ROOT, 'data'), env = process.env, endpoints, updatesFrom } = {}) {
  const botsDir = path.join(dataDir, 'bots'); const goneDir = path.join(dataDir, 'deleted'); const firstStart = !fs.existsSync(botsDir); fs.mkdirSync(botsDir, { recursive: true, mode: 0o700 });
  const { version, repository } = readJson(path.join(ROOT, 'package.json'));
  const auth = new Auth({ folder: dataDir, password: env.OSBOT_PASSWORD?.trim() ?? '', access: accessFrom(env), endpoints }); const listeners = new Map();
  const updates = new Updates({ version, repository: repository?.url, folder: dataDir, source: updatesFrom, install: { docker: env.OSBOT_DOCKER === '1', folder: env.OSBOT_FOLDER } });
  const starter = () => checkShape(readJson(path.join(ROOT, 'server', 'starter.json'))); const bots = new Map();
  const broadcast = (m) => { const line = `data: ${JSON.stringify(m)}\n\n`; for (const r of listeners.keys()) if (r.writableLength < 5e6) r.write(line); };
  /** After a change to who may come in, the live feed of anyone who no longer may is closed. */
  const recheck = () => { for (const [r, person] of listeners) if (auth.required() && !auth.valid(person)) r.end(); };
  const load = (id) => { const b = new Bot(id, path.join(botsDir, id), broadcast); bots.set(id, b); return b; };
  if (firstStart) {
    fs.mkdirSync(path.join(botsDir, 'main')); writeJson(path.join(botsDir, 'main', 'flow.json'), starter()); writeJson(path.join(botsDir, 'main', 'settings.json'), { name: 'My bot', testServer: '', autostart: false });
  }
  for (const d of fs.readdirSync(botsDir, { withFileTypes: true })) if (d.isDirectory() && /^[a-z0-9-]+$/.test(d.name)) load(d.name);
  for (const b of bots.values()) if ((b.settings.autostart || b.settings.running) && b.token) b.resume();

  const body = async (req, max = 5e6) => { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw fail(413, 'That is too large'); parts.push(c); } return Buffer.concat(parts); };
  const json = async (req) => { if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw fail(415, 'Send JSON'); try { return JSON.parse((await body(req)).toString() || '{}'); } catch (e) { throw e.status ? e : fail(400, 'Broken JSON'); } };
  const scopeOf = (s) => { if (!SCOPES.includes(s)) throw fail(400, 'Unknown scope'); return s; };
  const fileName = (n) => { if (!/^[\w][\w .()-]{0,99}$/.test(n) || n.includes('..')) throw fail(400, 'Use letters, numbers, spaces, dots and dashes in file names'); return n; };
  const files = (b) => fs.readdirSync(b.filesDir, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => ({ name: f.name, size: fs.statSync(path.join(b.filesDir, f.name)).size }));

  const named = (n) => { if (typeof n !== 'string' || !n.trim() || n.trim().length > 60) throw fail(400, 'Give the bot a name, up to 60 characters'); return n.trim(); };
  const freeId = (name) => { const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'bot'; let id = base; for (let n = 2; bots.has(id) || fs.existsSync(path.join(botsDir, id)); n++) id = `${base}-${n}`; return id; };
  const goneList = () => (fs.existsSync(goneDir) ? fs.readdirSync(goneDir) : []).filter((d) => /^[a-z0-9-]+\.\d+$/.test(d));
  const goneAt = (d) => { if (!goneList().includes(d)) throw fail(404, 'That bot is gone'); return path.join(goneDir, d); };
  const home = () => ({ bots: [...bots.values()].map((b) => b.card()), deleted: goneList().map((id) => ({ id, name: readJson(path.join(goneDir, id, 'settings.json'), {}).name ?? id, at: Number(id.split('.').at(-1)) })) });

  // [method, path, handler(bot, params, req, res, person), 'manages' when only people who manage everything may]
  const routes = [
    ['GET', 'blocks', () => ({ blocks: catalog, filters: FILTER_NAMES, scopes: SCOPES })],
    ['GET', 'bots', () => home()],
    ['POST', 'bots', async (_, __, req) => {
      const { name, start, from } = await json(req); const title = named(name); const source = from === undefined ? null : bots.get(from); if (from !== undefined && !source) throw fail(404, 'No such bot');
      const id = freeId(title); const dir = path.join(botsDir, id); fs.mkdirSync(dir);
      // A copy starts clean: never the token, the secrets or what people's data says.
      if (source) { writeJson(path.join(dir, 'flow.json'), source.flow); fs.cpSync(source.filesDir, path.join(dir, 'files'), { recursive: true }); } else if (start === 'examples') writeJson(path.join(dir, 'flow.json'), starter());
      const b = load(id); b.saveSettings({ name: title }); broadcast({ type: 'bots' }); return b.card();
    }],
    ['DELETE', 'bots/:bot', async (b) => {
      await b.close(); bots.delete(b.id); fs.mkdirSync(goneDir, { recursive: true, mode: 0o700 });
      fs.renameSync(b.dir, path.join(goneDir, `${b.id}.${Date.now()}`)); broadcast({ type: 'bots' }); return home();
    }],
    ['POST', 'deleted/:gone', (_, p) => { const from = goneAt(p.gone); const id = freeId(p.gone.replace(/\.\d+$/, '')); fs.renameSync(from, path.join(botsDir, id)); load(id); broadcast({ type: 'bots' }); return home(); }],
    ['DELETE', 'deleted/:gone', (_, p) => { fs.rmSync(goneAt(p.gone), { recursive: true }); return home(); }, 'manages'],
    ['GET', 'sign-in', (_, __, req) => auth.settings(req), 'manages'],
    ['PUT', 'sign-in', async (_, __, req, res, person) => { const c = await auth.change(req, person, await json(req)); if (c) res.setHeader('set-cookie', c); recheck(); return auth.settings(req); }, 'manages'],
    ['GET', 'people', (_, __, ___, ____, person) => auth.people(person), 'manages'],
    ['POST', 'people', async (_, __, req, ___, person) => { const email = auth.addPerson(await json(req)); return { invite: auth.invites() ? auth.invite(email) : '', email, ...auth.people(person) }; }, 'manages'],
    ['PATCH', 'people/:email', async (_, p, req, __, person) => { auth.setManages(person, p.email, (await json(req)).manages); return auth.people(person); }, 'manages'],
    ['DELETE', 'people/:email', (_, p, __, ___, person) => { auth.removePerson(person, p.email); recheck(); return auth.people(person); }, 'manages'],
    ['POST', 'invites/:email', (_, p, __, ___, person) => ({ invite: auth.invite(p.email), email: p.email, ...auth.people(person) }), 'manages'],
    ['GET', 'updates', () => updates.check()],
    ['POST', 'updates', () => updates.check(true)],
    ['PUT', 'updates', async (_, __, req) => updates.setAuto((await json(req)).auto === true)],
    ['GET', 'bots/:bot', (b) => ({ ...b.summary(), flow: b.flow, rev: b.rev, issues: validate(b.flow), secrets: Object.keys(b.secrets), files: files(b) })],
    ['PUT', 'bots/:bot/flow', async (b, _, req) => {
      const { flow, rev } = await json(req);
      if (rev !== b.rev) throw fail(409, 'This bot was changed in another window. Reload to get that version.');
      return b.setFlow(flow);
    }],
    ['PUT', 'bots/:bot/settings', async (b, _, req) => {
      const s = await json(req); const patch = {};
      if (s.name !== undefined) patch.name = named(s.name);
      if (s.testServer !== undefined) { if (s.testServer && !/^\d{15,21}$/.test(s.testServer)) throw fail(400, 'A server ID is a long number'); patch.testServer = s.testServer; }
      if (s.autostart !== undefined) patch.autostart = !!s.autostart;
      if (s.replaceCommands) patch.replaceCommands = true;
      if (typeof s.token === 'string' && s.token.trim()) {
        const token = s.token.trim().replace(/^Bot\s+/i, ''); const other = [...bots.values()].find((x) => x !== b && x.token === token);
        // Both would answer everything, and take each other's commands away.
        if (other) throw fail(409, `"${other.settings.name}" uses this token already. Each bot here needs its own bot in Discord.`);
        b.private.token = token; b.savePrivate();
      }
      b.saveSettings(patch);
      if (b.status === 'on' && (patch.replaceCommands || patch.testServer !== undefined)) await b.register();
      return b.summary();
    }],
    ['PUT', 'bots/:bot/secrets/:name', async (b, p, req) => { const { value } = await json(req); if (!/^[A-Za-z_]\w{0,49}$/.test(p.name)) throw fail(400, 'Secret names use letters, numbers and _'); if (typeof value !== 'string' || !value) throw fail(400, 'The secret is empty'); b.secrets[p.name] = value; b.savePrivate(); return Object.keys(b.secrets); }],
    ['DELETE', 'bots/:bot/secrets/:name', (b, p) => { delete b.secrets[p.name]; b.savePrivate(); return Object.keys(b.secrets); }],
    ['POST', 'bots/:bot/start', async (b) => { clearTimeout(b.retry); await b.start(); return b.summary(); }],
    ['POST', 'bots/:bot/stop', async (b) => { clearTimeout(b.retry); b.saveSettings({ running: false }); await b.stop(); return b.summary(); }],
    ['POST', 'bots/:bot/restart', async (b) => { clearTimeout(b.retry); await b.stop(); await b.start(); return b.summary(); }],
    ['POST', 'bots/:bot/commands', async (b) => { if (b.status !== 'on') throw fail(400, 'Start the bot first'); await b.register(true); return b.summary(); }],
    ['POST', 'bots/:bot/test', async (b, _, req) => { const { page, node, vars } = await json(req); if (!vars || typeof vars !== 'object' || Array.isArray(vars)) throw fail(400, 'Sample values must be an object'); return { run: await b.test(page, node, vars) }; }],
    ['POST', 'bots/:bot/hooks/:name', async (b, p, req) => { if (!p.name.trim() || p.name.length > 60) throw fail(400, 'Give the webhook a name'); return b.hook(p.name, (await json(req)).renew === true); }],
    ['GET', 'bots/:bot/runs', (b) => b.runs],
    ['GET', 'bots/:bot/places', (b) => b.places()],
    ['GET', 'bots/:bot/data', (b) => b.store.names()],
    ['GET', 'bots/:bot/data/:scope/:name', async (b, p) => Promise.all(b.store.rows(p.name, scopeOf(p.scope)).map(async (r) => ({ ...r, ...(await b.label(p.scope, r.owner)) })))],
    ['PUT', 'bots/:bot/data/:scope/:name', async (b, p, req) => {
      const { owner, value, was, isNew } = await json(req); scopeOf(p.scope);
      if (!/^(-|\d{1,21}(:\d{1,21})?)$/.test(owner ?? '')) throw fail(400, 'That owner is not an ID');
      if (value === undefined) throw fail(400, 'There is no value');
      const now = b.store.get(p.name, p.scope, owner);
      // The bot may have written since this row was drawn; never overwrite that silently.
      if (isNew ? now !== undefined : JSON.stringify(now) !== JSON.stringify(was)) throw Object.assign(fail(409, `The bot changed this to ${JSON.stringify(now)} meanwhile`), { extra: { now } });
      return { value: b.store.set(p.name, p.scope, owner, value) };
    }],
    ['DELETE', 'bots/:bot/data/:scope/:name/:owner', (b, p) => { b.store.del(p.name, scopeOf(p.scope), p.owner); return {}; }],
    ['PUT', 'bots/:bot/files/:name', async (b, p, req) => { fs.writeFileSync(path.join(b.filesDir, fileName(p.name)), await body(req, 50e6)); return files(b); }],
    ['DELETE', 'bots/:bot/files/:name', (b, p) => { fs.rmSync(path.join(b.filesDir, fileName(p.name)), { force: true }); return files(b); }],
  ].map(([m, p, h, only]) => [m, p.split('/'), h, only]);

  const send = (res, status, data) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
  async function api(req, res, url) {
    const parts = url.pathname.slice(5).split('/').map(decodeURIComponent);
    if (req.method !== 'GET') { const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) throw fail(403, 'Wrong origin'); }
    const person = await auth.who(req);
    // These work without being signed in.
    if (parts[0] === 'me' && req.method === 'GET') return send(res, 200, { person: person && { method: person.method, name: person.email || person.name || '' }, manages: !!person && auth.manages(person), version, methods: auth.methods(), people: auth.config.people.some((x) => x.password), url: auth.config.url ?? '' });
    if (parts[0] === 'session' && req.method === 'POST') {
      if (!auth.mayTry(req)) throw fail(429, 'Too many tries. Wait 15 minutes, then try again.');
      const { email, password } = await json(req); const found = typeof password === 'string' && password.length <= 1000 && auth.withPassword(String(email ?? '').trim(), password);
      if (!found) throw fail(401, email ? "That email address and password don't go together." : "That isn't the password.");
      res.setHeader('set-cookie', auth.startSession(req, found)); return send(res, 200, {});
    }
    if (parts[0] === 'invited' && parts.length === 2) {
      if (req.method === 'POST') { const p = auth.accept(parts[1], (await json(req)).password); if (!p) throw fail(404, "This invitation doesn't work any more."); res.setHeader('set-cookie', auth.startSession(req, p)); return send(res, 200, {}); }
      const p = auth.invited(parts[1]); if (!p) throw fail(404, 'It was used already, or it is older than a week. Ask for a new one.');
      return send(res, 200, { email: p.email, methods: auth.methods(), password: !auth.config.passwordOff });
    }
    if (!person) throw fail(401, 'Sign in first');
    if (parts[0] === 'session' && req.method === 'DELETE') { res.setHeader('set-cookie', auth.endSession(req)); return send(res, 200, { to: person.method === 'access' ? '/cdn-cgi/access/logout' : '/' }); }
    if (parts[0] === 'events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' }); res.write(': hi\n\n');
      listeners.set(res, person); const beat = setInterval(() => res.write(': beat\n\n'), 25_000); // Cloudflare cuts silent connections
      return void res.on('close', () => { clearInterval(beat); listeners.delete(res); });
    }
    for (const [method, pattern, handler, only] of routes) {
      if (method !== req.method || pattern.length !== parts.length) continue;
      const p = {}; if (!pattern.every((s, n) => (s[0] === ':' ? (p[s.slice(1)] = parts[n], true) : s === parts[n]))) continue;
      if (only === 'manages' && !auth.manages(person)) throw fail(403, 'Only people who manage everything can do that.');
      const b = p.bot === undefined ? null : bots.get(p.bot); if (p.bot !== undefined && !b) throw fail(404, 'No such bot');
      return send(res, 200, await handler(b, p, req, res, person) ?? {});
    }
    throw fail(404, 'Not found');
  }

  /** Anyone may post here without signing in. The long random key in the address is what lets them in. */
  const tries = new Map();
  async function hook(req, res, url) {
    const key = url.pathname.slice(6); let bot; let name; for (const b of bots.values()) { name = b.hookName(key); if (name !== null) { bot = b; break; } }
    if (!bot) throw fail(404, 'Not found'); if (req.method !== 'POST') { res.setHeader('allow', 'POST'); throw fail(405, 'This address works. Send a POST to it.'); }
    if (bot.status !== 'on') throw fail(503, 'The bot is stopped');
    const minute = Math.floor(Date.now() / 6e4); const t = tries.get(key); if (t?.minute === minute ? ++t.n > 60 : !tries.set(key, { minute, n: 1 })) throw fail(429, 'That is more than 60 in a minute');
    const raw = (await body(req, 1e6)).toString('utf8'); const type = req.headers['content-type'] ?? ''; let got = raw;
    if (/x-www-form-urlencoded/i.test(type)) got = Object.fromEntries(new URLSearchParams(raw)); else { try { got = JSON.parse(raw); } catch { if (/json/i.test(type)) throw fail(400, 'Broken JSON'); } }
    bot.receive(name, { body: got, query: Object.fromEntries(url.searchParams) }); send(res, 202, { ok: true });
  }

  const dist = path.join(ROOT, 'web', 'dist');
  function page(req, res, url) {
    let f = path.join(dist, path.normalize(decodeURIComponent(url.pathname)));
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(503); return res.end('Run "npm run build" first.'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': f.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    fs.createReadStream(f).pipe(res);
  }
  /** Without sign-in, only addresses known to be yours are answered. Otherwise any website could
   *  point its own name at this machine and use the editor from your browser. */
  const known = (req) => { if (auth.required()) return true; const host = req.headers.host ?? ''; const { url, hosts = [] } = auth.config; return LOOPBACK.includes(host.replace(/:\d+$/, '')) || hosts.includes(host) || (url && new URL(url).host === host); };
  async function signIn(req, res, url) {
    const [, name, back] = url.pathname.match(/^\/sign-in\/(\w+)(\/callback)?$/) ?? []; if (!name || !isProvider(name)) return false;
    const move = (to, cookies = []) => { if (cookies.length) res.setHeader('set-cookie', cookies); res.writeHead(303, { location: to, 'cache-control': 'no-store' }); res.end(); return true; };
    if (back) { const { to, cookies } = await auth.finish(req, name, url.searchParams); return move(to, cookies); }
    const { to, cookie } = auth.begin(req, name); return move(to, cookie ? [cookie] : []);
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-frame-options', 'DENY');
    res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' https://cdn.discordapp.com data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try { const url = new URL(req.url, 'http://x'); if (url.pathname.startsWith('/hook/')) return await hook(req, res, url); if (!known(req)) throw fail(403, "OSBot doesn't answer to this address. Add it in Sign-in settings, or switch on a way to sign in."); if (url.pathname.startsWith('/api/')) await api(req, res, url); else if (!(await signIn(req, res, url))) page(req, res, url); } catch (e) {
      const status = e.status >= 400 && e.status < 600 ? e.status : e instanceof URIError || e.code === 'ERR_INVALID_URL' ? 400 : 500; if (status === 500) console.error(e);
      if (status === 413) res.setHeader('connection', 'close'); // the rest of it was never read, so nothing else can follow on this connection
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Something broke. See the server log.' : e.message, ...e.extra }); else res.end();
    }
  });
  return { server, bots, auth, close: async () => { await Promise.all([...bots.values()].map((b) => b.close())); for (const r of listeners.keys()) r.end(); server.closeAllConnections(); await new Promise((ok) => server.close(ok)); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await createApp(); const port = Number(process.env.PORT ?? 3100); const host = process.env.HOST ?? '127.0.0.1';
  app.server.listen(port, host, () => {
    console.log(`OSBot is at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    if (app.auth.fresh) console.log(`\n  Your password: ${app.auth.fresh}\n  It is shown only this once. You can choose your own in Sign-in settings.\n`);
  });
  let closing = false;
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { if (closing) return; closing = true; setTimeout(() => process.exit(1), 5000).unref(); await app.close(); process.exit(0); });
}
