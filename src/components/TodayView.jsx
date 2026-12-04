import { useMemo } from 'react';
import { dueState, waitingMinutes } from '../lib/leads.js';
import LeadRow from './LeadRow.jsx';
import { Empty, Spinner } from './ui.jsx';

function Section({ title, hint, tone, leads, children }) {
  if (!leads.length) return null;
  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
        <h2 className={`text-lg font-bold ${tone}`}>{title} <span className="text-sub">· {leads.length}</span></h2>
        <p className="text-[13px] text-faint">{hint}</p>
      </div>
      <div className="grid gap-2">{children}</div>
    </section>
  );
}

/** What to do now: first replies (fastest wins), overdue and today's follow-ups, upcoming demos. */
export default function TodayView({ leads, nameOf, onOpen }) {
  const groups = useMemo(() => {
    const now = Date.now();
    const list = leads ?? [];
    const waiting = list.filter((l) => waitingMinutes(l, now) !== null).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    const ids = new Set(waiting.map((l) => l.id));
    const rest = list.filter((l) => !ids.has(l.id));
    const week = now + 7 * 86400000;
    return {
      waiting,
      overdue: rest.filter((l) => dueState(l, now) === 'overdue'),
      today: rest.filter((l) => dueState(l, now) === 'today'),
      demos: list.filter((l) => l.demoAt && Date.parse(l.demoAt) >= now - 3600000 && Date.parse(l.demoAt) < week)
        .sort((a, b) => Date.parse(a.demoAt) - Date.parse(b.demoAt)),
      unscheduled: rest.filter((l) => !l.nextFollowUpAt && !l.demoAt),
    };
  }, [leads]);

  if (!leads) return <Spinner label="Loading your day" />;
  const row = (l, showDemo) => <LeadRow key={l.id} lead={l} nameOf={nameOf} onOpen={onOpen} showDemo={showDemo} />;
  const nothing = !groups.waiting.length && !groups.overdue.length && !groups.today.length && !groups.demos.length && !groups.unscheduled.length;

  return (
    <>
      {nothing && <Empty title="All caught up 🎉">No follow-ups due. New demo requests will show up here as they come in.</Empty>}
      <Section title="Reply first" hint="New demo requests. Answering within 5 minutes wins far more demos." tone="text-gold" leads={groups.waiting}>
        {groups.waiting.map((l) => row(l))}
      </Section>
      <Section title="Overdue" hint="Follow-ups that were due earlier." tone="text-err" leads={groups.overdue}>
        {groups.overdue.map((l) => row(l))}
      </Section>
      <Section title="Due today" hint="Scheduled for later today." tone="text-white" leads={groups.today}>
        {groups.today.map((l) => row(l))}
      </Section>
      <Section title="Demos this week" hint="Send a confirmation, and a reminder on the day." tone="text-violet" leads={groups.demos}>
        {groups.demos.map((l) => row(l, true))}
      </Section>
      <Section title="No next step" hint="Open leads with nothing scheduled: set a follow-up so they don't go cold." tone="text-sub" leads={groups.unscheduled}>
        {groups.unscheduled.map((l) => row(l))}
      </Section>
    </>
  );
}
