import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createApp } from '../server/index.js';
import { until } from './fake-discord.js';

async function up(t, env) { const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'osbot-s-')); const app = await createApp({ dataDir, env }); await new Promise((ok) => app.server.listen(0, '127.0.0.1', ok)); t.after(async () => { await app.close(); fs.rmSync(dataDir, { recursive: true }); }); const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (method, p, body, headers = {}) => { const r = await fetch(base + p, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, headers: r.headers, json: await r.json().catch(() => null) }; }; return { app, call, base, dataDir }; }

test('password sign-in guards everything', async (t) => {
  const { call, dataDir } = await up(t, { OSBOT_PASSWORD: 'hunter22' });
  for (const [m, p] of [['GET', '/api/bots'], ['GET', '/api/bots/main'], ['GET', '/api/events'], ['GET', '/api/blocks'], ['POST', '/api/bots/main/start'], ['PUT', '/api/bots/main/flow']]) assert.equal((await call(m, p, m === 'GET' ? undefined : {})).status, 401, p);
  assert.equal((await call('POST', '/api/login', { password: 'no' })).status, 401); const r = await call('POST', '/api/login', { password: 'hunter22' }, { 'x-forwarded-proto': 'https' }); assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict.*Secure/); const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('GET', '/api/bots', undefined, { cookie })).status, 200); assert.equal((await call('GET', '/api/bots', undefined, { cookie: cookie.replace(/=\d/, '=9') })).status, 401); assert.equal((await call('POST', '/api/bots', { name: 'x' }, { cookie, origin: 'https://evil.example' })).status, 403);
  for (let i = 0; i < 8; i++) await call('POST', '/api/login', { password: 'no' }); assert.equal((await call('POST', '/api/login', { password: 'hunter22' })).status, 429);
  assert.equal(fs.statSync(path.join(dataDir, 'auth.json')).mode & 0o777, 0o600);
});
test('Cloudflare Access passes are verified', async (t) => {
  const { call, app } = await up(t, { CF_ACCESS_TEAM: 'cdworks', CF_ACCESS_AUD: 'aud1' }); const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }); app.auth.setKeys([{ ...publicKey.export({ format: 'jwk' }), kid: 'k' }]); app.auth.fetched = Date.now();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); const jwt = (claims, head = {}, key = privateKey) => { const s = `${b64({ alg: 'RS256', kid: 'k', ...head })}.${b64({ aud: ['aud1'], iss: 'https://cdworks.cloudflareaccess.com', exp: Date.now() / 1000 + 60, email: 'me@x.y', ...claims })}`; return `${s}.${crypto.sign('RSA-SHA256', Buffer.from(s), key).toString('base64url')}`; };
  const get = (token) => call('GET', '/api/bots', undefined, token ? { 'cf-access-jwt-assertion': token } : {}); assert.equal((await get()).status, 401); assert.equal((await get(jwt({}))).status, 200);
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey; for (const bad of [jwt({ aud: ['nope'] }), jwt({ iss: 'https://evil.cloudflareaccess.com' }), jwt({ exp: 1 }), jwt({}, { alg: 'none' }), jwt({}, {}, other), 'a.b.c', 'junk']) assert.equal((await get(bad)).status, 401);
  assert.equal((await call('POST', '/api/login', { password: '' })).status, 400); await assert.rejects(createApp({ dataDir: os.tmpdir() + '/osbot-x', env: { CF_ACCESS_TEAM: 'x' } }), /both/); fs.rmSync(os.tmpdir() + '/osbot-x', { recursive: true, force: true });
});
test('editing, data and live updates', async (t) => {
  const { call: raw, base, app, dataDir } = await up(t, { OSBOT_PASSWORD: 'p' }); const cookie = (await raw('POST', '/api/login', { password: 'p' })).headers.get('set-cookie').split(';')[0]; const call = (m, p, b) => raw(m, p, b, { cookie });
  const bot = (await call('GET', '/api/bots/main')).json; assert.equal(bot.flow.pages.length, 4); assert.deepEqual(bot.issues, []);
  const ev = await fetch(`${base}/api/events`, { headers: { cookie } }); let feed = ''; (async () => { for await (const c of ev.body) feed += Buffer.from(c); })().catch(() => {});
  assert.equal((await call('PUT', '/api/bots/main/flow', { flow: bot.flow, rev: 99 })).status, 409); assert.equal((await call('PUT', '/api/bots/main/flow', { flow: { pages: [] }, rev: 1 })).status, 400); assert.equal((await call('PUT', '/api/bots/main/flow', { flow: bot.flow, rev: 1 })).json.rev, 2);
  await call('PUT', '/api/bots/main/settings', { token: 'SECRET.TOKEN' }); const after = await call('GET', '/api/bots/main'); assert.ok(after.json.hasToken); assert.ok(!JSON.stringify(after.json).includes('SECRET')); assert.equal(fs.statSync(path.join(dataDir, 'bots/main/secrets.json')).mode & 0o777, 0o600); assert.ok(!fs.readFileSync(path.join(dataDir, 'bots/main/flow.json'), 'utf8').includes('SECRET'));
  const D = '/api/bots/main/data/user/xp'; assert.equal((await call('PUT', D, { owner: '900000000000000010', value: 5, isNew: true })).status, 200); const row = (await call('GET', D)).json[0]; assert.equal(row.value, 5); app.bots.get('main').store.set('xp', 'user', '900000000000000010', 6); const clash = await call('PUT', D, { owner: '900000000000000010', value: 50, was: 5 }); assert.equal(clash.status, 409); assert.equal(clash.json.now, 6); assert.equal((await call('PUT', D, { owner: '900000000000000010', value: 50, was: 6 })).status, 200); assert.equal((await call('DELETE', `${D}/900000000000000010`)).status, 200); assert.equal((await call('GET', D)).json.length, 0);
  const { run } = (await call('POST', '/api/bots/main/test', { page: 'main', node: 'roll', vars: { user: { id: '1', name: 'Me' }, options: { sides: 4 } } })).json; await until(async () => (await call('GET', '/api/bots/main/runs')).json.find((r) => r.id === run)?.status === 'ok'); const rec = (await call('GET', '/api/bots/main/runs')).json[0]; assert.match(rec.steps.at(-1).in.content, /rolled \*\*[1-4]\*\*/); await until(() => /"type":"step"/.test(feed) && /"type":"data"/.test(feed));
  assert.equal((await call('PUT', '/api/bots/main/files/..%2Fflow.json', {})).status, 400); assert.equal((await call('POST', '/api/bots', { name: 'Second Bot' })).json.id, 'second-bot'); assert.ok(!(await (await fetch(`${base}/..%2f..%2fpackage.json`)).text()).includes('dependencies'));
});
