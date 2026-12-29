import { Fragment, useRef, useState } from 'react';
import { useEditor } from './context.js';
import Place from './Place.jsx';
import { Icon } from './icons.jsx';
import Library from './Library.jsx';
import { DayPick, ExitPick, FunctionPick, Hook, NextRuns, ZonePick } from './Extras.jsx';
import { api, enc, isShown, sample, tone } from './api.js';

function Field({ field, value, onChange, row, at }) {
  const { functions } = useEditor();
  const v = value ?? ''; const id = `f-${row ?? ''}${field.key}`; const ph = field.default !== undefined && field.default !== '' ? String(field.default) : '';
  if (field.kind === 'map') return <>{(functions.get(at.data?.name)?.inputs ?? []).map((x) => <Field key={x.name} at={at} row="in-" field={{ key: x.name, label: x.name[0].toUpperCase() + x.name.slice(1).replace(/_/g, ' '), kind: 'text', help: x.help }} value={value?.[x.name]} onChange={(t) => onChange({ ...value, [x.name]: t })} />)}</>;
  if (field.kind === 'list') return <ListField field={field} value={value} onChange={onChange} at={at} />;
  if (field.kind === 'bool') return <div className="field"><label className="switch"><input type="checkbox" checked={value ?? field.default ?? false} onChange={(e) => onChange(e.target.checked)} /><span />{field.label}</label>{field.help && <small>{field.help}</small>}</div>;
  let input;
  if (field.kind === 'select') input = <select id={id} value={value ?? field.default} onChange={(e) => onChange(e.target.value)}>{field.options.map((o) => <option key={o} value={o}>{field.names?.[o] ?? o}</option>)}</select>;
  else if (field.kind === 'function') input = <FunctionPick id={id} value={value} onChange={onChange} />;
  else if (field.kind === 'exit') input = <ExitPick id={id} value={value} onChange={onChange} at={at} />;
  else if (field.kind === 'days') input = <DayPick value={value ?? field.default} onChange={onChange} label={field.label} />;
  else if (field.kind === 'zone') input = <ZonePick id={id} value={value} onChange={onChange} />;
  else if (field.kind === 'date') input = <input id={id} type="datetime-local" value={v} onChange={(e) => onChange(e.target.value)} />;
  else if (field.kind === 'area') input = <textarea id={id} rows={Math.min(8, Math.max(2, String(v).split('\n').length + 1))} value={v} placeholder={ph} onChange={(e) => onChange(e.target.value)} />;
  else if (field.kind === 'color') input = <span className="color"><input type="color" aria-label={`${field.label} picker`} value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#5b6cff'} onChange={(e) => onChange(e.target.value)} /><input id={id} value={v} placeholder="none" onChange={(e) => onChange(e.target.value)} /></span>;
  else if (field.kind === 'channel' || field.kind === 'role' || field.kind === 'user') input = <Place id={id} field={field} value={value} onChange={onChange} page={at.page} nodeId={at.node} />;
  else input = <input id={id} value={v} placeholder={ph} inputMode={field.kind === 'number' ? 'decimal' : undefined} autoComplete="off" onChange={(e) => onChange(e.target.value)} />;
  const takes = at.lib && !field.raw && ['text', 'area', 'number'].includes(field.kind);
  return <div className="field"><span className="labels"><label htmlFor={id}>{field.label}{field.required && <span title="Needed"> *</span>}</label>{takes && <button type="button" className="braces" aria-label={`Variables for ${field.label}`} onClick={() => at.lib(document.getElementById(id), field.label)}>{'{ }'} Variables</button>}</span>{input}{field.help && <small>{field.help}</small>}</div>;
}
function ListField({ field, value, onChange, at }) {
  const rows = Array.isArray(value) ? value : []; const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i) => { const r = [...rows]; [r[i - 1], r[i]] = [r[i], r[i - 1]]; onChange(r); };
  return <fieldset className="field list"><legend>{field.label}</legend>{field.help && <small>{field.help}</small>}
    {rows.map((r, i) => <div className="row" key={i}>{field.item.map((f) => <Field key={f.key} at={at} field={f} row={`${field.key}${i}-`} value={r[f.key]} onChange={(v) => set(i, f.key, v)} />)}<div className="rowacts">{i > 0 && <button type="button" onClick={() => move(i)}>Move up</button>}<button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))}>Remove</button></div></div>)}
    <button type="button" className="add" onClick={() => onChange([...rows, {}])}>Add</button></fieldset>;
}

