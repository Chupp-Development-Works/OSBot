import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BackgroundVariant, Controls, ReactFlow, addEdge, reconnectEdge, useReactFlow } from '@xyflow/react';
import { Editor } from './context.js';
import { Block, Wire } from './Block.jsx';
import Palette from './Palette.jsx';
import Inspector from './Inspector.jsx';
import { DataPanel, RunsPanel, Settings } from './Panels.jsx';
import { api, get, toCanvas, toFlow, uid } from './api.js';
import { Mark } from './main.jsx';

const nodeTypes = { block: Block }; const edgeTypes = { wire: Wire };
const typing = (e) => e.target.closest?.('input, textarea, select, dialog, [contenteditable]');

/** Which blocks and wires a run went through. */
function traceOf(run, page) {
  if (!run || run.page !== page.id) return null; const nodes = new Map(); const ports = new Set();
  for (const s of run.steps ?? []) { const was = nodes.get(s.node); nodes.set(s.node, { ...s, times: (was?.times ?? 0) + 1, error: s.error }); if (s.port) ports.add(`${s.node}>${s.port}`); }
  // Loops leave by "done", but their body ran through "each".
  return { nodes, edges: new Set(page.edges.filter((e) => nodes.has(e.target) && (ports.has(`${e.source}>${e.sourceHandle}`) || (e.sourceHandle === 'each' && nodes.has(e.source)))).map((e) => e.id)) };
}

