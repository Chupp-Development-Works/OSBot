import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bot } from './bot.js';
import { Auth } from './auth.js';
import { catalog } from './blocks/index.js';
import { SCOPES, writeJson } from './store.js';
import { validate, checkShape } from './validate.js';
import { FILTER_NAMES } from './template.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (status, message) => Object.assign(new Error(message), { status });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

export async function createApp({ dataDir = process.env.DATA_DIR ?? path.join(ROOT, 'data'), env = process.env } = {}) {
  const botsDir = path.join(dataDir, 'bots'); fs.mkdirSync(botsDir, { recursive: true, mode: 0o700 });
  const auth = new Auth(dataDir, env); const listeners = new Set(); const bots = new Map();
  const broadcast = (m) => { const line = `data: ${JSON.stringify(m)}\n\n`; for (const r of listeners) if (r.writableLength < 5e6) r.write(line); };
  const load = (id) => { const b = new Bot(id, path.join(botsDir, id), broadcast); bots.set(id, b); return b; };
  if (!fs.readdirSync(botsDir).length) {
    fs.mkdirSync(path.join(botsDir, 'main')); const starter = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'starter.json'), 'utf8'));
    writeJson(path.join(botsDir, 'main', 'flow.json'), checkShape(starter)); writeJson(path.join(botsDir, 'main', 'settings.json'), { name: 'My bot', testServer: '', autostart: false });
  }
  for (const d of fs.readdirSync(botsDir, { withFileTypes: true })) if (d.isDirectory() && /^[a-z0-9-]+$/.test(d.name)) load(d.name);
  for (const b of bots.values()) if (b.settings.autostart && b.token) b.start().catch((e) => console.error(`${b.id}: ${e.message}`));

  const body = async (req, max = 5e6) => { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw fail(413, 'That is too large'); parts.push(c); } return Buffer.concat(parts); };
  const json = async (req) => { if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw fail(415, 'Send JSON'); try { return JSON.parse((await body(req)).toString() || '{}'); } catch (e) { throw e.status ? e : fail(400, 'Broken JSON'); } };
  const scopeOf = (s) => { if (!SCOPES.includes(s)) throw fail(400, 'Unknown scope'); return s; };
  const fileName = (n) => { if (!/^[\w][\w .()-]{0,99}$/.test(n) || n.includes('..')) throw fail(400, 'Use letters, numbers, spaces, dots and dashes in file names'); return n; };
  const files = (b) => fs.readdirSync(b.filesDir, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => ({ name: f.name, size: fs.statSync(path.join(b.filesDir, f.name)).size }));

  // [method, path, handler(bot, params, req)]
  const routes = [
    ['GET', 'blocks', () => ({ blocks: catalog, filters: FILTER_NAMES, scopes: SCOPES })],
    ['GET', 'bots', () => [...bots.values()].map((b) => b.summary())],
    ['POST', 'bots', async (_, __, req) => {
      const { name } = await json(req); if (typeof name !== 'string' || !name.trim() || name.length > 60) throw fail(400, 'Give the bot a name');
      const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'bot'; let id = base; for (let n = 2; bots.has(id) || fs.existsSync(path.join(botsDir, id)); n++) id = `${base}-${n}`;
      fs.mkdirSync(path.join(botsDir, id)); const b = load(id); b.saveSettings({ name: name.trim() }); return b.summary();
    }],
    ['GET', 'bots/:bot', (b) => ({ ...b.summary(), flow: b.flow, rev: b.rev, issues: validate(b.flow), secrets: Object.keys(b.secrets), files: files(b) })],
    ['PUT', 'bots/:bot/flow', async (b, _, req) => {
      const { flow, rev } = await json(req);
      if (rev !== b.rev) throw fail(409, 'This bot was changed in another window. Reload to get that version.');
      return b.setFlow(flow);
    }],
    ['PUT', 'bots/:bot/settings', async (b, _, req) => {
      const s = await json(req); const patch = {};
      if (s.name !== undefined) { if (typeof s.name !== 'string' || !s.name.trim() || s.name.length > 60) throw fail(400, 'Give the bot a name'); patch.name = s.name.trim(); }
      if (s.testServer !== undefined) { if (s.testServer && !/^\d{15,21}$/.test(s.testServer)) throw fail(400, 'A server ID is a long number'); patch.testServer = s.testServer; }
      if (s.autostart !== undefined) patch.autostart = !!s.autostart;
      if (s.replaceCommands) patch.replaceCommands = true;
      if (typeof s.token === 'string' && s.token.trim()) { b.private.token = s.token.trim().replace(/^Bot\s+/i, ''); b.savePrivate(); }
      b.saveSettings(patch);
      if (b.status === 'on' && (patch.replaceCommands || patch.testServer !== undefined)) await b.register();
      return b.summary();
    }],
    ['PUT', 'bots/:bot/secrets/:name', async (b, p, req) => { const { value } = await json(req); if (!/^[A-Za-z_]\w{0,49}$/.test(p.name)) throw fail(400, 'Secret names use letters, numbers and _'); if (typeof value !== 'string' || !value) throw fail(400, 'The secret is empty'); b.secrets[p.name] = value; b.savePrivate(); return Object.keys(b.secrets); }],
    ['DELETE', 'bots/:bot/secrets/:name', (b, p) => { delete b.secrets[p.name]; b.savePrivate(); return Object.keys(b.secrets); }],
    ['POST', 'bots/:bot/start', async (b) => { await b.start(); return b.summary(); }],
    ['POST', 'bots/:bot/stop', async (b) => { await b.stop(); return b.summary(); }],
    ['POST', 'bots/:bot/test', async (b, _, req) => { const { page, node, vars } = await json(req); if (!vars || typeof vars !== 'object' || Array.isArray(vars)) throw fail(400, 'Sample values must be an object'); return { run: await b.test(page, node, vars) }; }],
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
  ].map(([m, p, h]) => [m, p.split('/'), h]);

  const send = (res, status, data) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
  async function api(req, res, url) {
    const parts = url.pathname.slice(5).split('/').map(decodeURIComponent);
    if (req.method !== 'GET') { const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) throw fail(403, 'Wrong origin'); }
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    if (parts[0] === 'login' && req.method === 'POST') {
      if (auth.mode === 'access') throw fail(400, 'Sign in through Cloudflare Access');
      const token = auth.login((await json(req)).password, req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress);
      res.setHeader('set-cookie', `osbot=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure}`); return send(res, 200, {});
    }
    const who = await auth.check(req);
    if (parts[0] === 'me') return send(res, 200, { user: who, mode: auth.mode });
    if (!who) throw fail(401, 'Sign in first');
    if (parts[0] === 'logout') { res.setHeader('set-cookie', 'osbot=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return send(res, 200, {}); }
    if (parts[0] === 'events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' }); res.write(': hi\n\n');
      listeners.add(res); const beat = setInterval(() => res.write(': beat\n\n'), 25_000); // Cloudflare cuts silent connections
      return void res.on('close', () => { clearInterval(beat); listeners.delete(res); });
    }
    for (const [method, pattern, handler] of routes) {
      if (method !== req.method || pattern.length !== parts.length) continue;
      const p = {}; if (!pattern.every((s, n) => (s[0] === ':' ? (p[s.slice(1)] = parts[n], true) : s === parts[n]))) continue;
      const b = p.bot === undefined ? null : bots.get(p.bot); if (p.bot !== undefined && !b) throw fail(404, 'No such bot');
      return send(res, 200, await handler(b, p, req) ?? {});
    }
    throw fail(404, 'Not found');
  }

  const dist = path.join(ROOT, 'web', 'dist');
  function page(req, res, url) {
    let f = path.join(dist, path.normalize(decodeURIComponent(url.pathname)));
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(503); return res.end('Run "npm run build" first.'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': f.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    fs.createReadStream(f).pipe(res);
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-frame-options', 'DENY');
    res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' https://cdn.discordapp.com data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try { const url = new URL(req.url, 'http://x'); if (url.pathname.startsWith('/api/')) await api(req, res, url); else page(req, res, url); } catch (e) {
      const status = e.status >= 400 && e.status < 600 ? e.status : e instanceof URIError || e.code === 'ERR_INVALID_URL' ? 400 : 500; if (status === 500) console.error(e);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Something broke. See the server log.' : e.message, ...e.extra }); else res.end();
    }
  });
  return { server, bots, auth, close: async () => { await Promise.all([...bots.values()].map((b) => b.close())); for (const r of listeners) r.end(); server.closeAllConnections(); await new Promise((ok) => server.close(ok)); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await createApp(); const port = Number(process.env.PORT ?? 3100); const host = process.env.HOST ?? '127.0.0.1';
  app.server.listen(port, host, () => {
    console.log(`OSBot is at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    if (app.auth.mode === 'access') console.log('Sign-in: Cloudflare Access');
    if (app.auth.fresh) console.log(`\n  Your password: ${app.auth.fresh}\n  It is shown only this once. Set OSBOT_PASSWORD to choose your own.\n`);
  });
  let closing = false;
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { if (closing) return; closing = true; setTimeout(() => process.exit(1), 5000).unref(); await app.close(); process.exit(0); });
}
