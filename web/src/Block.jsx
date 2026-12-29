import { memo } from 'react';
import { BaseEdge, Handle, Position, getBezierPath } from '@xyflow/react';
import { useEditor } from './context.js';
import { Icon } from './icons.jsx';
import { portLabel, portsOf, tone } from './api.js';

/** The one line that tells blocks of the same kind apart. */
function summary(def, f) {
  if (def.type === 'start.command') return f.name ? `/${f.name}` : '';
  if (def.type === 'logic.if') return (f.rules ?? []).map((r) => `${r.a ?? ''} ${r.op ?? 'is'} ${r.b ?? ''}`).join(f.mode === 'any' ? ' or ' : ' and ');
  if (def.type === 'logic.call') return Object.values(f.in ?? {}).filter(Boolean).join(', ') || (f.name ? 'Function' : '');
  if (def.type === 'logic.later') return f.name ? `${f.name}${f.after === '0' || f.after === 0 ? '' : ` after ${f.after ?? 10} ${f.unit ?? 'minutes'}`}` : '';
  if (def.type === 'logic.return' && f.exit) return f.exit;
  if (def.type === 'start.schedule') return { every: `Every ${f.every ?? 60} minutes`, daily: `Every day at ${f.time ?? '9:00'}`, weekly: `${(f.days ?? ['Mon']).join(', ')} at ${f.time ?? '9:00'}`, monthly: `Day ${f.day ?? 1} at ${f.time ?? '9:00'}`, once: (f.date ?? '').replace('T', ' '), 'at set times': f.cron ?? '0 9 * * *' }[f.mode ?? 'every'];
  if (def.type === 'data.add') return `${f.name ?? 'xp'} + ${f.by ?? 1}`;
  if (def.type === 'tool.math') return `${f.a ?? '?'} ${f.op ?? '+'} ${f.b ?? '?'}`;
  if (def.type === 'logic.wait') return `${f.amount ?? 5} ${f.unit ?? 'seconds'}`;
  if (def.type === 'logic.cooldown') return `${f.seconds ?? 30} seconds for each ${f.per ?? 'user'}`;
  if (def.type === 'tool.random') return `${f.min ?? 1} to ${f.max ?? 6}`;
  if (def.type === 'start.schedule') return f.mode === 'at set times' ? f.cron ?? '0 9 * * *' : `every ${f.every ?? 60} min`;
  for (const k of ['content', 'title', 'description', 'name', 'id', 'text', 'from', 'question', 'role', 'emoji', 'url', 'value', 'list', 'nick', 'reason']) if (typeof f[k] === 'string' && f[k]) return f[k];
  return '';
}

export const Block = memo(function Block({ id, data, selected }) {
  const { blocks, issues, trace, functions } = useEditor(); const def = blocks.get(data.block); const f = data.f;
  if (!def) return <div className="block unknown"><Handle type="target" position={Position.Left} /><header>Unknown block</header><p>{data.block}</p></div>;
  const ports = portsOf(def, f, functions); const problem = issues.get(id); const step = trace?.nodes.get(id); const line = summary(def, f);
  const empty = def.fields.some((x) => x.required && x.kind !== 'list' && x.default === undefined && !f[x.key]);
  return <div className={`block ${tone(def)}${selected ? ' on' : ''}${step ? ` ran ${step.error ? 'broke' : ''}` : ''}`}>
    {def.kind !== 'trigger' && <Handle type="target" position={Position.Left} />}
    <div className="face1"><span className="tile"><Icon of={def.category} /></span><div><b>{def.type === 'logic.call' && f.name ? f.name : def.title}</b>{(line || empty) && <p>{line || <em>Not filled in</em>}</p>}</div>
      {problem && <span className={`flag ${problem.level}`} title={problem.message}>!</span>}{step && <span className="took">{step.times > 1 ? `${step.times}×` : step.ms >= 1 ? `${Math.round(step.ms)} ms` : '✓'}</span>}</div>
    {ports.length === 1 && <Handle type="source" position={Position.Right} id={ports[0]} />}
    {(ports.length > 1 || def.canFail) && <ul>{ports.length > 1 && ports.map((p) => <li key={p}>{portLabel(p, f)}<Handle type="source" position={Position.Right} id={p} /></li>)}{def.canFail && <li className="err">if it fails<Handle type="source" position={Position.Right} id="error" /></li>}</ul>}
  </div>;
});

export const Wire = memo(function Wire({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, sourceHandleId, selected }) {
  const { trace, cut } = useEditor(); const [d, x, y] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }); const lit = trace?.edges.has(id);
  return <><BaseEdge id={id} path={d} interactionWidth={22} className={`wire${lit ? ' lit' : ''}${sourceHandleId === 'error' ? ' err' : ''}${selected ? ' on' : ''}`} />{lit && <path d={d} className="pulse" pathLength="100" />}
    <g className="cut nodrag nopan" transform={`translate(${x} ${y})`} role="button" aria-label="Delete this wire" onClick={(e) => { e.stopPropagation(); cut(id); }}><title>Delete this wire</title><circle className="reach" r="17" /><circle r="10" /><path d="M-3.500-3.500l7 7M3.500-3.500l-7 7" /></g></>;
});