export default function App({ mode, onOut }) {
  const [cat, setCat] = useState(null); const [bots, setBots] = useState([]); const [botId, setBotId] = useState(null); const [detail, setDetailRaw] = useState(null);
  const [pages, setPages] = useState(null); const [pageId, setPageId] = useState(null); const [rev, setRev] = useState(0); const [saved, setSaved] = useState(null); const [issueList, setIssues] = useState([]);
  const [runs, setRuns] = useState([]); const [logs, setLogs] = useState([]); const [pickedRun, setPickedRun] = useState(null); const [live, setLive] = useState(null); const [places, setPlaces] = useState([]); const [change, setChange] = useState(null);
  const [tab, setTab] = useState('block'); const [settings, setSettings] = useState(false); const [quick, setQuick] = useState(null); const [note, setNote] = useState(null); const [stale, setStale] = useState(false); const [drawer, setDrawer] = useState(null); const [offline, setOffline] = useState(false);
  const flow = useReactFlow(); const past = useRef([]); const future = useRef([]); const stamp = useRef({}); const clip = useRef(null); const wrap = useRef(null); const now = useRef({}); const liveTimer = useRef(0);
  const blocks = useMemo(() => new Map((cat?.blocks ?? []).map((b) => [b.type, b])), [cat]);
  const page = pages?.find((p) => p.id === pageId) ?? pages?.[0]; const bot = bots.find((b) => b.id === botId); const body = useMemo(() => pages && JSON.stringify(toFlow(pages)), [pages]); const dirty = body !== saved;
  now.current = { pages, page, rev, dirty, botId };
  const say = useCallback((text, kind = 'ok') => { const id = uid(); setNote({ id, text, kind }); setTimeout(() => setNote((n) => (n?.id === id ? null : n)), kind === 'bad' ? 7000 : 2500); }, []);
  const setDetail = (d) => setDetailRaw((x) => ({ ...x, ...d })); const putBot = useCallback((b) => setBots((l) => l.map((x) => (x.id === b.id ? { ...x, ...b } : x))), []);

  // ---- loading
  const open = useCallback(async (id) => {
    const d = await get(`bots/${id}`); const p = toCanvas(d.flow); past.current = []; future.current = [];
    setBotId(id); setDetailRaw(d); setPages(p); setPageId((was) => (p.some((x) => x.id === was) ? was : p[0].id)); setRev(d.rev); setSaved(JSON.stringify(toFlow(p))); setIssues(d.issues); setStale(false); setPickedRun(null); setLive(null); setLogs([]);
    get(`bots/${id}/runs`).then(setRuns); get(`bots/${id}/places`).then(setPlaces); try { localStorage.osbot = id; } catch { /* private mode */ }
  }, []);
  useEffect(() => { (async () => { try { const [c, b] = await Promise.all([get('blocks'), get('bots')]); setCat(c); setBots(b); let last; try { last = localStorage.osbot; } catch { /* private mode */ } await open(b.some((x) => x.id === last) ? last : b[0].id); } catch (e) { if (e.status === 401) onOut(); else say(e.message, 'bad'); } })(); }, [open, onOut, say]);
  useEffect(() => { // live feed
    const es = new EventSource('/api/events'); let dropped = false;
    es.onerror = () => { dropped = true; setOffline(true); if (es.readyState === 2) onOut(); };
    es.onopen = () => { setOffline(false); if (dropped && now.current.botId) { dropped = false; get(`bots/${now.current.botId}/runs`).then(setRuns).catch(() => {}); get('bots').then(setBots).catch(() => {}); } };
    es.onmessage = (m) => {
      const { type, bot: from, data } = JSON.parse(m.data); if (type === 'status') { putBot(data); if (from === now.current.botId && data.status === 'on') get(`bots/${from}/places`).then(setPlaces).catch(() => {}); return; }
      if (from !== now.current.botId) return;
      if (type === 'flow' && data.rev > now.current.rev) setTimeout(() => { if (data.rev > now.current.rev) setStale(true); }, 1500);
      if (type === 'data') setChange({ ...data, k: uid() }); if (type === 'log') setLogs((l) => [data, ...l].slice(0, 100));
      if (type === 'run') { setRuns((l) => (l.some((r) => r.id === data.id) ? l.map((r) => (r.id === data.id ? { ...r, ...data, steps: data.steps ?? r.steps } : r)) : [data, ...l].slice(0, 50))); clearTimeout(liveTimer.current); setLive(data.id); if (data.status !== 'running') liveTimer.current = setTimeout(() => setLive(null), 5000); }
      if (type === 'step') setRuns((l) => l.map((r) => (r.id === data.run && !r.steps?.some((s) => s.n === data.step.n) ? { ...r, steps: [...(r.steps ?? []), data.step] } : r)));
    };
    return () => es.close();
  }, [onOut, putBot]);
  useEffect(() => { const f = (e) => { if (now.current.dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, []);

  // ---- editing. Snapshots share unchanged objects, so keeping 100 is cheap.
  const commit = useCallback((key) => { const t = Date.now(); if (key && stamp.current.key === key && t - stamp.current.t < 1200) { stamp.current.t = t; return; } stamp.current = { key, t }; past.current = [...past.current.slice(-99), now.current.pages]; future.current = []; }, []);
  const travel = useCallback((from, to) => { if (!from.current.length) return; to.current.push(now.current.pages); const p = from.current.pop(); stamp.current = {}; setPages(p); }, []);
  const edit = useCallback((fn) => setPages((l) => l.map((p) => (p.id === now.current.page.id ? { ...p, ...fn(p) } : p))), []);
  const add = useCallback((type, position, from) => {
    commit(); const id = uid(); const def = blocks.get(type); const links = from && def.kind !== 'trigger';
    edit((p) => ({ nodes: [...p.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), { id, type: 'block', position, selected: true, data: { block: type, f: {} } }], edges: links ? [...p.edges, { id: uid(), type: 'wire', source: from.node, sourceHandle: from.port, target: id }] : p.edges }));
    setTab('block'); setPickedRun(null); setQuick(null); setDrawer((d) => (d === 'blocks' ? 'side' : d));
  }, [blocks, commit, edit]);
  const addHere = (type) => { const r = wrap.current.getBoundingClientRect(); const sel = page.nodes.filter((n) => n.selected); const one = sel.length === 1 && blocks.get(sel[0].data.block); const def = blocks.get(type);
    if (one && def.kind !== 'trigger') { const port = one.ports[0] && !one.dynamicPorts ? one.ports[0] : null; const free = port && !page.edges.some((e) => e.source === sel[0].id && e.sourceHandle === port); add(type, { x: sel[0].position.x + 300, y: sel[0].position.y + (free ? 0 : 130) }, free ? { node: sel[0].id, port } : null); } else { const n = page.nodes.length % 6; const at = flow.screenToFlowPosition({ x: r.x + r.width / 2 - 100, y: r.y + r.height / 3 }); add(type, { x: at.x + n * 16, y: at.y + n * 16 }); } };
  const remove = useCallback((ids) => { commit(); edit((p) => ({ nodes: p.nodes.filter((n) => !ids.has(n.id)), edges: p.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target)) })); }, [commit, edit]);
  const paste = useCallback((c, dx = 40) => { if (!c?.nodes.length) return; commit(); const map = new Map(c.nodes.map((n) => [n.id, uid()]));
    edit((p) => ({ nodes: [...p.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...c.nodes.map((n) => ({ id: map.get(n.id), type: 'block', selected: true, position: { x: n.position.x + dx, y: n.position.y + dx }, data: structuredClone(n.data) }))], edges: [...p.edges, ...c.edges.map((e) => ({ ...e, id: uid(), selected: false, source: map.get(e.source), target: map.get(e.target) }))] })); }, [commit, edit]);
  const grab = () => { const p = now.current.page; const nodes = p.nodes.filter((n) => n.selected); const ids = new Set(nodes.map((n) => n.id)); return { nodes, edges: p.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) }; };

  const save = useCallback(async () => {
    const { pages: p, rev: r, botId: id } = now.current; const f = toFlow(p);
    try { const x = await api('PUT', `bots/${id}/flow`, { flow: f, rev: r }); now.current.rev = x.rev; setRev(x.rev); setSaved(JSON.stringify(f)); setIssues(x.issues); const bad = x.issues.filter((i) => i.level === 'error').length; say(bad ? `Saved. ${bad} ${bad === 1 ? 'block needs' : 'blocks need'} fixing` : 'Saved'); return true; } catch (e) { if (e.status === 409) setStale(true); if (e.status === 401) say('You were signed out. Sign in again in another tab, then save.', 'bad'); else say(e.message, 'bad'); return false; }
  }, [say]);
  const power = async () => { try { if (bot.status !== 'off') putBot(await api('POST', `bots/${botId}/stop`)); else { if (!bot.hasToken) return setSettings(true); if (dirty && !(await save())) return; putBot(await api('POST', `bots/${botId}/start`)); } } catch (e) { say(e.message, 'bad'); } };
  const test = async (node, text) => { let vars; try { vars = JSON.parse(text); } catch { return say('The sample is not valid JSON', 'bad'); } if (dirty && !(await save())) return; try { const { run } = await api('POST', `bots/${botId}/test`, { page: page.id, node: node.id, vars }); setTab('runs'); setPickedRun(run); } catch (e) { say(e.message, 'bad'); } };

  const keys = useRef(); keys.current = (e) => {
    const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase(); if (mod && k === 's') { e.preventDefault(); if (now.current.dirty) save(); return; }
    if (typing(e) || settings) return;
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) travel(future, past); else travel(past, future); } else if (mod && k === 'y') { e.preventDefault(); travel(future, past); } else if (mod && k === 'c' && !String(getSelection())) clip.current = grab(); else if (mod && k === 'v') paste(clip.current); else if (mod && k === 'd') { e.preventDefault(); paste(grab()); } else if (mod && k === 'a') { e.preventDefault(); edit((p) => ({ nodes: p.nodes.map((n) => ({ ...n, selected: true })) })); } else if (k === 'escape') setQuick(null);
  };
  useEffect(() => { const f = (e) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  const shownRun = runs.find((r) => r.id === (pickedRun ?? live)); const trace = useMemo(() => (page ? traceOf(shownRun, page) : null), [shownRun, page]);
  const issues = useMemo(() => { const m = new Map(); for (const i of issueList) if (!m.has(i.node) || i.level === 'error') m.set(i.node, i); return m; }, [issueList]);
  const ctx = useMemo(() => ({ blocks, issues, trace, places }), [blocks, issues, trace, places]);
  if (!pages || !bot || !page) return <p className="loading">Loading…{note && ` ${note.text}`}</p>;
  const picked = page.nodes.filter((n) => n.selected); const one = picked.length === 1 ? picked[0] : null;

  const connect = (c) => { commit(); edit((p) => ({ edges: addEdge({ ...c, id: uid(), type: 'wire' }, p.edges) })); };
  const dropWire = (e, s) => { if (s.toNode || !s.fromNode || s.fromHandle?.type !== 'source' || e.target.closest?.('.block')) return; const pt = 'changedTouches' in e ? e.changedTouches[0] : e; const r = wrap.current.getBoundingClientRect(); setQuick({ x: Math.min(pt.clientX - r.x, r.width - 270), y: Math.min(pt.clientY - r.y, Math.max(10, r.height - 380)), at: flow.screenToFlowPosition({ x: pt.clientX, y: pt.clientY }), from: { node: s.fromNode.id, port: s.fromHandle.id ?? 'next' } }); };
  const newPage = () => { const name = prompt('Name for the new page'); if (!name?.trim()) return; commit(); const id = uid(); setPages([...pages, { id, name: name.trim().slice(0, 60), nodes: [], edges: [] }]); setPageId(id); };
  const renamePage = (p) => { const name = prompt('Page name. Leave empty to delete the page.', p.name); if (name === null) return; if (!name.trim()) { if (pages.length === 1) return say('A bot needs at least one page', 'bad'); if (p.nodes.length && !confirm(`Delete "${p.name}" and its ${p.nodes.length} blocks?`)) return; commit(); setPages(pages.filter((x) => x.id !== p.id)); return; } commit(); setPages(pages.map((x) => (x.id === p.id ? { ...x, name: name.trim().slice(0, 60) } : x))); };
  const newBot = async () => { const name = prompt('Name for the new bot'); if (!name?.trim()) return; try { const b = await api('POST', 'bots', { name }); setBots((l) => [...l, b]); await open(b.id); } catch (e) { say(e.message, 'bad'); } };
  const exportIt = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(toFlow(pages), null, 2)], { type: 'application/json' })); a.download = `${bot.id}.osbot.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const importIt = (f) => { if (!Array.isArray(f?.pages) || !f.pages.every((p) => Array.isArray(p?.nodes) && Array.isArray(p?.edges))) throw new Error('That file is not an OSBot export'); commit(); const fresh = toCanvas(f).map((p) => ({ ...p, id: uid() })); setPages([...pages, ...fresh]); setPageId(fresh[0].id); say(`Added ${fresh.length} ${fresh.length === 1 ? 'page' : 'pages'}. Save to use them.`); };
  const status = { on: `Online${bot.servers ? ` in ${bot.servers} ${bot.servers === 1 ? 'server' : 'servers'}` : ''}`, starting: 'Connecting…', off: 'Stopped' }[bot.status];

  return <Editor.Provider value={ctx}><div className={`app${drawer ? ` show-${drawer}` : ''}`}>
    <header className="top"><Mark />
      <select aria-label="Bot" value={botId} onChange={(e) => { if (e.target.value === '+') return newBot(); if (dirty && !confirm('Leave without saving?')) return; open(e.target.value); }}>{bots.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}<option value="+">New bot…</option></select>
      <span className={`state ${bot.status}`}>{offline ? 'Lost contact, retrying' : status}</span><span className="gap" />
      <button onClick={() => setSettings(true)}>Settings{bot.foreign && <i className="dot" />}</button><button onClick={power} className={bot.status === 'off' ? 'start' : ''}>{bot.status === 'off' ? 'Start bot' : 'Stop bot'}</button><button className="go" disabled={!dirty} onClick={save}>{dirty ? 'Save' : 'Saved'}</button>
      {mode === 'password' && <button className="plain" onClick={async () => { if (dirty && !confirm('Leave without saving?')) return; await api('POST', 'logout'); onOut(); }}>Sign out</button>}</header>
    {(bot.error || stale || bot.foreign) && <div className="banner" role="alert">{stale ? <>This bot was changed in another window.<button onClick={() => { if (!dirty || confirm('Drop your unsaved changes and load the other version?')) open(botId); }}>Load that version</button></> : bot.error ? bot.error : <>Commands are on hold: this bot has some from another program.<button onClick={() => setSettings(true)}>Review</button></>}</div>}
    <aside className="left"><Palette onPick={addHere} /></aside>
    <main className="canvas" ref={wrap} onDragOver={(e) => { if (e.dataTransfer.types.includes('osbot/block')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }} onDrop={(e) => { const t = e.dataTransfer.getData('osbot/block'); if (t) { e.preventDefault(); add(t, flow.screenToFlowPosition({ x: e.clientX - 20, y: e.clientY - 15 })); } }}>
      <nav className="pages" aria-label="Pages">{pages.map((p) => <button key={p.id} aria-current={p.id === page.id} onClick={() => (p.id === page.id ? renamePage(p) : (setPageId(p.id), setQuick(null)))} title={p.id === page.id ? 'Click to rename or delete' : undefined}>{p.name}</button>)}<button aria-label="New page" onClick={newPage}>+</button></nav>
      <ReactFlow key={`${botId}${page.id}`} nodes={page.nodes} edges={page.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={(c) => edit((p) => ({ nodes: c.applyTo(p.nodes) }))} onEdgesChange={(c) => edit((p) => ({ edges: c.applyTo(p.edges) }))} onConnect={connect} onConnectEnd={dropWire}
        onReconnect={(old, c) => { commit(); edit((p) => ({ edges: reconnectEdge(old, c, p.edges) })); }} onBeforeDelete={async () => { commit(); return true; }} onNodeDragStart={() => commit()} onSelectionDragStart={() => commit()} onNodeClick={() => { if (!pickedRun) setTab('block'); }} onPaneClick={() => { setQuick(null); setDrawer(null); }}
        isValidConnection={(c) => c.source !== c.target} deleteKeyCode={['Backspace', 'Delete']} nodeDragThreshold={3} fitView fitViewOptions={{ padding: 60, maxZoom: 1 }} minZoom={0.15} connectionRadius={34} proOptions={{ hideAttribution: false }}>
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} /><Controls showInteractive={false} /></ReactFlow>
      {!page.nodes.length && <p className="empty">Add a start block from the left, then pull a wire out of its right side.</p>}
      {quick && <div className="quick" style={{ left: quick.x, top: quick.y }}><Palette onlyBlocks autoFocus onPick={(t) => add(t, { x: quick.at.x, y: quick.at.y - 24 }, quick.from)} /></div>}
      {shownRun && trace && <p className={`runbar ${shownRun.status}`}>{shownRun.dry ? 'Test run' : 'Run'}: {{ running: 'going', ok: 'finished', failed: 'failed', stopped: 'stopped' }[shownRun.status]}{pickedRun && <button onClick={() => setPickedRun(null)}>Close run</button>}</p>}
      {note && <p className={`toast ${note.kind}`} role="status">{note.text}</p>}</main>
    <aside className="right"><div className="tabs" role="tablist">{[['block', 'Block'], ['data', 'Data'], ['runs', 'Runs']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'data' ? <DataPanel bot={botId} change={change} /> : tab === 'runs' ? <RunsPanel runs={runs} logs={logs} picked={pickedRun} pages={pages} onPick={(id) => { setPickedRun(id); const r = runs.find((x) => x.id === id); if (r && pages.some((p) => p.id === r.page)) setPageId(r.page); }} onStep={(r, s) => { const p = pages.find((x) => x.nodes.some((n) => n.id === s.node)); if (!p) return say('That block is gone', 'bad'); setPageId(p.id); setPages((l) => l.map((x) => (x.id === p.id ? { ...x, nodes: x.nodes.map((n) => ({ ...n, selected: n.id === s.node })) } : x))); setTab('block'); const n = p.nodes.find((x) => x.id === s.node); setTimeout(() => flow.setCenter(n.position.x + 110, n.position.y + 50, { zoom: 1, duration: 250 }), 60); }} />
        : one ? <Inspector key={one.id} page={page} node={one} onChange={(f) => { commit(`f-${one.id}`); edit((p) => ({ nodes: p.nodes.map((n) => (n.id === one.id ? { ...n, data: { ...n.data, f } } : n)) })); }} onTest={(t) => test(one, t)} onDelete={() => remove(new Set([one.id]))} onDuplicate={() => paste(grab())} />
          : <div className="scroll pad">{picked.length > 1 ? <><h2>{picked.length} blocks selected</h2><div className="acts"><button onClick={() => paste(grab())}>Duplicate</button><button className="danger" onClick={() => remove(new Set(picked.map((n) => n.id)))}>Delete</button></div></> : <><h2>{page.name}</h2><p className="quiet">Select a block to fill it in. Pull a wire into empty space to add the next one.</p>{issueList.filter((i) => page.nodes.some((n) => n.id === i.node)).map((i, k) => <button key={k} className="item" onClick={() => edit((p) => ({ nodes: p.nodes.map((n) => ({ ...n, selected: n.id === i.node })) }))}><b>{blocks.get(page.nodes.find((n) => n.id === i.node).data.block)?.title ?? 'Unknown block'}</b><span className={i.level === 'error' ? 'bad' : 'warn'}>{i.message}</span></button>)}</>}</div>}</aside>
    <nav className="phone"><button aria-pressed={drawer === 'blocks'} onClick={() => setDrawer(drawer === 'blocks' ? null : 'blocks')}>Add block</button><button aria-pressed={drawer === 'side'} onClick={() => setDrawer(drawer === 'side' ? null : 'side')}>{one ? 'Edit block' : 'Data and runs'}</button></nav>
    {settings && <Settings bot={bot} detail={detail} setDetail={setDetail} onClose={() => setSettings(false)} onSaved={(b) => { putBot(b); say('Saved'); }} onImport={importIt} onExport={exportIt} />}
  </div></Editor.Provider>;
}
