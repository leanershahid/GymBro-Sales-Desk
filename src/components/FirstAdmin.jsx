import { useState } from 'react';
import { teamApi } from '../lib/api.js';
import { Button } from './ui.jsx';

/** Shown while the team is empty: the first person becomes the admin (then adds others on Team). */
export default function FirstAdmin({ onDone }) {
  const [f, setF] = useState({ name: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { onDone(await teamApi.addFirstAdmin(f)); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="mb-5 grid gap-3 rounded-2xl border border-gold/30 bg-gold/5 p-4 sm:grid-cols-[1fr_1.3fr_auto] sm:items-end">
      <div className="sm:col-span-3">
        <b>Set up the team.</b> <span className="text-sub">Nobody is on the team yet. Add yourself as the first admin; then add everyone else on the Team page.</span>
      </div>
      <label className="grid gap-1.5 text-[13px]"><span className="font-semibold text-sub">Your name</span>
        <input className="field" required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="grid gap-1.5 text-[13px]"><span className="font-semibold text-sub">Your email</span>
        <input className="field" type="email" required maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Adding…' : 'Make me the admin'}</Button>
      {error && <p role="alert" className="text-sm text-err sm:col-span-3">{error}</p>}
    </form>
  );
}
