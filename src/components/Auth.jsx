import { useState } from 'react';
import { signIn, signUp, resetPassword, MODE } from '../lib/store';
import { APP_NAME } from '../lib/logic';
import { Icon } from './ui';

const friendly = (e) => {
  const c = e?.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Email or password is incorrect.';
  if (c.includes('email-already-in-use')) return 'An account with this email already exists. Try logging in.';
  if (c.includes('weak-password')) return 'Use at least 6 characters for the password.';
  if (c.includes('invalid-email')) return 'That email address looks wrong.';
  return e?.message || 'Something went wrong.';
};

export default function Auth({ theme, toggleTheme }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      if (mode === 'signup') await signUp(form.email, form.password, form.name);
      else await signIn(form.email, form.password);
    } catch (err) { setMsg({ type: 'error', text: friendly(err) }); }
    setBusy(false);
  };

  const forgot = async () => {
    if (!form.email) return setMsg({ type: 'error', text: 'Type your email first, then tap "Forgot password".' });
    try { await resetPassword(form.email); setMsg({ type: 'ok', text: 'Reset link sent. Check your inbox.' }); }
    catch (err) { setMsg({ type: 'error', text: friendly(err) }); }
  };

  return (
    <div className="auth-wrap">
      <button className="icon-btn theme-corner" onClick={toggleTheme} aria-label="Toggle theme">
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      </button>
      <div className="auth-card">
        <div className="brand-mark big">{APP_NAME[0]}</div>
        <h1>{APP_NAME}</h1>
        <p className="muted">Every client's deliverables in one place, ranked by when they're actually due.</p>

        <div className="seg">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Log in</button>
          <button className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>Sign up</button>
        </div>

        <form onSubmit={submit} className="stack">
          {mode === 'signup' && (
            <input placeholder="Your name" value={form.name} onChange={set('name')} autoComplete="name" />
          )}
          <input type="email" required placeholder="Email" value={form.email} onChange={set('email')} autoComplete="email" />
          <input type="password" required={MODE === 'firebase'} minLength={MODE === 'firebase' ? 6 : undefined}
            placeholder={MODE === 'firebase' ? 'Password' : 'Password (not needed in demo mode)'}
            value={form.password} onChange={set('password')}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
          {msg && <div className={`notice ${msg.type}`}>{msg.text}</div>}
          <button className="btn primary block" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}
          </button>
          {mode === 'login' && MODE === 'firebase' && (
            <button type="button" className="link-btn" onClick={forgot}>Forgot password?</button>
          )}
        </form>

        {MODE === 'local' && (
          <button type="button" className="btn ghost block" onClick={() => signIn('demo@duely.app').catch(() => {})}>
            Open the demo with sample data
          </button>
        )}
        {MODE === 'local' && (
          <p className="demo-note">
            <strong>Demo mode.</strong> Firebase isn't connected yet, so any email works and data stays in this browser only.
          </p>
        )}
      </div>
    </div>
  );
}
