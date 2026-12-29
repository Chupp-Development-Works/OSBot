import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const SCOPES = ['member', 'user', 'server', 'channel', 'global'];

export function writeJson(file, value, mode = 0o644) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode });
  fs.renameSync(tmp, file); // atomic: a crash never leaves half a flow
}
export const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);

/** Named values for one bot. All calls are synchronous, so a read-then-write
 *  such as add() cannot interleave with an edit from the data panel. */
export class Store {
  constructor(file, onChange = () => {}) {
    this.onChange = onChange;
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS vars(scope TEXT, owner TEXT, name TEXT, value TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(name,scope,owner)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS cooldowns(key TEXT PRIMARY KEY, until INTEGER NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS planned(id TEXT PRIMARY KEY, at INTEGER NOT NULL, name TEXT NOT NULL, vars TEXT NOT NULL) WITHOUT ROWID;`);
    const p = (s) => this.db.prepare(s);
    this.q = {
      get: p('SELECT value FROM vars WHERE name=? AND scope=? AND owner=?'),
      set: p('INSERT INTO vars VALUES(?,?,?,?,?) ON CONFLICT(name,scope,owner) DO UPDATE SET value=excluded.value, updated=excluded.updated'),
      del: p('DELETE FROM vars WHERE name=? AND scope=? AND owner=?'),
      names: p('SELECT name, scope, COUNT(*) count FROM vars GROUP BY name, scope ORDER BY name, scope'),
      rows: p('SELECT owner, value, updated FROM vars WHERE name=? AND scope=? ORDER BY updated DESC LIMIT ? OFFSET ?'),
      top: p(`SELECT owner, value FROM vars WHERE name=? AND scope=? AND owner LIKE ? AND json_type(value) IN ('integer','real') ORDER BY CAST(value AS REAL) DESC LIMIT ?`),
      cdGet: p('SELECT until FROM cooldowns WHERE key=?'),
      cdSet: p('INSERT INTO cooldowns VALUES(?,?) ON CONFLICT(key) DO UPDATE SET until=excluded.until'),
      plan: p('INSERT INTO planned VALUES(?,?,?,?)'), unplan: p('DELETE FROM planned WHERE id=?'), due: p('SELECT * FROM planned WHERE at<=? ORDER BY at LIMIT 50'), planned: p('SELECT COUNT(*) n FROM planned'),
      cdPurge: p('DELETE FROM cooldowns WHERE until<?'),
    };
  }
  get(name, scope, owner) { const r = this.q.get.get(name, scope, owner); return r && JSON.parse(r.value); }
  set(name, scope, owner, value) {
    if (value === undefined) value = null;
    this.q.set.run(scope, owner, name, JSON.stringify(value), Date.now());
    this.onChange({ name, scope, owner, value });
    return value;
  }
  add(name, scope, owner, by) {
    const now = this.get(name, scope, owner) ?? 0;
    if (typeof now !== 'number') throw new Error(`"${name}" holds ${JSON.stringify(now)}, which is not a number`);
    return this.set(name, scope, owner, now + by);
  }
  del(name, scope, owner) { this.q.del.run(name, scope, owner); this.onChange({ name, scope, owner, deleted: true }); }
  names() { return this.q.names.all(); }
  rows(name, scope, limit = 200, offset = 0) { return this.q.rows.all(name, scope, limit, offset).map((r) => ({ ...r, value: JSON.parse(r.value) })); }
  top(name, scope, limit, prefix = '') { return this.q.top.all(name, scope, `${prefix}%`, limit).map((r) => ({ owner: r.owner, value: JSON.parse(r.value) })); }
  /** Returns seconds left, or 0 after starting a new cooldown. */
  cooldown(key, seconds) {
    const now = Date.now();
    const until = this.q.cdGet.get(key)?.until ?? 0;
    if (until > now) return Math.ceil((until - now) / 1000);
    this.q.cdPurge.run(now);
    this.q.cdSet.run(key, now + seconds * 1000);
    return 0;
  }
  plan(id, at, name, vars) { if (this.q.planned.get().n >= 5000) throw new Error('5,000 runs are planned already'); this.q.plan.run(id, at, name, JSON.stringify(vars)); }
  unplan(id) { return this.q.unplan.run(id).changes > 0; }
  due(now = Date.now()) { return this.q.due.all(now).map((r) => ({ ...r, vars: JSON.parse(r.vars) })); }
  close() { this.db.close(); }
}

/** Test runs read real values but keep their writes to themselves. */
export class DryStore extends Store {
  constructor(real) { super(':memory:'); this.real = real; this.gone = new Set(); }
  get(n, s, o) { return super.get(n, s, o) ?? (this.gone.has(`${n}|${s}|${o}`) ? undefined : this.real.get(n, s, o)); }
  del(n, s, o) { super.del(n, s, o); this.gone.add(`${n}|${s}|${o}`); }
  top(...a) { return this.real.top(...a); }
}

export const fileIn = (dir, name) => {
  const full = path.resolve(dir, name);
  if (!full.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(full)) throw new Error(`No file called "${name}" in this bot's files folder`);
  return full;
};
