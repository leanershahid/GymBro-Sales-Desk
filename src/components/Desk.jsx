import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMeId, leadsApi, setMeId } from '../lib/api.js';
import { dueState, waitingMinutes } from '../lib/leads.js';
import { Button, Icon } from './ui.jsx';
import TodayView from './TodayView.jsx';
import PipelineView from './PipelineView.jsx';
import LeadsView from './LeadsView.jsx';
import InsightsView from './InsightsView.jsx';
import ClientsView from './ClientsView.jsx';
import TeamView from './TeamView.jsx';
import OutreachView from './outreach/OutreachView.jsx';
import LeadDrawer from './LeadDrawer.jsx';
import AddLeadModal from './AddLeadModal.jsx';

const TABS = [
  { key: 'today', label: 'Today', icon: 'zap' },
  { key: 'pipeline', label: 'Pipeline', icon: 'flag' },
  { key: 'clients', label: 'Clients', icon: 'trophy' },
  { key: 'outreach', label: 'Outreach', icon: 'send' },
  { key: 'leads', label: 'All leads', icon: 'user' },
  { key: 'insights', label: 'Insights', icon: 'zap' },
  { key: 'team', label: 'Team', icon: 'user' },
];
const POLL_MS = 60_000;

function readTab() {
  const t = window.location.hash.replace('#', '');
  return TABS.some((x) => x.key === t) ? t : 'today';
}

export default function Desk({ me }) {
  const [tab, setTab] = useState(readTab);
  const [open, setOpen] = useState(null);          // open leads (Today + Pipeline)
  const [assignees, setAssignees] = useState([]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);  // lead id in the drawer
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0);       // bumps after any change, so views reload
  const [toast, setToast] = useState('');
  const seen = useRef(null);

  const nameOf = useCallback((id) => assignees.find((a) => a.id === id)?.name ?? '', [assignees]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    try {
      const [leads, sum] = await Promise.all([leadsApi.all({ status: 'open', sort: 'followup' }), leadsApi.summary()]);
      // New demo requests since the last poll: tell whoever has the desk open (speed to lead).
      if (seen.current) {
        const fresh = leads.filter((l) => !seen.current.has(l.id) && l.status === 'New');
        if (fresh.length) notify(fresh);
      }
      seen.current = new Set(leads.map((l) => l.id));
      setOpen(leads); setSummary(sum); setError('');
    } catch (e) {
      if (!quiet) setError(e.message);
    }
  }, []);

  useEffect(() => { load(); leadsApi.assignees().then(setAssignees).catch(() => {}); }, [load]);
  useEffect(() => {
    const t = setInterval(() => load({ quiet: true }), POLL_MS);
    const onFocus = () => load({ quiet: true });
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [load]);

  useEffect(() => {
    const onHash = () => setTab(readTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = (key) => { window.location.hash = key; setTab(key); };

  const waiting = useMemo(() => (open ?? []).filter((l) => waitingMinutes(l) !== null).length, [open]);
  // Leads needing action today, each counted once (a new request is also "due now").
  const actionable = useMemo(() => (open ?? []).filter((l) => waitingMinutes(l) !== null || ['overdue', 'today'].includes(dueState(l))).length, [open]);
  useEffect(() => { document.title = waiting ? `(${waiting}) Sales Desk` : 'Sales Desk'; }, [waiting]);

  function notify(fresh) {
    const text = fresh.length === 1 ? `New demo request: ${fresh[0].company || fresh[0].firstName}` : `${fresh.length} new demo requests`;
    setToast(text);
    setTimeout(() => setToast(''), 8000);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification('GymBro Sales Desk', { body: text, icon: '/logo-mark.png' });
    } catch { /* notifications blocked */ }
  }

  const changed = useCallback(() => { setVersion((v) => v + 1); load({ quiet: true }); }, [load]);
  const [notifyState, setNotifyState] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const askNotify = async () => { try { setNotifyState(await Notification.requestPermission()); } catch { /* ignore */ } };

  const views = {
    today: <TodayView leads={open} nameOf={nameOf} onOpen={setSelected} />,
    pipeline: <PipelineView leads={open} nameOf={nameOf} onOpen={setSelected} onChanged={changed} summary={summary} />,
    clients: <ClientsView key={version} nameOf={nameOf} onOpen={setSelected} />,
    leads: <LeadsView key={version} nameOf={nameOf} assignees={assignees} onOpen={setSelected} />,
    insights: <InsightsView key={version} summary={summary} />,
    outreach: <OutreachView me={me} onOpenLead={setSelected} />,
    team: <TeamView me={me} onChanged={() => leadsApi.assignees().then(setAssignees).catch(() => {})} />,
  };

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <img src="/logo-mark.png" alt="" className="h-8 w-8" />
          <span className="display hidden text-2xl sm:block">Sales Desk</span>
          <div className="flex-1" />
          {notifyState === 'default' && (
            <Button size="sm" onClick={askNotify} title="Get a desktop alert when a demo request comes in"><Icon name="bell" size={15} /> <span className="hidden md:inline">Alert me</span></Button>
          )}
          <Button size="sm" onClick={() => load()} aria-label="Refresh"><Icon name="refresh" size={15} /></Button>
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}><Icon name="plus" size={15} /> <span className="hidden sm:inline">Add lead</span></Button>
          <label className="flex items-center gap-1.5 text-xs text-sub" title="Who is using the desk on this device (shown on the timeline)">
            <Icon name="user" size={15} />
            <select className="field h-8 w-28 px-2 text-xs sm:w-40" value={getMeId() ?? ''} onChange={(e) => setMeId(e.target.value)} aria-label="You are">
              <option value="">Who are you?</option>
              {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 sm:px-5" aria-label="Views">
          {TABS.map((t) => {
            const count = t.key === 'today' ? actionable : 0;
            const active = tab === t.key;
            return (
              <button key={t.key} type="button" onClick={() => go(t.key)} aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition ${active ? 'border-brand text-white' : 'border-transparent text-sub hover:text-white'}`}>
                <Icon name={t.icon} size={15} /> {t.label}
                {count > 0 && <span className="rounded-full bg-gold px-1.5 text-[11px] font-bold text-black">{count}</span>}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {!me && assignees.length > 0 && (
          <div className="mb-5 rounded-2xl border border-gold/30 bg-gold/5 px-4 py-3 text-sm">
            <b>Who's using the desk?</b> Pick your name (top right) so the timeline and messages show who did what.
          </div>
        )}
        {assignees.length === 0 && !error && (
          <div className="mb-5 rounded-2xl border border-gold/30 bg-gold/5 px-4 py-3 text-sm">
            <b>No team members yet.</b> Add the first admin in the Supabase SQL Editor (see the end of <code>schema.sql</code>), then pick your name here.
          </div>
        )}
        {error && (
          <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-err/30 bg-err/10 px-4 py-3 text-sm text-err">
            <span>{error}</span><Button size="sm" variant="danger" onClick={() => load()}>Try again</Button>
          </div>
        )}
        {views[tab]}
      </main>

      {selected && (
        <LeadDrawer id={selected} me={me} assignees={assignees} onClose={() => setSelected(null)} onChanged={changed} />
      )}
      {adding && (
        <AddLeadModal onClose={() => setAdding(false)} onCreated={(lead) => { setAdding(false); changed(); setSelected(lead.id); }} />
      )}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-brand/40 bg-panel-2 px-4 py-3 text-sm font-semibold shadow-2xl">
          <Icon name="bell" size={16} className="text-brand" /> {toast}
        </div>
      )}
    </div>
  );
}
