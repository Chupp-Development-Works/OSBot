import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, get, tone } from './api.js';
import { Dialog, Mark, Menu, Sure, go } from './ui.jsx';
import Account from './Account.jsx';

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }); const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The bot's biggest page, drawn small. */
function Look({ look, blocks }) {
  const { nodes, wires } = look; if (!nodes.length) return <p>No blocks yet</p>;
  const xs = nodes.map((n) => n[0]); const ys = nodes.map((n) => n[1]); const x = Math.min(...xs) - 40; const y = Math.min(...ys) - 40; const w = Math.max(...xs) + 260 - x; const h = Math.max(...ys) + 130 - y;
  return <svg viewBox={`${x} ${y} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">{wires.map(([a, b], i) => { const x1 = nodes[a][0] + 220; const y1 = nodes[a][1] + 45; const x2 = nodes[b][0]; const y2 = nodes[b][1] + 17; return <path key={i} d={`M${x1} ${y1}C${x1 + 45} ${y1} ${x2 - 45} ${y2} ${x2} ${y2}`} />; })}{nodes.map(([nx, ny, type], i) => <g key={i} className={tone(blocks.get(type))} transform={`translate(${nx} ${ny})`}><rect className="body" width="220" height="80" rx="10" /><rect className="head" width="220" height="32" rx="10" /></g>)}</svg>;
}

export default function Home({ me, onOut }) {
  const [d, setD] = useState(null); const [cat, setCat] = useState([]); const [error, setError] = useState(''); const [making, setMaking] = useState(null); const [busy, setBusy] = useState(null); const [asking, setAsking] = useState(null); const blocks = useMemo(() => new Map(cat.map((b) => [b.type, b])), [cat]);
  const load = useCallback(() => get('bots').then(setD, (e) => (e.status === 401 ? onOut() : setError(e.message))), [onOut]);
  useEffect(() => { document.title = 'Your bots - OSBot'; load(); get('blocks').then((x) => setCat(x.blocks), () => {});
    const es = new EventSource('/api/events'); es.onerror = () => { if (es.readyState === 2) onOut(); }; es.onmessage = (m) => { const e = JSON.parse(m.data); if (e.type === 'bots' || e.type === 'flow') load(); if (e.type === 'status') setD((x) => x && { ...x, bots: x.bots.map((b) => (b.id === e.data.id ? { ...b, ...e.data } : b)) }); }; return () => es.close(); }, [load, onOut]);
  const run = async (task) => { setError(''); try { const x = await task(); if (x?.bots) setD(x); } catch (e) { setError(e.message); } };
  const power = async (b) => { setBusy(b.id); await run(async () => { await api('POST', `bots/${b.id}/${b.status === 'off' ? 'start' : 'stop'}`); }); setBusy(null); };
  const open = (b, at = '') => (e) => { if (e?.metaKey || e?.ctrlKey || e?.button) return; e?.preventDefault?.(); go(`/bots/${b.id}${at}`); };
  const bots = d ? [...d.bots].sort((a, b) => a.name.localeCompare(b.name)) : []; const on = bots.filter((b) => b.status === 'on').length;
  return <div className="home"><header className="top"><Mark /><span className="gap" /><Account me={me} onOut={onOut} /></header>
    <main><div className="title"><div><h1>Your bots</h1>{d && bots.length > 0 && <p className="quiet">{on ? `${on} of ${bots.length} online` : bots.length === 1 ? 'Not online' : 'None online'}</p>}</div><button className="go" onClick={() => setMaking({ name: '', start: 'examples' })}>New bot</button></div>{error && <p className="bad" role="alert">{error}</p>}
      {d && !bots.length && <p className="quiet none">There are no bots here. Make one to start drawing.</p>}
      <ul className="cards">{bots.map((b) => <li key={b.id} className="card"><a className="look" href={`/bots/${b.id}`} tabIndex={-1} aria-hidden="true" onClick={open(b)}>{blocks.size > 0 && <Look look={b.look} blocks={blocks} />}</a>
        <div className="about">{b.user?.avatar ? <img src={b.user.avatar} alt="" /> : <img src="/icon.svg" alt="" className="plainface" />}<div><a href={`/bots/${b.id}`} onClick={open(b)}>{b.name}</a><span className={`state ${b.status}`}>{b.status === 'on' ? `Online in ${many(b.servers, 'server')}` : b.status === 'starting' ? 'Connecting…' : b.hasToken ? 'Stopped' : 'No token yet'}</span></div>
          <Menu label={`More for ${b.name}`} className="more" summary={<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10h.01M10 10h.01M15.5 10h.01" /></svg>}><button onClick={open(b, '#settings')}>Settings</button><button onClick={() => setMaking({ name: `${b.name} copy`.slice(0, 60), from: b.id, of: b.name })}>Make a copy</button><button className="danger" onClick={() => setAsking(b.id)}>Delete</button></Menu></div>
        {b.error && <p className="bad">{b.error}</p>}{b.foreign && <p className="warn">Its commands are on hold. Open Settings to review.</p>}
        {asking === b.id ? <Sure yes="Delete bot" onNo={() => setAsking(null)} onYes={() => { setAsking(null); run(() => api('DELETE', `bots/${b.id}`)); }}>Delete {b.name}?{b.status !== 'off' && ' It goes offline.'} You can put it back from Deleted.</Sure> : <div className="foot"><small>{many(b.commands, 'command')} on {many(b.pages, 'page')}{b.edited && <><br />Changed {day.format(b.edited)}</>}</small>{b.hasToken ? <button disabled={busy === b.id || b.status === 'starting'} onClick={() => power(b)}>{b.status === 'off' ? 'Start' : 'Stop'}</button> : <button onClick={open(b, '#settings')}>Add token</button>}</div>}</li>)}</ul>
      {d?.deleted.length > 0 && <details className="gone"><summary>Deleted <small>{d.deleted.length}</small></summary><ul>{d.deleted.map((x) => <li key={x.id}><b>{x.name}</b><small>{day.format(x.at)}</small><button onClick={() => run(() => api('POST', `deleted/${x.id}`))}>Put it back</button>{me.manages && <button className="danger" onClick={() => setAsking(x.id)}>Delete for good</button>}{asking === x.id && <Sure yes="Delete for good" onNo={() => setAsking(null)} onYes={() => { setAsking(null); run(() => api('DELETE', `deleted/${x.id}`)); }}>The flows, saved data, files and token of {x.name} are gone after this.</Sure>}</li>)}</ul></details>}</main>
    {making && <Dialog title={making.from ? `Copy ${making.of}` : 'New bot'} onClose={() => setMaking(null)}>{(close) => <form onSubmit={async (e) => { e.preventDefault(); try { const b = await api('POST', 'bots', { name: making.name, ...(making.from ? { from: making.from } : { start: making.start }) }); close(); go(`/bots/${b.id}`); } catch (x) { setMaking({ ...making, error: x.message }); } }}>
      <div className="field"><label>Name<input autoFocus required maxLength={60} value={making.name} onChange={(e) => setMaking({ ...making, name: e.target.value })} /></label></div>
      {making.from ? <p className="quiet">The copy has the same flows and files. The token, secrets and saved data stay behind, so give it a Discord bot of its own.</p> : <fieldset className="choose"><legend>Start with</legend>{[['examples', 'Examples', 'Ping, dice, XP, tickets and voice'], ['blank', 'An empty page', 'Draw everything yourself']].map(([k, t, s]) => <label key={k}><input type="radio" name="start" checked={making.start === k} onChange={() => setMaking({ ...making, start: k })} /><span><b>{t}</b><small>{s}</small></span></label>)}</fieldset>}
      {making.error && <p className="bad" role="alert">{making.error}</p>}<div className="acts"><button className="go">{making.from ? 'Make the copy' : 'Make bot'}</button><button type="button" onClick={close}>Cancel</button></div></form>}</Dialog>}
  </div>;
}
