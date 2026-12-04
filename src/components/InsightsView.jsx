import { useEffect, useMemo, useState } from 'react';
import { leadsApi } from '../lib/api.js';
import { STAGES } from '../lib/leads.js';
import { Spinner } from './ui.jsx';

function Stat({ label, value, hint, tone = 'text-white' }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-4">
      <div className="text-[12px] font-semibold uppercase tracking-wider text-faint">{label}</div>
      <div className={`mt-1 text-3xl font-extrabold ${tone}`}>{value}</div>
      {hint && <div className="mt-1 text-[12px] text-sub">{hint}</div>}
    </div>
  );
}

function Bars({ title, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <h3 className="mb-4 font-bold">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-faint">Nothing yet.</p> : (
        <div className="grid gap-2.5">
          {rows.map((r) => (
            <div key={r.label} className="grid grid-cols-[130px_1fr_40px] items-center gap-3 text-sm">
              <span className="truncate text-sub">{r.label}</span>
              <span className="h-2.5 rounded-full bg-white/5"><span className="block h-full rounded-full bg-grad" style={{ width: `${(r.value / max) * 100}%` }} /></span>
              <span className="text-right font-semibold tabular-nums">{r.value}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const minutes = (m) => (m == null ? '–' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);

/** How the pipeline is doing: speed to lead, win rate, where leads come from and why they're lost. */
export default function InsightsView({ summary }) {
  const [all, setAll] = useState(null);
  useEffect(() => { leadsApi.all({}).then(setAll).catch(() => setAll([])); }, []);

  const breakdown = useMemo(() => {
    const count = (key) => Object.entries((all ?? []).reduce((acc, l) => { const k = key(l); if (k) acc[k] = (acc[k] ?? 0) + 1; return acc; }, {}))
      .map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8);
    return {
      sources: count((l) => l.source || 'Unknown'),
      lost: count((l) => (l.status === 'Lost' ? l.lostReason || 'No reason given' : null)),
      sizes: count((l) => l.companySize),
    };
  }, [all]);

  if (!summary) return <Spinner label="Loading insights" />;
  const response = summary.medianFirstResponseMinutes;

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="First response" value={minutes(response)} hint="Median, last 90 days. Aim for under 5 min."
          tone={response == null ? 'text-white' : response <= 5 ? 'text-brand' : response <= 60 ? 'text-gold' : 'text-err'} />
        <Stat label="Win rate" value={summary.winRate == null ? '–' : `${summary.winRate}%`} hint="Won ÷ (won + lost)" tone="text-brand" />
        <Stat label="New (30 days)" value={summary.newLast30Days} hint="Demo requests and added leads" />
        <Stat label="Upcoming demos" value={summary.upcomingDemos} hint={`${summary.overdue} overdue · ${summary.dueToday} due today`} tone="text-violet" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Bars title="Pipeline by stage" rows={STAGES.map((s) => ({ label: s.label, value: summary.byStatus[s.key] ?? 0 }))} />
        <Bars title="Why leads were lost" rows={breakdown.lost} />
        <Bars title="Where leads come from" rows={breakdown.sources} />
        <Bars title="Gym size" rows={breakdown.sizes} />
      </div>
    </div>
  );
}
