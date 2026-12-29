import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BackgroundVariant, Controls, ReactFlow, addEdge, reconnectEdge, useReactFlow } from '@xyflow/react';
import { Editor } from './context.js';
import { Block, Wire } from './Block.jsx';
import Palette from './Palette.jsx';
import Inspector from './Inspector.jsx';
import { DataPanel, RunsPanel, Settings } from './Panels.jsx';
import { api, get, toCanvas, toFlow, uid, functionsIn } from './api.js';
import { Choose, Power, Shell, go, nav, swap } from './ui.jsx';
import Tabs, { slugs } from './Tabs.jsx';
import { Icon } from './icons.jsx';
import Account from './Account.jsx';

const nodeTypes = { block: Block }; const edgeTypes = { wire: Wire };
/** "logic.call:name" is a function of your own, picked from the list. */
const split = (what) => { const i = what.indexOf(':'); return i < 0 ? [what] : [what.slice(0, i), what.slice(i + 1)]; };
const typing = (e) => e.target.closest?.('input, textarea, select, dialog, [contenteditable]');

/** Which blocks and wires a run went through. */
function traceOf(run, page) {
  if (!run || run.page !== page.id) return null; const nodes = new Map(); const ports = new Set();
  for (const s of run.steps ?? []) { const was = nodes.get(s.node); nodes.set(s.node, { ...s, times: (was?.times ?? 0) + 1, error: s.error }); if (s.port) ports.add(`${s.node}>${s.port}`); }
  // Loops leave by "done", but their body ran through "each".
  return { nodes, edges: new Set(page.edges.filter((e) => nodes.has(e.target) && (ports.has(`${e.source}>${e.sourceHandle}`) || (e.sourceHandle === 'each' && nodes.has(e.source)))).map((e) => e.id)) };
}

const plain = (s) => { try { return decodeURIComponent(s ?? ''); } catch { return ''; } };

