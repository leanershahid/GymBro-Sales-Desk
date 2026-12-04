import { useEffect, useMemo, useState } from 'react';
import { leadsApi } from '../lib/api.js';
import { formatWhen, fullName, relative } from '../lib/leads.js';
import { clientHealth, nextStep, progress } from '../lib/onboarding.js';
import { Badge, Empty, Icon, Spinner } from './ui.jsx';

const FILTERS = [
  { key: 'onboarding', label: 'Onboarding' },
  { key: 'attention', label: 'Needs attention' },
  { key: 'live', label: 'Live' },
  { key: 'all', label: 'All clients' },
];

/** Won leads = clients: each one's onboarding progress, next step and whether it has stalled. */
export default function ClientsView({ nameOf, onOpen }) {
  const [clients, setClients] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('onboarding');

  useEffect(() => {
    leadsApi.all({ status: 'Converted', sort: 'updated' }).then(setClients).catch((e) => { setError(e.message); setClients([]); });
  }, []);

  const rows = useMemo(() => {
    const list = (clients ?? []).map((c) => ({ ...c, health: clientHealth(c), prog: progress(c), next: nextStep(c) }));
    const shown = {
      onboarding: list.filter((c) => c.health.key !== 'live'),
      attention: list.filter((c) => c.health.key === 'late' || c.health.key === 'stalled'),
      live: list.filter((c) => c.health.key === 'live'),
      all: list,
    }[filter];
    // Most at risk first, then least progress.
    const rank = { late: 0, stalled: 1, ok: 2, live: 3 };
    return shown.sort((a, b) => rank[a.health.key] - rank[b.health.key] || a.prog.pct - b.prog.pct);
  }, [clients, filter]);

  if (!clients) return <Spinner label="Loading clients" />;
  const counts = {
    onboarding: clients.filter((c) => clientHealth(c).key !== 'live').length,
    attention: clients.filter((c) => ['late', 'stalled'].includes(clientHealth(c).key)).length,
    live: clients.filter((c) => clientHealth(c).key === 'live').length,
    all: clients.length,
  };

  return (
    <>
      {error && <p role="alert" className="mb-4 text-sm text-err">{error}</p>}
      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Client filter">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${filter === f.key ? 'border-brand bg-brand/10 text-brand' : 'border-line text-sub hover:text-white'}`}>
            {f.label} <span className="text-faint">{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <Empty icon="trophy" title={clients.length ? 'Nothing here' : 'No clients yet'}>
          {clients.length ? 'Try another filter.' : 'When you mark a lead as Won, it becomes a client and its onboarding checklist starts here.'}
        </Empty>
      ) : (
        <div className="grid gap-2">
          {rows.map((c) => (
            <button key={c.id} type="button" onClick={() => onOpen(c.id)}
              className="grid gap-3 rounded-2xl border border-line bg-panel px-4 py-3.5 text-left transition hover:border-faint sm:grid-cols-[1.4fr_1fr_auto] sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-semibold">{c.company || fullName(c)}</span>
                  <Badge tone={c.health.tone}>{c.health.label}</Badge>
                  {!c.clientTenantId && <Badge tone="gold">No GymBro account yet</Badge>}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-[13px] text-sub">
                  <span>{fullName(c)}{c.phone ? ` · ${c.phone}` : ''}</span>
                  {nameOf(c.assignedTo) && <span className="flex items-center gap-1"><Icon name="user" size={12} />{nameOf(c.assignedTo)}</span>}
                  {c.onboardingStartedAt && <span>won {relative(c.onboardingStartedAt)}</span>}
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-[12px]">
                  <span className="text-sub">{c.next ? <>Next: <b className="text-white">{c.next.title}</b></> : 'All steps done'}</span>
                  <span className="font-semibold tabular-nums">{c.prog.done}/{c.prog.total}</span>
                </div>
                <span className="block h-2 rounded-full bg-white/5"><span className="block h-full rounded-full bg-grad" style={{ width: `${c.prog.pct}%` }} /></span>
              </div>
              <div className="text-[12px] text-sub sm:text-right">
                {c.goLiveTarget ? <>Go-live<br /><b className="text-white">{formatWhen(c.goLiveTarget).split(',')[0]}</b></> : <span className="text-faint">No go-live date</span>}
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