export default function Inspector({ page, node, onChange, onTest, onDelete, onDuplicate, onClose }) {
  const { blocks, issues, trace, functions, botId } = useEditor(); const last = useRef(null); const [lib, setLib] = useState(null); const [test, setTest] = useState(null); const def = blocks.get(node.data.block); const f = node.data.f;
  if (!def) return <div className="scroll pad"><h2>Unknown block</h2><p>This version of OSBot does not have "{node.data.block}". Delete it or update OSBot.</p><button className="danger" onClick={onDelete}>Delete block</button></div>;
  const set = (k, v) => onChange({ ...f, [k]: v }); const problem = issues.get(node.id); const step = trace?.nodes.get(node.id);
  /** Puts a tag where the cursor is. Finishes a "{{" that was typed by hand. */
  const insert = (tag) => {
    const el = last.current; if (!el?.isConnected) { navigator.clipboard?.writeText(tag); return false; } if (el.use) { el.use(tag); return true; }
    let from = el.selectionStart ?? el.value.length; const to = el.selectionEnd ?? from; const open = el.value.slice(0, from).match(/\{\{?\s*$/); if (open) from -= open[0].length;
    el.setRangeText(tag, from, to, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); return true;
  };
  const openLib = (el, name) => { last.current = el; setLib({ into: name }); }; const usable = def.kind !== 'trigger';
  const asks = functions.get(f.name)?.inputs.length; const shown = def.fields.filter((x) => isShown(x, f, def.fields) && !(x.key === 'input' && asks)); const groups = [...new Set(shown.map((x) => x.group).filter(Boolean))]; const filled = (g) => shown.some((x) => x.group === g && (Array.isArray(f[x.key]) ? f[x.key].length : f[x.key]));
  const draw = (x) => <Field key={x.key} at={{ page, node: node.id, data: f, lib: usable ? openLib : null }} field={x} value={f[x.key]} onChange={(v) => set(x.key, v)} />;
  const named = (el) => el.closest('.field')?.querySelector('label')?.textContent.replace(' *', '');
  return <>{lib && <Library page={page} node={node} into={lib.into} onPick={insert} onClose={() => { setLib(null); last.current?.focus?.(); }} />}<div className="scroll pad" onKeyDown={(e) => { if (lib && e.key === 'Escape') { e.stopPropagation(); setLib(null); } }} onFocus={(e) => { const place = e.target.closest('.place'); const el = place ?? (e.target.matches('textarea, input:not([type=checkbox]):not([type=color]):not([type=search])') ? e.target : null); if (!el) return; last.current = el; setLib((open) => open && { into: named(el) }); }} onInput={(e) => { if (usable && !lib && e.target.id !== 'saveAs' && e.target.selectionStart && e.target.value.slice(0, e.target.selectionStart).endsWith('{{')) openLib(e.target, named(e.target)); }}>
    <header className={`head ${tone(def)}`}><span className="tile"><Icon of={def.category} /></span><h2>{def.title}</h2><button className="x" aria-label="Close" onClick={onClose}><Icon of="close" /></button></header>{def.help && <p className="quiet">{def.help}</p>}{problem && <p className={problem.level === 'error' ? 'bad' : 'warn'}>{problem.message}</p>}
    {step && <details className="seen" open><summary>What happened in this run</summary>{step.error && <p className="bad">{step.error}</p>}{step.in && <><h3>Went in</h3><pre>{JSON.stringify(step.in, null, 2)}</pre></>}{step.out != null && <><h3>Came out</h3><pre>{JSON.stringify(step.out, null, 2)}</pre></>}</details>}
    {def.kind === 'trigger' && (test === null ? <button className="wide" onClick={async () => { const s = sample(def, f); if (def.type === 'start.webhook' && f.name) { const h = await api('POST', `bots/${botId}/hooks/${enc(f.name)}`, {}).catch(() => null); if (h?.last) Object.assign(s, { body: h.last.body, query: h.last.query }); } setTest(JSON.stringify(s, null, 2)); }}>Test this flow</button> : <div className="test"><label htmlFor="sample">Pretend this happened</label><textarea id="sample" rows={9} spellCheck={false} value={test} onChange={(e) => setTest(e.target.value)} /><small>A test sends nothing to Discord and saves no data. Web requests that only read do run.</small><div className="acts"><button className="go" onClick={() => onTest(test)}>Run test</button><button onClick={() => setTest(null)}>Close</button></div></div>)}
    {shown.filter((x) => !x.group).map((x) => (x.key === 'name' && def.type === 'start.webhook' ? <Fragment key="name">{draw(x)}{f.name?.trim() && <Hook name={f.name} />}</Fragment> : draw(x)))}
    {def.type === 'start.schedule' && <NextRuns def={def} f={f} />}
    {groups.map((g) => <details key={`${node.id}${g}`} className="group" open={filled(g)}><summary>{g}</summary>{shown.filter((x) => x.group === g).map(draw)}</details>)}
    {def.saveAs && <div className="field"><label htmlFor="saveAs">Call the result</label><input id="saveAs" value={f.saveAs ?? ''} placeholder={def.saveAs} onChange={(e) => set('saveAs', e.target.value.replace(/\W/g, ''))} /></div>}
    <div className="acts foot"><button onClick={onDuplicate}>Duplicate</button><button className="danger" onClick={onDelete}>Delete</button></div></div></>;
}
