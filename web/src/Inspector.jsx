import { useRef, useState } from 'react';
import { useEditor } from './context.js';
import Place from './Place.jsx';
import { Icon } from './icons.jsx';
import { isShown, sample, tone, valuesAt } from './api.js';

function Field({ field, value, onChange, row, at }) {
  const v = value ?? ''; const id = `f-${row ?? ''}${field.key}`; const ph = field.default !== undefined && field.default !== '' ? String(field.default) : '';
  if (field.kind === 'list') return <ListField field={field} value={value} onChange={onChange} at={at} />;
  if (field.kind === 'bool') return <div className="field"><label className="switch"><input type="checkbox" checked={value ?? field.default ?? false} onChange={(e) => onChange(e.target.checked)} /><span />{field.label}</label>{field.help && <small>{field.help}</small>}</div>;
  let input;
  if (field.kind === 'select') input = <select id={id} value={value ?? field.default} onChange={(e) => onChange(e.target.value)}>{field.options.map((o) => <option key={o}>{o}</option>)}</select>;
  else if (field.kind === 'area') input = <textarea id={id} rows={Math.min(8, Math.max(2, String(v).split('\n').length + 1))} value={v} placeholder={ph} onChange={(e) => onChange(e.target.value)} />;
  else if (field.kind === 'color') input = <span className="color"><input type="color" aria-label={`${field.label} picker`} value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#5b6cff'} onChange={(e) => onChange(e.target.value)} /><input id={id} value={v} placeholder="none" onChange={(e) => onChange(e.target.value)} /></span>;
  else if (field.kind === 'channel' || field.kind === 'role' || field.kind === 'user') input = <Place id={id} field={field} value={value} onChange={onChange} page={at.page} nodeId={at.node} />;
  else input = <input id={id} value={v} placeholder={ph} inputMode={field.kind === 'number' ? 'decimal' : undefined} autoComplete="off" onChange={(e) => onChange(e.target.value)} />;
  return <div className="field"><label htmlFor={id}>{field.label}{field.required && <span title="Needed"> *</span>}</label>{input}{field.help && <small>{field.help}</small>}</div>;
}
function ListField({ field, value, onChange, at }) {
  const rows = Array.isArray(value) ? value : []; const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i) => { const r = [...rows]; [r[i - 1], r[i]] = [r[i], r[i - 1]]; onChange(r); };
  return <fieldset className="field list"><legend>{field.label}</legend>{field.help && <small>{field.help}</small>}
    {rows.map((r, i) => <div className="row" key={i}>{field.item.map((f) => <Field key={f.key} at={at} field={f} row={`${field.key}${i}-`} value={r[f.key]} onChange={(v) => set(i, f.key, v)} />)}<div className="rowacts">{i > 0 && <button type="button" onClick={() => move(i)}>Move up</button>}<button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))}>Remove</button></div></div>)}
    <button type="button" className="add" onClick={() => onChange([...rows, {}])}>Add</button></fieldset>;
}

export default function Inspector({ page, node, onChange, onTest, onDelete, onDuplicate, onClose }) {
  const { blocks, issues, trace } = useEditor(); const last = useRef(null); const [test, setTest] = useState(null); const def = blocks.get(node.data.block); const f = node.data.f;
  if (!def) return <div className="scroll pad"><h2>Unknown block</h2><p>This version of OSBot does not have "{node.data.block}". Delete it or update OSBot.</p><button className="danger" onClick={onDelete}>Delete block</button></div>;
  const set = (k, v) => onChange({ ...f, [k]: v }); const values = def.kind === 'trigger' ? [] : valuesAt(page, node.id, blocks); const problem = issues.get(node.id); const step = trace?.nodes.get(node.id);
  const insert = (path) => {
    const el = last.current; const tag = `{{${path}}}`; if (el?.use && el.isConnected) return el.use(tag);
    if (!el?.isConnected) { navigator.clipboard?.writeText(tag); return; }
    el.focus(); el.setRangeText(tag, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, 'end'); el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const shown = def.fields.filter((x) => isShown(x, f, def.fields)); const groups = [...new Set(shown.map((x) => x.group).filter(Boolean))]; const filled = (g) => shown.some((x) => x.group === g && (Array.isArray(f[x.key]) ? f[x.key].length : f[x.key]));
  const draw = (x) => <Field key={x.key} at={{ page, node: node.id }} field={x} value={f[x.key]} onChange={(v) => set(x.key, v)} />;
  return <div className="scroll pad" onFocus={(e) => { const place = e.target.closest('.place'); if (place) last.current = place; else if (e.target.matches('textarea, input:not([type=checkbox]):not([type=color]):not([type=search])')) last.current = e.target; }}>
    <header className={`head ${tone(def)}`}><span className="tile"><Icon of={def.category} /></span><h2>{def.title}</h2><button className="x" aria-label="Close" onClick={onClose}><Icon of="close" /></button></header>{def.help && <p className="quiet">{def.help}</p>}{problem && <p className={problem.level === 'error' ? 'bad' : 'warn'}>{problem.message}</p>}
    {step && <details className="seen" open><summary>What happened in this run</summary>{step.error && <p className="bad">{step.error}</p>}{step.in && <><h3>Went in</h3><pre>{JSON.stringify(step.in, null, 2)}</pre></>}{step.out != null && <><h3>Came out</h3><pre>{JSON.stringify(step.out, null, 2)}</pre></>}</details>}
    {def.kind === 'trigger' && (test === null ? <button className="wide" onClick={() => setTest(JSON.stringify(sample(def, f), null, 2))}>Test this flow</button> : <div className="test"><label htmlFor="sample">Pretend this happened</label><textarea id="sample" rows={9} spellCheck={false} value={test} onChange={(e) => setTest(e.target.value)} /><small>A test sends nothing to Discord and saves no data. Web requests that only read do run.</small><div className="acts"><button className="go" onClick={() => onTest(test)}>Run test</button><button onClick={() => setTest(null)}>Close</button></div></div>)}
    {shown.filter((x) => !x.group).map(draw)}
    {groups.map((g) => <details key={`${node.id}${g}`} className="group" open={filled(g)}><summary>{g}</summary>{shown.filter((x) => x.group === g).map(draw)}</details>)}
    {def.saveAs && <div className="field"><label htmlFor="saveAs">Call the result</label><input id="saveAs" value={f.saveAs ?? ''} placeholder={def.saveAs} onChange={(e) => set('saveAs', e.target.value.replace(/\W/g, ''))} /></div>}
    {values.length > 0 && <section className="values"><h3>Values you can use here</h3><p className="quiet">Click in a field, then pick one.</p>{values.map((g) => <div key={g.id}><h4>{g.title}{g.name && <span> {g.name}</span>}</h4>{g.paths.map((p) => <button key={p} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(p)}>{p}</button>)}</div>)}</section>}
    <div className="acts foot"><button onClick={onDuplicate}>Duplicate</button><button className="danger" onClick={onDelete}>Delete</button></div></div>;
}
