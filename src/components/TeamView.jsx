import { useCallback, useEffect, useState } from 'react';
import { teamApi } from '../lib/api.js';
import { Badge, Button, Spinner } from './ui.jsx';

/**
 * The Sales Desk's own team (separate from GymBro app users). Admins add people by email; they then
 * sign in with an emailed link. Deactivating someone cuts their access at once.
 */
export default function TeamView({ me, onChanged }) {
  const [team, setTeam] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', role: 'member' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isAdmin = me?.role === 'admin';

  const load = useCallback(() => teamApi.list().then(setTeam).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    setBusy(true); setError('');
    try { await work(); await load(); onChanged(); return true; } catch (e) { setError(/duplicate|unique/i.test(e.message) ? 'That email is already on the team.' : e.message); return false; } finally { setBusy(false); }
  };

  const add = async (e) => {
    e.preventDefault();
    if (await run(() => teamApi.add(form))) setForm({ name: '', email: '', role: 'member' });
  };

  if (!team) return error ? <p role="alert" className="text-sm text-err">{error}</p> : <Spinner label="Loading team" />;

  return (
    <div className="grid max-w-3xl gap-5">
      {isAdmin && (
        <form onSubmit={add} className="grid gap-3 rounded-2xl border border-line bg-panel p-4 sm:grid-cols-[1fr_1.3fr_130px_auto] sm:items-end">
          <label className="grid gap-1.5 text-[13px]"><span className="font-semibold text-sub">Name</span>
            <input className="field" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="grid gap-1.5 text-[13px]"><span className="font-semibold text-sub">Email</span>
            <input className="field" type="email" required maxLength={200} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="grid gap-1.5 text-[13px]"><span className="font-semibold text-sub">Role</span>
            <select className="field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="member">Member</option><option value="admin">Admin</option>
            </select></label>
          <Button type="submit" variant="primary" disabled={busy}>Add to team</Button>
          <p className="text-[12px] text-faint sm:col-span-4">They sign in at this desk's address with that email and get a one-tap link. Admins can also manage the team.</p>
        </form>
      )}
      {error && <p role="alert" className="rounded-xl border border-err/30 bg-err/10 px-3 py-2 text-sm text-err">{error}</p>}

      <div className="grid gap-2">
        {team.map((m) => (
          <div key={m.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 ${m.active ? '' : 'opacity-60'}`}>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                {m.name}{m.id === me?.id && <Badge>you</Badge>}
                <Badge tone={m.role === 'admin' ? 'violet' : 'muted'}>{m.role === 'admin' ? 'Admin' : 'Member'}</Badge>
                {!m.active && <Badge tone="err">No access</Badge>}
              </div>
              <div className="truncate text-[13px] text-sub">{m.email}</div>
            </div>
            {isAdmin && (
              <div className="flex gap-2">
                <select className="field h-8 w-auto px-2 text-xs" value={m.role} disabled={busy} aria-label={`Role for ${m.name}`}
                  onChange={(e) => run(() => teamApi.update(m.id, { role: e.target.value }))}>
                  <option value="member">Member</option><option value="admin">Admin</option>
                </select>
                <Button size="sm" variant={m.active ? 'danger' : 'ghost'} disabled={busy}
                  onClick={() => run(() => teamApi.update(m.id, { active: !m.active }))}>
                  {m.active ? 'Remove access' : 'Give access'}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
