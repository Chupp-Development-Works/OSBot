import { useCallback, useEffect, useRef, useState } from 'react';
import { api, enc, get } from './api.js';

const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(t).toLocaleDateString(); };
const parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
const WHO = { member: 'Each member', user: 'Each user', server: 'Each server', channel: 'Each channel', global: 'Everyone' };

function Row({ row, onSave, onDelete }) {
  const text = typeof row.value === 'string' ? row.value : JSON.stringify(row.value); const [draft, setDraft] = useState(null); const [error, setError] = useState(''); const [flash, setFlash] = useState(0); const prev = useRef(text);
  useEffect(() => { if (prev.current !== text) { prev.current = text; setFlash((n) => n + 1); } }, [text]);
  const save = async () => { if (draft === null || draft === text) return setDraft(null); try { await onSave(row, typeof row.value === 'string' ? draft : parse(draft)); setDraft(null); setError(''); } catch (e) { setError(e.message); } };
  return <tr><td className="who">{row.avatar && <img src={row.avatar} alt="" />}<span title={row.owner}>{row.name}{row.server && <small>{row.server}</small>}</span></td>
    <td><input key={flash} className={flash ? 'flash' : ''} aria-label={`Value for ${row.name}`} value={draft ?? text} onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setDraft(null); setError(''); } }} />{error && <small className="bad" role="alert">{error}</small>}</td>
    <td><button className="x" aria-label={`Delete value for ${row.name}`} onClick={() => confirm(`Delete this value for ${row.name}?`) && onDelete(row)}>×</button></td></tr>;
}
export function DataPanel({ bot, change }) {
  const [names, setNames] = useState(null); const [open, setOpen] = useState(null); const [rows, setRows] = useState([]); const [q, setQ] = useState(''); const [adding, setAdding] = useState(null); const [error, setError] = useState('');
  const base = open && `bots/${bot}/data/${open.scope}/${enc(open.name)}`;
  const loadNames = useCallback(() => get(`bots/${bot}/data`).then(setNames, (e) => setError(e.message)), [bot]);
  const loadRows = useCallback(() => (base ? get(base).then(setRows, (e) => setError(e.message)) : null), [base]);
  useEffect(() => { setOpen(null); loadNames(); }, [bot, loadNames]); useEffect(() => { setRows([]); loadRows(); }, [loadRows]);
  useEffect(() => { // live edits from the bot
    if (!change) return; const mine = open && change.name === open.name && change.scope === open.scope;
    if (mine && !change.deleted && rows.some((r) => r.owner === change.owner)) setRows((l) => l.map((r) => (r.owner === change.owner ? { ...r, value: change.value } : r)));
    else { const t = setTimeout(() => { loadNames(); if (mine) loadRows(); }, 200); return () => clearTimeout(t); }
  }, [change]); // eslint-disable-line
  const create = async (e) => { e.preventDefault(); setError(''); const { name, scope, owner, value } = adding; try { await api('PUT', `bots/${bot}/data/${scope}/${enc(name.trim())}`, { owner: scope === 'global' ? '-' : owner.trim(), value: parse(value), isNew: true }); setAdding(null); await loadNames(); setOpen({ name: name.trim(), scope }); loadRows(); } catch (x) { setError(x.message); } };
  if (!names) return <div className="scroll pad">{error && <p className="bad">{error}</p>}</div>;
  return <div className="scroll pad">
    {open ? <><button className="back" onClick={() => setOpen(null)}>All values</button><h2>{open.name}</h2><p className="quiet">{WHO[open.scope]} has their own. Changes from the bot show up as they happen.</p>
      {rows.length > 8 && <input type="search" aria-label="Filter" placeholder="Filter by name or ID" value={q} onChange={(e) => setQ(e.target.value)} />}
      <table className="data"><tbody>{rows.filter((r) => !q || `${r.name}${r.owner}`.toLowerCase().includes(q.toLowerCase())).map((r) => <Row key={r.owner} row={r} onSave={(x, value) => api('PUT', base, { owner: x.owner, value, was: x.value }).catch((e) => { if (e.status === 409) setRows((l) => l.map((y) => (y.owner === x.owner ? { ...y, value: e.data.now } : y))); throw e; })} onDelete={(x) => api('DELETE', `${base}/${enc(x.owner)}`).then(loadRows, (e) => setError(e.message))} />)}</tbody></table>{rows.length >= 200 && <p className="quiet">Showing the 200 most recent.</p>}{!rows.length && <p className="quiet">Nothing is saved here.</p>}</>
      : <><h2>Saved data</h2>{!names.length && <p className="quiet">Nothing yet. "Save value" and "Add to number" blocks fill this in while the bot runs.</p>}{names.map((n) => <button key={n.name + n.scope} className="item" onClick={() => setOpen(n)}><b>{n.name}</b><span>{WHO[n.scope]}</span><small>{n.count}</small></button>)}</>}
    {adding ? <form className="addval" onSubmit={create}><div className="field"><label>Name<input required value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} /></label></div><div className="field"><label>Belongs to<select value={adding.scope} onChange={(e) => setAdding({ ...adding, scope: e.target.value })}>{Object.keys(WHO).map((s) => <option key={s}>{s}</option>)}</select></label></div>{adding.scope !== 'global' && <div className="field"><label>{adding.scope === 'member' ? 'Server ID:user ID' : 'ID'}<input required value={adding.owner} onChange={(e) => setAdding({ ...adding, owner: e.target.value })} /></label></div>}<div className="field"><label>Value<input value={adding.value} onChange={(e) => setAdding({ ...adding, value: e.target.value })} /></label></div><div className="acts"><button className="go">Save value</button><button type="button" onClick={() => setAdding(null)}>Cancel</button></div></form> : <button className="wide" onClick={() => setAdding({ name: open?.name ?? '', scope: open?.scope ?? 'member', owner: '', value: '0' })}>Add a value</button>}
    {error && <p className="bad" role="alert">{error}</p>}</div>;
}

