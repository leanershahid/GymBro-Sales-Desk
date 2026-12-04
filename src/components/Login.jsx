import { useState } from 'react';
import { signIn, verifyTwoFactor } from '../lib/api.js';
import { Button } from './ui.jsx';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [persist, setPersist] = useState(true);
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (work) => {
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const submit = (e) => {
    e.preventDefault();
    if (challenge) {
      run(() => verifyTwoFactor(challenge.challengeToken, code.trim(), challenge.methods.includes('totp') ? 'totp' : challenge.methods[0], persist));
    } else {
      run(async () => {
        const next = await signIn(email.trim(), password, persist);
        if (next?.twoFactor) setChallenge(next.twoFactor);
      });
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10
      bg-[radial-gradient(circle_at_85%_10%,rgba(255,193,7,.12),transparent_40%),radial-gradient(circle_at_10%_90%,rgba(126,211,33,.16),transparent_45%)]">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl border border-line bg-panel p-7">
        <div className="mb-7 flex items-center gap-3">
          <img src="/logo-mark.png" alt="" className="h-10 w-10" />
          <div>
            <h1 className="display text-[30px]">Sales Desk</h1>
            <p className="text-[13px] text-sub">Demo requests and client onboarding</p>
          </div>
        </div>

        {challenge ? (
          <label className="grid gap-1.5 text-sm">
            <span className="text-sub">Code from your authenticator app</span>
            <input className="field tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" autoFocus
              value={code} onChange={(e) => setCode(e.target.value)} required />
          </label>
        ) : (
          <div className="grid gap-3">
            <label className="grid gap-1.5 text-sm">
              <span className="text-sub">Email</span>
              <input className="field" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="text-sub">Password</span>
              <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            <label className="mt-1 flex items-center gap-2 text-sm text-sub">
              <input type="checkbox" checked={persist} onChange={(e) => setPersist(e.target.checked)} className="accent-[#7ED321]" />
              Keep me signed in on this device
            </label>
          </div>
        )}

        {error && <p role="alert" className="mt-4 rounded-xl border border-err/30 bg-err/10 px-3 py-2 text-sm text-err">{error}</p>}

        <Button type="submit" variant="primary" disabled={busy} className="mt-6 w-full">
          {busy ? 'Signing in…' : challenge ? 'Verify' : 'Sign in'}
        </Button>
        <p className="mt-4 text-center text-xs text-faint">For the GymBro team: sign in with the GymBro platform owner (super admin) account.</p>
      </form>
    </main>
  );
}