export default function App({ id: botId, view, slug, me, onOut }) {
  const base = `/bots/${botId}`; const to = (v) => go(v === 'flow' ? pageUrl(pages, page.id) : `${base}/${v}`);
  const pageUrl = (list, id) => `${base}/flow/${encodeURIComponent(slugs(list).get(id) ?? '')}`;
  const [cat, setCat] = useState(null); const [bots, setBots] = useState([]); const [detail, setDetailRaw] = useState(null);
  const [pages, setPages] = useState(null); const [pageId, setPageId] = useState(null); const [rev, setRev] = useState(0); const [saved, setSaved] = useState(null); const [issueList, setIssues] = useState([]);
  const [runs, setRuns] = useState([]); const [logs, setLogs] = useState([]); const [pickedRun, setPickedRun] = useState(null); const [live, setLive] = useState(null); const [places, setPlaces] = useState([]); const [change, setChange] = useState(null);
  const [busy, setBusy] = useState(false); const [shelf, setShelf] = useState(() => { try { return localStorage.osbotShelf !== 'shut'; } catch { return true; } }); const [quick, setQuick] = useState(null); const [note, setNote] = useState(null); const [stale, setStale] = useState(false); const [drawer, setDrawer] = useState(null); const [offline, setOffline] = useState(false); const [naming, setNaming] = useState(null); const [pending, setPending] = useState(null); const [hookBeat, setHookBeat] = useState(0);
  const flow = useReactFlow(); const past = useRef([]); const future = useRef([]); const stamp = useRef({}); const clip = useRef(null); const wrap = useRef(null); const now = useRef({}); const liveTimer = useRef(0);
  const blocks = useMemo(() => new Map((cat?.blocks ?? []).map((b) => [b.type, b])), [cat]);
  // The address says which page. pageId remembers it for when it doesn't: on Data or Runs, or right after a rename.
  const names = useMemo(() => pages && slugs(pages), [pages]); const wanted = plain(slug); const page = pages?.find((p) => names.get(p.id) === wanted) ?? pages?.find((p) => p.id === pageId) ?? pages?.[0]; const bot = bots.find((b) => b.id === botId); const body = useMemo(() => pages && JSON.stringify(toFlow(pages)), [pages]); const dirty = body !== saved;
  now.current = { pages, page, rev, dirty, botId };
  const here_ = view === 'flow' && page ? pageUrl(pages, page.id) : null;
  useEffect(() => { if (page) setPageId(page.id); }, [page?.id]); // eslint-disable-line
  useEffect(() => { if (here_ && location.pathname !== here_) swap(here_); }, [here_]);
  useEffect(() => { if (detail) document.title = `${view === 'flow' ? page?.name ?? '' : { data: 'Data', runs: 'Runs', settings: 'Settings' }[view]} - ${detail.name} - OSBot`; }, [detail?.name, page?.name, view]); // eslint-disable-line
  /** Opens a page, in the list as it is about to be. */
  const goPage = (id, list = now.current.pages) => { setPageId(id); const at = pageUrl(list, id); if (list.some((p) => p.id === id) && location.pathname !== at) go(at); };
  /** Changes the list of pages, and keeps the address on the page that's open. */
  const setList = (list, id = page.id) => { setPages(list); setPageId(id); if (list.some((p) => p.id === id)) swap(pageUrl(list, id)); };
  now.current.setList = setList;
  const wasSaved = useMemo(() => new Map((saved ? JSON.parse(saved).pages : []).map((p) => [p.id, JSON.stringify(p)])), [saved]);
  const say = useCallback((text, kind = 'ok') => { const id = uid(); setNote({ id, text, kind }); setTimeout(() => setNote((n) => (n?.id === id ? null : n)), kind === 'bad' ? 7000 : 2500); }, []);
  const setDetail = (d) => setDetailRaw((x) => ({ ...x, ...d })); const putBot = useCallback((b) => setBots((l) => l.map((x) => (x.id === b.id ? { ...x, ...b } : x))), []);

  // ---- loading
  const open = useCallback(async (id) => {
    const d = await get(`bots/${id}`); const p = toCanvas(d.flow); past.current = []; future.current = [];
    setDetailRaw(d); setPages(p); setPageId((was) => (p.some((x) => x.id === was) ? was : p[0].id)); setRev(d.rev); setSaved(JSON.stringify(toFlow(p))); setIssues(d.issues); setStale(false); setPickedRun(null); setLive(null); setLogs([]);
    get(`bots/${id}/runs`).then(setRuns); get(`bots/${id}/places`).then(setPlaces);
  }, []);
  useEffect(() => { (async () => { try { const [c, b] = await Promise.all([get('blocks'), get('bots')]); setCat(c); setBots(b.bots); await open(botId); } catch (e) { if (e.status === 401) onOut(); else if (e.status === 404) go('/', true); else say(e.message, 'bad'); } })(); }, [botId, open, onOut, say]);
  useEffect(() => { // live feed
    const es = new EventSource('/api/events'); let dropped = false;
    es.onerror = () => { dropped = true; setOffline(true); if (es.readyState === 2) onOut(); };
    es.onopen = () => { setOffline(false); if (dropped && now.current.botId) { dropped = false; get(`bots/${now.current.botId}/runs`).then(setRuns).catch(() => {}); get('bots').then((x) => setBots(x.bots)).catch(() => {}); } };
    es.onmessage = (m) => {
      const { type, bot: from, data } = JSON.parse(m.data); if (type === 'bots') { get('bots').then((x) => { setBots(x.bots); if (!x.bots.some((b) => b.id === now.current.botId)) go('/', true); }).catch(() => {}); return; } if (type === 'status') { putBot(data); if (from === now.current.botId && data.status === 'on') get(`bots/${from}/places`).then(setPlaces).catch(() => {}); return; }
      if (from !== now.current.botId) return;
      if (type === 'flow' && data.rev > now.current.rev) setTimeout(() => { if (data.rev > now.current.rev) setStale(true); }, 1500);
      if (type === 'hook') setHookBeat((n) => n + 1);
      if (type === 'data') setChange({ ...data, k: uid() }); if (type === 'log') setLogs((l) => [data, ...l].slice(0, 100));
      if (type === 'run') { setRuns((l) => (l.some((r) => r.id === data.id) ? l.map((r) => (r.id === data.id ? { ...r, ...data, steps: data.steps ?? r.steps } : r)) : [data, ...l].slice(0, 50))); clearTimeout(liveTimer.current); setLive(data.id); if (data.status !== 'running') liveTimer.current = setTimeout(() => setLive(null), 5000); }
      if (type === 'step') setRuns((l) => l.map((r) => (r.id === data.run && !r.steps?.some((s) => s.n === data.step.n) ? { ...r, steps: [...(r.steps ?? []), data.step] } : r)));
    };
    return () => es.close();
  }, [onOut, putBot]);
  useEffect(() => { const f = (e) => { if (now.current.dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, []);

  // Leaving with unsaved work asks at the top of the editor first.
  useEffect(() => { nav.check = (then) => { if (!now.current.dirty) return true; setPending(() => then); return false; }; nav.base = `/bots/${now.current.botId}`; return () => { nav.check = null; }; }, []);
  const leaving = useCallback((then) => { if (nav.check?.(then) !== false) then(); }, []);

  // ---- editing. Snapshots share unchanged objects, so keeping 100 is cheap.
  const commit = useCallback((key) => { const t = Date.now(); if (key && stamp.current.key === key && t - stamp.current.t < 1200) { stamp.current.t = t; return; } stamp.current = { key, t }; past.current = [...past.current.slice(-99), now.current.pages]; future.current = []; }, []);
  const travel = useCallback((from, to) => { if (!from.current.length) return; to.current.push(now.current.pages); const p = from.current.pop(); stamp.current = {}; const open = now.current.page.id; now.current.setList(p, p.some((x) => x.id === open) ? open : p[0].id); }, []);
  const edit = useCallback((fn) => setPages((l) => l.map((p) => (p.id === now.current.page.id ? { ...p, ...fn(p) } : p))), []);
  const add = useCallback((what, position, from) => {
    commit(); const id = uid(); const [type, name] = split(what); const def = blocks.get(type); const f = name ? { name } : type === 'start.schedule' ? { mode: 'daily', zone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}; const links = from && def.kind !== 'trigger';
    edit((p) => ({ nodes: [...p.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), { id, type: 'block', position, selected: true, data: { block: type, f } }], edges: links ? [...p.edges, { id: uid(), type: 'wire', source: from.node, sourceHandle: from.port, target: id }] : p.edges }));
    setPickedRun(null); setQuick(null); setDrawer(null);
  }, [blocks, commit, edit]);
  const addHere = (type) => { const r = wrap.current.getBoundingClientRect(); const sel = page.nodes.filter((n) => n.selected); const one = sel.length === 1 && blocks.get(sel[0].data.block); const def = blocks.get(split(type)[0]);
    if (one && def.kind !== 'trigger') { const port = one.ports[0] && !one.dynamicPorts ? one.ports[0] : null; const free = port && !page.edges.some((e) => e.source === sel[0].id && e.sourceHandle === port); add(type, { x: sel[0].position.x + 300, y: sel[0].position.y + (free ? 0 : 130) }, free ? { node: sel[0].id, port } : null); } else { const n = page.nodes.length % 6; const at = flow.screenToFlowPosition({ x: r.x + r.width / 2 - 100, y: r.y + r.height / 3 }); add(type, { x: at.x + n * 16, y: at.y + n * 16 }); } };
  const remove = useCallback((ids) => { commit(); edit((p) => ({ nodes: p.nodes.filter((n) => !ids.has(n.id)), edges: p.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target)) })); }, [commit, edit]);
  const paste = useCallback((c, dx = 40) => { if (!c?.nodes.length) return; commit(); const map = new Map(c.nodes.map((n) => [n.id, uid()]));
    edit((p) => ({ nodes: [...p.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...c.nodes.map((n) => ({ id: map.get(n.id), type: 'block', selected: true, position: { x: n.position.x + dx, y: n.position.y + dx }, data: structuredClone(n.data) }))], edges: [...p.edges, ...c.edges.map((e) => ({ ...e, id: uid(), selected: false, source: map.get(e.source), target: map.get(e.target) }))] })); }, [commit, edit]);
  const grab = () => { const p = now.current.page; const nodes = p.nodes.filter((n) => n.selected); const ids = new Set(nodes.map((n) => n.id)); return { nodes, edges: p.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) }; };

  const save = useCallback(async () => {
    const { pages: p, rev: r, botId: id } = now.current; const f = toFlow(p);
    try { const x = await api('PUT', `bots/${id}/flow`, { flow: f, rev: r }); now.current.rev = x.rev; setRev(x.rev); setSaved(JSON.stringify(f)); setIssues(x.issues); const bad = x.issues.filter((i) => i.level === 'error').length; const live = x.commandState?.live.length ?? 0; const left = x.commandState?.bad.length ?? 0;
      if (x.sent === 'off') say(bad ? `Saved. ${bad} ${bad === 1 ? 'block needs' : 'blocks need'} fixing.` : 'Saved. Start the bot to use it.'); else if (x.sent === 'sending') say('Saved. Discord is still taking in the commands.'); else if (x.sent === 'failed') say("Saved, but Discord didn't take the commands. See Settings.", 'bad'); else say(`Saved. ${live} ${live === 1 ? 'command is' : 'commands are'} live in Discord${left ? `, ${left} left out` : ''}.`, left ? 'bad' : 'ok'); return true; } catch (e) { if (e.status === 409) setStale(true); if (e.status === 401) say('You were signed out. Sign in again in another tab, then save.', 'bad'); else say(e.message, 'bad'); return false; }
  }, [say]);
  const power = async (what) => {
    if (what === 'start' && !bot.hasToken) { to('settings'); return say('Add the bot token first', 'bad'); }
    if (what === 'start' && dirty && !(await save())) return;
    setBusy(true); try { putBot(await api('POST', `bots/${botId}/${what}`)); say({ start: 'Started', stop: 'Stopped', restart: 'Restarted' }[what]); } catch (e) { say(e.message, 'bad'); } setBusy(false);
  };
  const test = async (node, text) => { let vars; try { vars = JSON.parse(text); } catch { return say('The sample is not valid JSON', 'bad'); } if (dirty && !(await save())) return; try { const { run } = await api('POST', `bots/${botId}/test`, { page: page.id, node: node.id, vars }); setPickedRun(run); } catch (e) { say(e.message, 'bad'); } };

  const unpick = useCallback(() => edit((p) => ({ nodes: p.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)) })), [edit]);
  const pick = (id) => edit((p) => ({ nodes: p.nodes.map((n) => ({ ...n, selected: n.id === id })) }));
  const toggleShelf = () => { if (matchMedia('(max-width: 900px)').matches) return setDrawer(drawer ? null : 'blocks'); setShelf(!shelf); try { localStorage.osbotShelf = shelf ? 'shut' : 'open'; } catch { /* private mode */ } };
  const keys = useRef(); keys.current = (e) => {
    const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase(); if (mod && k === 's') { e.preventDefault(); if (now.current.dirty) save(); return; }
    if (typing(e) || view !== 'flow') return;
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) travel(future, past); else travel(past, future); } else if (mod && k === 'y') { e.preventDefault(); travel(future, past); } else if (mod && k === 'c' && !String(getSelection())) clip.current = grab(); else if (mod && k === 'v') paste(clip.current); else if (mod && k === 'd') { e.preventDefault(); paste(grab()); } else if (mod && k === 'a') { e.preventDefault(); edit((p) => ({ nodes: p.nodes.map((n) => ({ ...n, selected: true })) })); } else if (k === 'escape') { setQuick(null); unpick(); }
  };
  useEffect(() => { const f = (e) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  const shownRun = runs.find((r) => r.id === (pickedRun ?? live)); const trace = useMemo(() => (page ? traceOf(shownRun, page) : null), [shownRun, page]);
  const issues = useMemo(() => { const m = new Map(); for (const i of issueList) if (!m.has(i.node) || i.level === 'error') m.set(i.node, i); return m; }, [issueList]);
  const reloadPlaces = useCallback(() => { get(`bots/${botId}/places`).then(setPlaces).catch(() => {}); }, [botId]); const functions = useMemo(() => functionsIn(pages), [pages]); const cut = useCallback((id) => { commit(); edit((p) => ({ edges: p.edges.filter((e) => e.id !== id) })); }, [commit, edit]); const ctx = useMemo(() => ({ blocks, issues, trace, places, reloadPlaces, cut, botId, pages, functions, hookBeat, secrets: detail?.secrets ?? [], show: (pageId, id) => { goPage(pageId); setPages((l) => l.map((p) => (p.id === pageId ? { ...p, nodes: p.nodes.map((n) => ({ ...n, selected: n.id === id })) } : p))); } }), [blocks, issues, trace, places, reloadPlaces, cut, botId, pages, functions, hookBeat, detail]);
  // The block's form takes room from the canvas, so a block it would hide slides back into view.
  const chosen = page?.nodes.filter((n) => n.selected); const soloId = chosen?.length === 1 ? chosen[0].id : null;
  useEffect(() => { if (!soloId || view !== 'flow') return; const t = setTimeout(() => { const el = wrap.current?.querySelector(`.react-flow__node[data-id="${soloId}"]`); if (!el) return; const n = el.getBoundingClientRect(); const c = wrap.current.getBoundingClientRect(); const over = n.right - (c.right - 24); if (over > 0 && n.left < c.right + 340) { const v = flow.getViewport(); flow.setViewport({ ...v, x: v.x - over }, { duration: 180 }); } }, 40); return () => clearTimeout(t); }, [soloId, view, flow]);
  if (!pages || !bot || !page) return <p className="loading">Loading…{note && ` ${note.text}`}</p>;
  const picked = page.nodes.filter((n) => n.selected); const one = picked.length === 1 ? picked[0] : null;

  const connect = (c) => { commit(); edit((p) => ({ edges: addEdge({ ...c, id: uid(), type: 'wire' }, p.edges) })); };
  const dropWire = (e, s) => { if (s.toNode || !s.fromNode || s.fromHandle?.type !== 'source' || e.target.closest?.('.block')) return; const pt = 'changedTouches' in e ? e.changedTouches[0] : e; const r = wrap.current.getBoundingClientRect(); setQuick({ x: Math.min(pt.clientX - r.x, r.width - 270), y: Math.min(pt.clientY - r.y, Math.max(10, r.height - 380)), at: flow.screenToFlowPosition({ x: pt.clientX, y: pt.clientY }), from: { node: s.fromNode.id, port: s.fromHandle.id ?? 'next' } }); };
  const addPage = () => { commit(); const id = uid(); const list = [...pages, { id, name: 'New page', nodes: [], edges: [] }]; setPages(list); goPage(id, list); setNaming(id); };
  const renamePage = (id, name) => { commit(); setList(pages.map((p) => (p.id === id ? { ...p, name } : p))); };
  const movePage = (id, place) => { const from = pages.findIndex((p) => p.id === id); if (from === place) return; commit(); const list = pages.filter((p) => p.id !== id); list.splice(place, 0, pages[from]); setList(list); };
  const copyPage = (id) => {
    commit(); const from = pages.findIndex((p) => p.id === id); const p = pages[from]; const ids = new Map(p.nodes.map((n) => [n.id, uid()])); const fresh = { ...p, id: uid(), name: `${p.name} copy`.slice(0, 60), nodes: p.nodes.map((n) => ({ ...n, id: ids.get(n.id), selected: false, data: structuredClone(n.data) })), edges: p.edges.map((e) => ({ ...e, id: uid(), selected: false, source: ids.get(e.source), target: ids.get(e.target) })) };
    const list = [...pages.slice(0, from + 1), fresh, ...pages.slice(from + 1)]; setPages(list); goPage(fresh.id, list); setNaming(fresh.id);
  };
  const deletePage = (id) => { commit(); const at = pages.findIndex((p) => p.id === id); const list = pages.filter((p) => p.id !== id); setList(list, id === page.id ? list[Math.max(0, at - 1)].id : page.id); say('Page deleted. Ctrl+Z brings it back.'); };
  const linkPage = async (id) => { const text = location.origin + pageUrl(pages, id); try { await navigator.clipboard.writeText(text); say('Link copied'); } catch { say(text); } };
  const exportIt = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(toFlow(pages), null, 2)], { type: 'application/json' })); a.download = `${bot.id}.osbot.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const importIt = (f) => { if (!Array.isArray(f?.pages) || !f.pages.every((p) => Array.isArray(p?.nodes) && Array.isArray(p?.edges))) throw new Error('That file is not an OSBot export'); commit(); const fresh = toCanvas(f).map((p) => ({ ...p, id: uid() })); const list = [...pages, ...fresh]; setPages(list); goPage(fresh[0].id, list); say(`Added ${fresh.length} ${fresh.length === 1 ? 'page' : 'pages'}. Save to use them.`); };
  const status = { on: `Online${bot.servers ? ` in ${bot.servers} ${bot.servers === 1 ? 'server' : 'servers'}` : ''}`, starting: 'Connecting…', off: 'Stopped' }[bot.status];

  const banner = pending ? <div className="banner" role="alert"><b>You have unsaved changes.</b><button onClick={async () => { const then = pending; if (await save()) { setPending(null); then(); } }}>Save and leave</button><button className="light" onClick={() => { const then = pending; setPending(null); then(); }}>Leave without saving</button><button className="light" onClick={() => setPending(null)}>Stay</button></div>
    : stale ? <div className="banner" role="alert">This bot was changed in another window.{dirty && ' Loading that version drops your unsaved changes here.'}<button onClick={() => open(botId)}>Load that version</button></div>
      : bot.error ? <div className="banner" role="alert">{bot.error}</div>
        : bot.foreign ? <div className="banner" role="alert">Commands are on hold: this bot has some from another program.{view !== 'settings' && <button onClick={() => to('settings')}>Review</button>}</div>
          : bot.short?.length > 0 && view !== 'settings' && !(bot.commandState?.bad.length > 0) ? <div className="banner" role="alert">The bot is missing permissions in {bot.short.length === 1 ? bot.short[0].server : `${bot.short.length} servers`}, so some blocks will fail.<button onClick={() => to('settings')}>Fix it</button></div>
          : bot.commandState?.bad.length > 0 && <div className="banner" role="alert">{bot.commandState.bad.length === 1 ? `${bot.commandState.bad[0].name} isn't in Discord. ${bot.commandState.bad[0].reason}` : `${bot.commandState.bad.length} commands aren't in Discord.`}{view !== 'settings' && <button onClick={() => to('settings')}>See commands</button>}</div>;
  const marks = new Map(toFlow(pages).pages.map((p) => { const ids = new Set(p.nodes.map((n) => n.id)); return [p.id, { changed: wasSaved.get(p.id) !== JSON.stringify(p), bad: new Set(issueList.filter((i) => i.level === 'error' && ids.has(i.node)).map((i) => i.node)).size }]; }));
  const here = issueList.filter((i) => page.nodes.some((n) => n.id === i.node)); const failed = runs.filter((r) => r.status === 'failed' && !r.dry).length;
  const places_ = [['flow', 'flow', 'Flow'], ['data', 'Data', 'Data'], ['runs', 'runs', 'Runs'], ['settings', 'settings', 'Settings']].map(([id, icon, name]) => ({ id, icon, name, now: view === id, onGo: () => to(id), dot: id === 'flow' && dirty ? 'Unsaved changes' : id === 'settings' && (bot.foreign || bot.commandState?.bad.length > 0 || bot.short?.length > 0) ? 'Needs a look' : null, count: id === 'runs' ? failed : 0 }));

  return <Editor.Provider value={ctx}><Shell banner={banner} places={places_} account={<Account me={me} onOut={onOut} leaving={leaving} />} head={<>
      <Choose label="Bot" className="botpick" value={botId} onChange={(v) => go(v === '*' ? '/' : `/bots/${v}`)} options={[...bots.map((b) => [b.id, b.name, { on: 'Online', starting: 'Connecting…', off: b.hasToken ? 'Stopped' : 'No token yet' }[b.status], <img key="i" src={b.user?.avatar ?? '/icon.svg'} alt="" />]), ['*', 'All bots', 'Make, copy and delete bots', <Icon key="i" of="all" />]]} />
      <span className={`state ${bot.status}`}>{offline ? 'Lost contact, retrying' : status}</span><Power bot={bot} busy={busy} onDo={power} /></>}>
    <section className={`flow${view === 'flow' ? '' : ' away'}${shelf ? '' : ' noshelf'}${one || picked.length > 1 ? ' picked' : ''}${drawer ? ' showblocks' : ''}`} inert={view !== 'flow'}>
      <header className="bar"><button className="shelfbtn" aria-pressed={shelf} onClick={toggleShelf}><Icon of="plus" />Blocks</button>
        <Tabs pages={pages} current={page.id} marks={marks} naming={naming} onNaming={setNaming} onOpen={(id) => { setQuick(null); setNaming(null); goPage(id); }} onAdd={addPage} onRename={renamePage} onMove={movePage} onCopy={copyPage} onLink={linkPage} onDelete={deletePage} />
        <div className="tools"><button aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.current.length} onClick={() => travel(past, future)}><Icon of="undo" /></button><button aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.current.length} onClick={() => travel(future, past)}><Icon of="redo" /></button><button className="go" disabled={!dirty} onClick={save}>{dirty ? 'Save' : 'Saved'}</button></div></header>
      <aside className="blocks"><Palette onPick={addHere} /></aside>
      <main className="canvas" ref={wrap} onDragOver={(e) => { if (e.dataTransfer.types.includes('osbot/block')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }} onDrop={(e) => { const t = e.dataTransfer.getData('osbot/block'); if (t) { e.preventDefault(); add(t, flow.screenToFlowPosition({ x: e.clientX - 20, y: e.clientY - 15 })); } }}>
        <ReactFlow key={`${botId}${page.id}`} nodes={page.nodes} edges={page.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={(c) => edit((p) => ({ nodes: c.applyTo(p.nodes) }))} onEdgesChange={(c) => edit((p) => ({ edges: c.applyTo(p.edges) }))} onConnect={connect} onConnectEnd={dropWire}
          onReconnect={(old, c) => { commit(); edit((p) => ({ edges: reconnectEdge(old, c, p.edges) })); }} onBeforeDelete={async () => { commit(); return true; }} onNodeDragStart={() => commit()} onSelectionDragStart={() => commit()} onPaneClick={() => { setQuick(null); setDrawer(null); }}
          isValidConnection={(c) => c.source !== c.target} deleteKeyCode={['Backspace', 'Delete']} nodeDragThreshold={3} fitView fitViewOptions={{ padding: 50, maxZoom: 1 }} minZoom={0.15} connectionRadius={34} proOptions={{ hideAttribution: false }}>
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} /><Controls showInteractive={false} /></ReactFlow>
        {!page.nodes.length && <p className="empty">Add a start from Blocks, then pull a wire out of its right side.</p>}
        {quick && <div className="quick" style={{ left: quick.x, top: quick.y }}><Palette onlyBlocks autoFocus onPick={(t) => add(t, { x: quick.at.x, y: quick.at.y - 24 }, quick.from)} /></div>}
        {shownRun && trace ? <p className={`runbar ${shownRun.status}`}>{shownRun.dry ? 'Test run' : 'Run'}: {{ running: 'going', ok: 'finished', failed: 'failed', stopped: 'stopped' }[shownRun.status]}<button onClick={() => { setPickedRun(shownRun.id); to('runs'); }}>Details</button>{pickedRun && <button onClick={() => setPickedRun(null)}>Close</button>}</p>
          : here.length > 0 && !one && <details className="todo"><summary>{here.length} {here.length === 1 ? 'thing' : 'things'} to look at</summary>{here.map((i, k) => <button key={k} className="item" onClick={() => pick(i.node)}><b>{blocks.get(page.nodes.find((n) => n.id === i.node).data.block)?.title ?? 'Unknown block'}</b><span className={i.level === 'error' ? 'bad' : 'warn'}>{i.message}</span></button>)}</details>}</main>
      {(one || picked.length > 1) && <aside className="form">{one ? <Inspector key={one.id} page={page} node={one} onClose={unpick} onChange={(f) => { commit(`f-${one.id}`); edit((p) => ({ nodes: p.nodes.map((n) => (n.id === one.id ? { ...n, data: { ...n.data, f } } : n)) })); }} onTest={(t) => test(one, t)} onDelete={() => remove(new Set([one.id]))} onDuplicate={() => paste(grab())} />
        : <div className="scroll pad"><h2>{picked.length} blocks selected</h2><div className="acts"><button onClick={() => paste(grab())}>Duplicate</button><button className="danger" onClick={() => remove(new Set(picked.map((n) => n.id)))}>Delete</button></div></div>}</aside>}</section>
    {view === 'data' && <DataPanel bot={botId} change={change} />}
    {view === 'runs' && <RunsPanel runs={runs} logs={logs} picked={pickedRun} pages={pages} onPick={setPickedRun} onShow={(r) => { setPickedRun(r.id); unpick(); goPage(r.page); }} />}
    {view === 'settings' && <Settings bot={bot} detail={detail} setDetail={setDetail} onSaved={(b, words = 'Saved') => { putBot(b); say(words); }} onImport={importIt} onExport={exportIt} />}
    {note && <p className={`toast ${note.kind}`} role="status">{note.text}</p>}</Shell></Editor.Provider>;
}