export function RunsPanel({ runs, logs, picked, onPick, onStep, pages }) {
  const run = runs.find((r) => r.id === picked);
  if (run) return <div className="scroll pad"><button className="back" onClick={() => onPick(null)}>All runs</button><h2>{run.title}{run.name && <span> {run.name}</span>}</h2><p className="quiet">{run.dry ? 'Test run' : run.who ? `By ${run.who}` : 'Started by itself'}, {ago(run.at)}{run.ms !== undefined && `, took ${run.ms < 1000 ? `${run.ms} ms` : `${(run.ms / 1000).toFixed(1)} s`}`}</p>{run.error && <p className="bad">{run.error}</p>}
    <ol className="steps">{run.steps.map((s) => <li key={s.n} className={s.error ? 'broke' : ''}><button onClick={() => onStep(run, s)}><b>{s.title}</b>{s.port && s.port !== 'next' && <span>{s.port}</span>}<small>{s.ms >= 1 ? `${Math.round(s.ms)} ms` : ''}</small></button></li>)}</ol></div>;
  return <div className="scroll pad"><h2>Runs</h2>{!runs.length && <p className="quiet">The last 50 runs show here. Start the bot, or select a start block and test it.</p>}
    {runs.map((r) => <button key={r.id} className="item run" onClick={() => onPick(r.id)}><i className={r.status} /><b>{r.title}{r.name && ` ${r.name}`}</b><span>{r.dry ? 'Test' : r.who ?? ''}{pages.length > 1 && ` on ${pages.find((p) => p.id === r.page)?.name ?? 'a removed page'}`}</span><small>{r.status === 'running' ? 'running' : ago(r.at)}</small></button>)}
    {logs.length > 0 && <details className="log"><summary>Log</summary>{logs.map((l, i) => <p key={i}><time>{new Date(l.at).toLocaleTimeString()}</time>{l.text}</p>)}</details>}</div>;
}

