import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './style.css';
import { api, get } from './api.js';
import App from './App.jsx';

export const Mark = () => <span className="mark"><svg viewBox="8 6 48 48" aria-hidden="true"><path d="M33 11.5a19 19 0 1 1-9.2 35.6L13 50.5l3.4-10.8A19 19 0 0 1 33 11.5z" /><path className="eyes" d="M26.5 27.5v6.5M39.5 27.5v6.5" /></svg><b>OS<i>Bot</i></b></span>;

function Login({ mode, onIn }) {
  const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await api('POST', 'login', { password }); onIn(); } catch (x) { setError(x.message); setBusy(false); } };
  return <main className="login"><svg className="loginwire" viewBox="0 0 1200 600" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 140H220C480 140 330 470 600 470S800 200 1210 200" /></svg>
    <form onSubmit={submit}><Mark />
      {mode === 'access' ? <><h1>Sign in through Cloudflare</h1><p>This OSBot only accepts visitors who come through its Cloudflare Access address. Open it from there.</p></> : <><h1>Sign in to your bots</h1><label>Password<input type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>{error && <p className="bad" role="alert">{error}</p>}<button className="go" disabled={busy || !password}>Sign in</button></>}
    </form></main>;
}
function Root() {
  const [me, setMe] = useState(null); const [down, setDown] = useState(false);
  const check = () => get('me').then((m) => { setMe(m); setDown(false); }, () => setDown(true));
  useEffect(() => { check(); }, []);
  if (down) return <main className="login"><form onSubmit={(e) => { e.preventDefault(); check(); }}><Mark /><h1>OSBot is not answering</h1><p>Check that it is running, then try again.</p><button className="go">Try again</button></form></main>;
  if (!me) return null;
  return me.user ? <ReactFlowProvider><App mode={me.mode} onOut={check} /></ReactFlowProvider> : <Login mode={me.mode} onIn={check} />;
}
createRoot(document.getElementById('root')).render(<Root />);
