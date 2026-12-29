import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Events } from 'discord.js';
import { render, renderUrl } from '../server/template.js';
import { clock, cronMatches, next, schedule } from '../server/when.js';
import { download, isPrivate } from '../server/net.js';
import { catalog } from '../server/blocks/index.js';
import { Bot } from '../server/bot.js';
import { commands, validate } from '../server/validate.js';
import { fileIn } from '../server/store.js';
import { flow } from './fake-discord.js';

export const tempBot = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osbot-')); const b = new Bot('t', dir, () => {}); t.after(async () => { await b.close(); fs.rmSync(dir, { recursive: true }); }); return b; };
const vars = () => ({ user: { id: '900000000000000010', name: 'Sam', mention: '<@900000000000000010>' }, server: { id: '900000000000000002', name: 'S' }, channel: { id: '900000000000000003' }, n: 5, list: ['a', 'b', 'c'] });
async function run(b, nodes, wires, v = vars()) { await b.setFlow(flow([['s', 'start.function', { name: 'main' }], ...nodes], wires)); const r = b.launch(b.triggers[0], v); await r.done; return { ...r.record, vars: v }; }
const path_ = (r) => r.steps.map((s) => s.node).join(' ');

test('every discord.js event has a start block', () => {
  const have = new Set(catalog.map((b) => b.event));
  assert.deepEqual(Object.values(Events).filter((e) => !have.has(e)), ['raw']); // raw is the undocumented firehose
});
test('blocks are well formed', () => { for (const b of catalog) { assert.ok(b.title && b.category, b.type); assert.equal(new Set(b.fields.map((f) => f.key)).size, b.fields.length, `${b.type} repeats a field`); for (const f of b.fields) if (f.kind === 'select') assert.ok(f.options.includes(f.default), `${b.type}.${f.key}`); } });
test('templates', () => {
  const v = { a: { b: [1, 2] }, s: 'Hi & <x>', u: { id: '1', mention: '<@1>' } };
  assert.deepEqual(render('{{a.b}}', v), [1, 2]); assert.equal(render('x {{a.b}}', v), 'x 1, 2'); assert.equal(render('hey {{u}}', v), 'hey <@1>'); assert.equal(render('{{nope.x | default:none}}!', v), 'none!'); assert.equal(render('{{a.constructor.name}}', v), undefined); assert.equal(render('{{__proto__.x}}', v), undefined);
  assert.equal(renderUrl('https://x.y/?q={{s}}', v), 'https://x.y/?q=Hi%20%26%20%3Cx%3E'); assert.equal(render('{{s}}', { s: '{{u}}' }), '{{u}}'); assert.throws(() => render('{{s | nope}}', v), /Unknown filter/);
});
test('cron', () => {
  const d = (s) => new Date(s); assert.ok(cronMatches('0 9 * * 1-5', d('2026-12-28T09:00'))); assert.ok(!cronMatches('0 9 * * 1-5', d('2026-12-27T09:00'))); assert.ok(cronMatches('*/15 * * * *', d('2026-12-28T09:45'))); assert.ok(!cronMatches('*/15 * * * *', d('2026-12-28T09:46'))); assert.ok(cronMatches('0 0 * * 7', d('2026-12-27T00:00'))); assert.ok(cronMatches('0 0 * * 5-7', d('2026-12-27T00:00'))); assert.throws(() => cronMatches('99 * * * *', new Date())); assert.throws(() => cronMatches('* *', new Date()));
});
test('requests stay off the home network', async (t) => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.0.5', '172.20.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'fd00::1']) assert.ok(isPrivate(ip), ip); assert.ok(!isPrivate('1.1.1.1'));
  const s = http.createServer((q, r) => { if (q.url === '/go') { r.writeHead(302, { location: '/end' }); r.end(); } else r.end(q.url); }); await new Promise((ok) => s.listen(0, ok)); t.after(() => s.close()); const { port } = s.address();
  await assert.rejects(download(`http://127.0.0.1:${port}/`), /local network/); await assert.rejects(download(`http://localhost:${port}/`), /local network/); await assert.rejects(download('file:///etc/passwd'), /http/); await assert.rejects(download(`http://127.0.0.1:${port}/`, { local: true, max: 0 }), /larger/);
  assert.equal((await download(`http://127.0.0.1:${port}/go`, { local: true })).body.toString(), '/end');
  assert.throws(() => fileIn(os.tmpdir(), '../etc/passwd'));
});
test('branches, loops and errors', async (t) => {
  const b = tempBot(t);
  let r = await run(b, [['if', 'logic.if', { rules: [{ a: '{{n}}', op: 'is more than', b: 3 }] }], ['y', 'tool.var', { name: 'got', value: 'yes' }], ['n', 'tool.var', { name: 'got', value: 'no' }]], ['s>if', 'if>y>yes', 'if>n>no']); assert.equal(r.vars.got, 'yes'); assert.equal(path_(r), 's if y');
  r = await run(b, [['e', 'logic.each', { list: '{{list}}' }], ['c', 'logic.if', { rules: [{ a: '{{item}}', op: 'is', b: 'b' }] }], ['x', 'logic.break'], ['d', 'tool.var', { name: 'end', value: '{{item}}' }]], ['s>e', 'e>c>each', 'c>x>yes', 'e>d>done']); assert.equal(r.vars.end, 'b'); assert.equal(r.status, 'ok');
  r = await run(b, [['a', 'logic.log'], ['z', 'logic.log']], ['s>a', 'a>z', 'z>a']); assert.equal(r.status, 'failed'); assert.match(r.error, /loop/);
  r = await run(b, [['m', 'tool.math', { a: 1, op: '÷', b: 0 }], ['h', 'tool.var', { name: 'why', value: '{{error.message}}' }]], ['s>m', 'm>h>error']); assert.equal(r.status, 'ok'); assert.match(r.vars.why, /zero/);
  r = await run(b, [['m', 'tool.math', { a: 'cat', b: 1 }]], ['s>m']); assert.equal(r.status, 'failed'); assert.match(r.error, /not a number/); assert.equal(r.steps.at(-1).error, '"First" is "cat", not a number');
  r = await run(b, [['w', 'logic.switch', { value: '{{n}}', cases: [{ is: '4' }, { is: '5' }] }], ['q', 'tool.var', { name: 'hit', value: 1 }]], ['s>w', 'w>q>case1']); assert.equal(r.vars.hit, 1);
});
test('functions return values and cannot recurse forever', async (t) => {
  const b = tempBot(t);
  let r = await run(b, [['c', 'logic.call', { name: 'dbl', input: '{{n}}' }], ['v', 'tool.var', { name: 'r', value: '{{output}}' }], ['f', 'start.function', { name: 'dbl' }], ['m', 'tool.math', { a: '{{input}}', op: '×', b: 2 }], ['ret', 'logic.return', { value: '{{result}}' }]], ['s>c', 'c>v', 'f>m', 'm>ret']); assert.equal(r.vars.r, 10); assert.equal(r.vars.result, undefined);
  r = await run(b, [['c', 'logic.call', { name: 'main' }]], ['s>c']); assert.match(r.error, /circle/);
});
test('saved values', async (t) => {
  const b = tempBot(t); const xp = { name: 'xp', scope: 'member' }; const me = '900000000000000002:900000000000000010';
  for (let i = 0; i < 3; i++) await run(b, [['a', 'data.add', { ...xp, by: 5 }]], ['s>a']); assert.equal(b.store.get('xp', 'member', me), 15);
  await run(b, [['a', 'data.set', { name: 'id', scope: 'global', value: '900000000000000010' }]], ['s>a']); assert.equal(b.store.get('id', 'global', '-'), '900000000000000010'); // IDs stay exact
  b.store.set('xp', 'member', '900000000000000002:900000000000000099', 40); b.store.set('xp', 'member', '1:2', 999);
  let r = await run(b, [['t', 'data.top', xp]], ['s>t']); assert.equal(r.vars.top.text, '1. <@900000000000000099>: 40\n2. <@900000000000000010>: 15');
  r = await run(b, [['c', 'logic.cooldown', { seconds: 60 }], ['x', 'tool.var', { name: 'w', value: '{{cooldown.left}}' }]], ['s>c', 'c>x>wait']); assert.equal(r.vars.w, undefined); const again = vars(); await b.launch(b.triggers[0], again).done; assert.equal(again.w, 60);
  const dry = b.launch(b.triggers[0], vars(), { dry: true }); await dry.done; await b.setFlow(flow([['s', 'start.function', { name: 'x' }], ['a', 'data.add', { ...xp, by: 100 }]], ['s>a'])); await b.launch(b.triggers[0], vars(), { dry: true }).done; assert.equal(b.store.get('xp', 'member', me), 15);
});
test('secrets reach requests but never the log', async (t) => {
  const b = tempBot(t); b.secrets.KEY = 'super"secret'; let seen; const s = http.createServer((q, r) => { seen = q.headers.authorization; r.end('{"ok":1}'); }); await new Promise((ok) => s.listen(0, ok)); t.after(() => s.close());
  const r = await run(b, [['h', 'tool.http', { url: `http://127.0.0.1:${s.address().port}/`, local: true, headers: [{ name: 'Authorization', value: 'Bearer {{secret.KEY}}' }] }]], ['s>h']); assert.equal(r.status, 'ok', r.error); assert.equal(seen, 'Bearer super"secret'); assert.ok(!JSON.stringify(r.steps).includes('super'));
});
test('stopping ends waits', async (t) => { const b = tempBot(t); await b.setFlow(flow([['s', 'start.function', { name: 'x' }], ['w', 'logic.wait', { amount: 5, unit: 'hours' }]], ['s>w'])); const r = b.launch(b.triggers[0], vars()); await new Promise((ok) => setTimeout(ok, 20)); await b.stop(); await r.done; assert.equal(r.record.status, 'stopped'); });
test('commands are built and checked', () => {
  const f = (...names) => flow(names.map(([name, d], i) => [`c${i}`, 'start.command', { name, ...d }]), []);
  const { list, issues } = commands(f(['ticket close'], ['ticket admin wipe'], ['roll', { options: [{ name: 'a', type: 'text' }, { name: 'b', type: 'whole number', required: true, min: 2 }] }])); assert.deepEqual(issues, []); assert.equal(list.length, 2); assert.deepEqual(list[0].options.map((o) => o.type), [1, 2]); assert.deepEqual(list[1].options.map((o) => o.name), ['b', 'a']); assert.equal(list[1].options[0].minValue, 2);
  assert.match(commands(f(['Bad Name!'])).issues[0].message, /cannot be a name/); assert.match(commands(f(['a'], ['a'])).issues[0].message, /two/); assert.match(commands(f(['a'], ['a b'])).issues[0].message, /by itself/); assert.match(commands(f(['a b c'], ['a b'])).issues[0].message, /group/);
  assert.deepEqual(validate(JSON.parse(fs.readFileSync(new URL('../server/starter.json', import.meta.url)))), []);
});
test('schedules know days, months and time zones', () => {
  const at = (c, from) => next(c, Date.parse(from))?.toISOString().slice(0, 16); const ny = 'America/New_York';
  assert.equal(at({ mode: 'daily', time: '9:00, 18:30', zone: ny }, '2026-12-29T14:00:00Z'), '2026-12-29T23:30'); assert.equal(at({ mode: 'daily', time: '9:00', zone: ny }, '2026-07-01T00:00:00Z'), '2026-07-01T13:00', 'summer time');
  assert.equal(at({ mode: 'weekly', days: ['Mon'], time: '9:00', zone: 'America/Chicago' }, '2026-12-29T12:00:00Z'), '2027-01-04T15:00'); assert.equal(at({ mode: 'monthly', day: 31, time: '8:00', zone: 'UTC' }, '2027-02-01T00:00:00Z'), '2027-02-28T08:00');
  assert.equal(at({ mode: 'once', date: '2027-01-31T19:00', zone: 'Asia/Kolkata' }, '2026-12-29T00:00:00Z'), '2027-01-31T13:30'); assert.equal(at({ mode: 'once', date: '2020-01-31T19:00', zone: 'UTC' }, '2026-12-29T00:00:00Z'), undefined); assert.equal(at({ mode: 'every', every: 90 }, '2026-12-29T00:00:00Z'), '2026-12-29T01:30');
  assert.equal(clock(new Date('2026-12-29T05:00:00Z'), ny).hour, 0); for (const c of [{ mode: 'daily', time: '25:00' }, { mode: 'weekly', time: '9:00', days: [] }, { mode: 'daily', time: '9:00', zone: 'Mars/Base' }, { mode: 'once' }, { mode: 'every', every: 0 }]) assert.throws(() => schedule(c));
});
test('functions with inputs and ways out', async (t) => {
  const b = tempBot(t); const staff = [['f', 'start.function', { name: 'staff?', inputs: [{ name: 'who' }], exits: 'yes, no' }], ['i', 'logic.if', { rules: [{ a: '{{input.who}}', b: 'Sam' }] }], ['y', 'logic.return', { exit: 'yes', value: 'hi {{input.who}}' }], ['n', 'logic.return', { exit: 'no' }]]; const inner = ['f>i', 'i>y>yes', 'i>n>no'];
  const go = (who, more = {}) => run(b, [['c', 'logic.call', { name: 'staff?', in: { who }, ...more }], ['a', 'tool.var', { name: 'r', value: 'YES {{output}}' }], ['z', 'tool.var', { name: 'r', value: 'NO' }], ...staff], ['s>c', 'c>a>exit:yes', 'c>z>exit:no', ...inner]);
  assert.equal((await go('{{user.name}}')).vars.r, 'YES hi Sam'); assert.equal((await go('Alex')).vars.r, 'NO');
  const r = await run(b, [['c', 'logic.call', { name: 'g' }], ['f', 'start.function', { name: 'g', exits: 'a,b' }], ['l', 'logic.log', { text: 'x' }]], ['s>c', 'f>l']); assert.match(r.error, /without choosing a or b/); assert.ok(validate(flow([['a', 'start.function', { name: 'x' }], ['b', 'start.function', { name: 'x' }]], [])).some((i) => /two functions/.test(i.message)));
});
test('planned runs are kept, run once and can be cancelled', async (t) => {
  const b = tempBot(t); const later = (data) => run(b, [['p', 'logic.later', { name: 'remind', in: { what: 'tea for {{user.name}}' }, ...data }], ['k', 'tool.var', { name: 'id', value: '{{planned.id}}' }], ['f', 'start.function', { name: 'remind', inputs: [{ name: 'what' }] }], ['g', 'data.set', { name: 'got', scope: 'member', value: '{{input.what}}' }]], ['s>p', 'p>k', 'f>g']);
  const r = await later({ after: 10 }); assert.equal(r.status, 'ok', r.error); assert.equal(b.store.due(Date.now() + 5 * 6e4).length, 0); assert.equal(b.store.due(Date.now() + 11 * 6e4).length, 1);
  b.store.db.exec('UPDATE planned SET at=1'); b.schedule(); await new Promise((ok) => setTimeout(ok, 30)); for (const x of b.timers) clearInterval(x); assert.equal(b.store.get('got', 'member', '900000000000000002:900000000000000010'), 'tea for Sam'); assert.equal(b.store.due().length, 0, 'only once');
  const again = await later({ after: 0, at: Math.floor(Date.now() / 1000) + 600 }); assert.ok(b.store.unplan(again.vars.id)); assert.ok(!b.store.unplan(again.vars.id)); assert.match((await later({ after: 9999, unit: 'days' })).error, /year/);
});