const PERMS = [0, 1, 2, 4, 6, 10, 11, 13, 14, 15, 16, 18, 20, 21, 22, 23, 24, 27, 28, 29, 30, 34, 35, 38, 40, 42].reduce((n, b) => n | (1n << BigInt(b)), 0n);
export function Settings({ bot, detail, onClose, onSaved, onImport, onExport, setDetail }) {
  const [form, setForm] = useState({ name: bot.name, testServer: bot.testServer, autostart: bot.autostart, token: '' }); const [error, setError] = useState(''); const [secret, setSecret] = useState({ name: '', value: '' }); const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const go = (fn) => async (e) => { e?.preventDefault?.(); setError(''); try { await fn(e); } catch (x) { setError(x.message); } }; const base = `bots/${bot.id}`;
  const save = go(async () => { const { token, ...rest } = form; onSaved(await api('PUT', `${base}/settings`, { ...rest, testServer: rest.testServer.trim(), ...(token ? { token } : {}) })); ref.current.close(); });
  return <dialog ref={ref} className="settings" onClose={onClose}><form onSubmit={save}><h2>Settings</h2>{error && <p className="bad" role="alert">{error}</p>}
    {bot.foreign && <div className="notice"><p><b>This bot already has commands from another program:</b> {bot.foreign.map((c) => `/${c}`).join(', ')}. Discord keeps one list for each bot, so OSBot's commands would replace them.</p><button type="button" className="danger" onClick={go(async () => onSaved(await api('PUT', `${base}/settings`, { replaceCommands: true })))}>Replace those commands</button></div>}
    <div className="field"><label htmlFor="s-name">Name</label><input id="s-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
    <div className="field"><label htmlFor="s-token">Bot token</label><input id="s-token" type="password" autoComplete="off" placeholder={bot.hasToken ? 'Saved. Paste a new one to replace it.' : 'From the Discord Developer Portal, under Bot'} value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} /><small>It stays on this machine and is never shown again. <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">Open the portal</a></small></div>
    {bot.needs.length > 0 && <p className="warn">Your blocks need these switched on in the portal, under Bot: {bot.needs.join(', ')}.</p>}
    {bot.user && <p><a href={`https://discord.com/oauth2/authorize?client_id=${bot.user.id}&scope=bot+applications.commands&permissions=${PERMS}`} target="_blank" rel="noreferrer">Invite {bot.user.name} to a server</a></p>}
    <div className="field"><label htmlFor="s-guild">Test server ID</label><input id="s-guild" inputMode="numeric" value={form.testServer} onChange={(e) => setForm({ ...form, testServer: e.target.value })} /><small>Commands only appear there while you build. Leave empty for every server.</small></div>
    <div className="field"><label className="switch"><input type="checkbox" checked={form.autostart} onChange={(e) => setForm({ ...form, autostart: e.target.checked })} /><span />Start this bot when OSBot starts</label></div>
    <div className="acts"><button className="go">Save settings</button><button type="button" onClick={() => ref.current.close()}>Close</button></div></form>
    <section><h3>Secrets</h3><p className="quiet">For API keys. Use them as {'{{secret.NAME}}'}. They are left out of exports and hidden in runs.</p>{detail.secrets.map((s) => <p className="line" key={s}><code>{s}</code><button onClick={go(async () => { if (confirm(`Delete the secret ${s}?`)) setDetail({ secrets: await api('DELETE', `${base}/secrets/${s}`) }); })}>Delete</button></p>)}
      <form className="inline" onSubmit={go(async () => { setDetail({ secrets: await api('PUT', `${base}/secrets/${enc(secret.name)}`, { value: secret.value }) }); setSecret({ name: '', value: '' }); })}><input aria-label="Secret name" placeholder="NAME" required value={secret.name} onChange={(e) => setSecret({ ...secret, name: e.target.value })} /><input aria-label="Secret value" type="password" autoComplete="off" placeholder="Value" required value={secret.value} onChange={(e) => setSecret({ ...secret, value: e.target.value })} /><button>Add</button></form></section>
    <section><h3>Files</h3><p className="quiet">Sounds and pictures for "Play audio" and "Attach files". Use the file name in a block.</p>{detail.files.map((x) => <p className="line" key={x.name}><code>{x.name}</code><small>{(x.size / 1e6).toFixed(1)} MB</small><button onClick={go(async () => { if (confirm(`Delete ${x.name}?`)) setDetail({ files: await api('DELETE', `${base}/files/${enc(x.name)}`) }); })}>Delete</button></p>)}<label className="upload">Upload a file<input type="file" onChange={go(async (e) => { const x = e.target.files[0]; if (x) setDetail({ files: await api('PUT', `${base}/files/${enc(x.name)}`, new Blob([x])) }); e.target.value = ''; })} /></label></section>
    <section><h3>Share this bot</h3><p className="quiet">An export holds the flows only: no token, secrets, files or saved data.</p><div className="acts"><button onClick={onExport}>Export flows</button><label className="upload">Import flows<input type="file" accept=".json,application/json" onChange={go(async (e) => { const x = e.target.files[0]; e.target.value = ''; if (!x) return; onImport(JSON.parse(await x.text())); ref.current.close(); })} /></label></div></section></dialog>;
}
