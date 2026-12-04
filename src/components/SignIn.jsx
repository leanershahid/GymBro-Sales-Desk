import { useState } from 'react';
import { sendSignInLink } from '../lib/api.js';
import { Button, Icon } from './ui.jsx';

/** Team members sign in with a one-tap link sent to their email (no password). */
export default function SignIn() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await sendSignInLink(email.trim()); setSent(true); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10
      bg-[radial-gradient(circle_at_85%_10%,rgba(255,193,7,.12),transparent_40%),radial-gradient(circle_at_10%_90%,rgba(126,211,33,.16),transparent_45%)]">
      <div className="w-full max-w-sm rounded-3xl border border-line bg-panel p-7">
        <div className="mb-7 flex items-center gap-3">
          <img src="/logo-mark.png" alt="" className="h-10 w-10" />
          <div>
            <h1 className="display text-[30px]">Sales Desk</h1>
            <p className="text-[13px] text-sub">Demo requests and client onboarding</p>
          </div>
        </div>
        {sent ? (
          <div role="status" className="text-center">
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand/10 text-brand"><Icon name="mail" /></span>
            <p className="font-semibold">Check your email</p>
            <p className="mt-1 text-sm text-sub">We sent a sign-in link to <b className="text-white">{email.trim()}</b>. Open it on this device.</p>
            <Button variant="plain" className="mt-4" onClick={() => setSent(false)}>Use another email</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-3">
            <label className="grid gap-1.5 text-sm">
              <span className="text-sub">Work email</span>
              <input className="field" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            {error && <p role="alert" className="rounded-xl border border-err/30 bg-err/10 px-3 py-2 text-sm text-err">{error}</p>}
            <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Sending…' : 'Email me a sign-in link'}</Button>
            <p className="text-center text-xs text-faint">No password. Only people on the Sales Desk team get in.</p>
          </form>
        )}
      </div>
    </main>
  );
}
