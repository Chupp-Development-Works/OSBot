import { createRoot } from 'react-dom/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './style.css';
import { api, get } from './api.js';
import App from './App.jsx';
import Home from './Home.jsx';
import { Face, Mark, WAYS, go, nav, stays } from './ui.jsx';

const PROBLEMS = { not_allowed: "That account isn't on the list of people who may sign in.", expired: 'That took too long, or was started in another browser. Try again.', cancelled: 'The sign-in was cancelled.', refused: 'The sign-in was refused. Check the client ID, the client secret and the redirect address in Sign-in settings.', unreachable: "The sign-in service can't be reached. Try again in a moment.", off: 'That way to sign in is switched off.' };
const Frame = ({ children }) => <main className="login"><svg className="loginwire" viewBox="0 0 1200 600" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 140H220C480 140 330 470 600 470S800 200 1210 200" /></svg><div className="box"><Mark />{children}</div></main>;
const Way = ({ way, href }) => <a className="with" href={href}><Face way={way} />Continue with {WAYS[way]}</a>;
const ways = (m) => ['google', 'discord'].filter((w) => m[w]).map((w) => <Way key={w} way={w} href={`/sign-in/${w}`} />);

function Login({ me, onIn }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(PROBLEMS[new URLSearchParams(location.search).get('problem')] ?? ''); const [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await api('POST', 'session', { email, password }); if (location.pathname === '/sign-in') history.replaceState(null, '', '/'); onIn(); } catch (x) { setError(x.message); setBusy(false); } };
  const { methods: m } = me; const others = [...(m.access && me.url ? [<Way key="a" way="access" href={`${me.url}/`} />] : []), ...ways(m)];
  return <Frame><h1>Sign in to your bots</h1>{error && <p className="bad" role="alert">{error}</p>}
    {m.access && !others.length && !m.password && <p>This address isn't behind Cloudflare Access. Open OSBot at the address you set up there.</p>}
    {others}{others.length > 0 && m.password && <p className="or">or</p>}
    {m.password && <form onSubmit={submit}>{me.people && <label>Email<input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /><small>Leave this empty to use the main password.</small></label>}<label>Password<input type="password" autoFocus={!me.people} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label><button className="go" disabled={busy}>Sign in</button></form>}</Frame>;
}
function Invite({ token, onIn }) {
  const [who, setWho] = useState(null); const [gone, setGone] = useState(''); const [one, setOne] = useState(''); const [two, setTwo] = useState(''); const [error, setError] = useState('');
  useEffect(() => { get(`invited/${token}`).then(setWho, (e) => setGone(e.message)); }, [token]);
  const submit = async (e) => { e.preventDefault(); if (one !== two) return setError("The two passwords aren't the same."); try { await api('POST', `invited/${token}`, { password: one }); history.replaceState(null, '', '/'); onIn(); } catch (x) { setError(x.message); } };
  if (gone) return <Frame><h1>This invitation doesn't work</h1><p>{gone}</p><a className="with" href="/">Go to sign-in</a></Frame>; if (!who) return null; const others = ways(who.methods);
  return <Frame><h1>You're invited</h1><p>You can edit bots here as {who.email}.</p>{error && <p className="bad" role="alert">{error}</p>}{others}{others.length > 0 && who.password && <p className="or">or</p>}
    {who.password && <form onSubmit={submit}><input type="email" autoComplete="username" value={who.email} readOnly hidden /><label>Choose a password<input type="password" autoComplete="new-password" minLength={12} required value={one} onChange={(e) => setOne(e.target.value)} /><small>At least 12 characters.</small></label><label>The same password again<input type="password" autoComplete="new-password" minLength={12} required value={two} onChange={(e) => setTwo(e.target.value)} /></label><button className="go">Start</button></form>}</Frame>;
}
function Root() {
  const [me, setMe] = useState(null); const [down, setDown] = useState(false); const [path, setPath] = useState(location.pathname); const here = useRef(location.pathname);
  const check = useCallback(() => get('me').then((m) => { setMe(m); setDown(false); if (m.person && location.pathname === '/sign-in') history.replaceState(null, '', '/'); here.current = location.pathname; setPath(location.pathname); }, () => setDown(true)), []);
  useEffect(() => { check(); const f = () => { const to = location.pathname; if (nav.check && !stays(to) && to !== here.current && !nav.check(() => go(to, true))) return history.pushState(null, '', here.current); here.current = to; setPath(to); }; addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, [check]);
  if (down) return <Frame><h1>OSBot is not answering</h1><p>Check that it is running, then try again.</p><button className="go" onClick={check}>Try again</button></Frame>;
  if (!me) return null; const token = path.match(/^\/invite\/([0-9a-f]{64})$/)?.[1]; if (token) return <Invite token={token} onIn={check} />;
  if (!me.person) return <Login me={me} onIn={check} />; const [, id, view, slug] = path.match(/^\/bots\/([a-z0-9-]+)(?:\/(?:(data|runs|settings)|flow(?:\/([^/]+))?))?\/?$/) ?? [];
  return id ? <ReactFlowProvider key={id}><App id={id} view={view ?? 'flow'} slug={slug} me={me} onOut={check} /></ReactFlowProvider> : <Home me={me} onOut={check} />;
}
createRoot(document.getElementById('root')).render(<Root />);
