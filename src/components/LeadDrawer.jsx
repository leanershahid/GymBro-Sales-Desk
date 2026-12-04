import { useCallback, useEffect, useState } from 'react';
import { leadsApi } from '../lib/api.js';
import {
  ACTIVITY_TYPES, LOST_REASONS, OUTCOMES, STAGES, followUpPresets, formatWhen, fullName, phoneDigits, relative, stageOf, toLocalInput,
} from '../lib/leads.js';
import { TEMPLATES, fillTemplate } from '../lib/templates.js';
import { Badge, Button, Icon, Spinner } from './ui.jsx';
import OnboardingPanel from './OnboardingPanel.jsx';
import { describeOnboarding } from '../lib/onboarding.js';

const ACTIVITY_ICON = { Onboarding: 'check', StatusChange: 'flag', Assignment: 'user', Demo: 'screen', Call: 'phone', Whatsapp: 'chat', Email: 'mail', Sms: 'sms', Visit: 'pin', Note: 'note' };

function Field({ label, children }) {
  return <label className="grid gap-1.5 text-[13px]"><span className="font-semibold text-sub">{label}</span>{children}</label>;
}

/** Everything about one lead: contact actions, stage/owner/demo, logging a follow-up, and its timeline. */
export default function LeadDrawer({ id, me, assignees, onClose, onChanged }) {
  const [lead, setLead] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Log form
  const [type, setType] = useState('Call');
  const [outcome, setOutcome] = useState('');
  const [note, setNote] = useState('');
  const [next, setNext] = useState('');

  // Stage change to Lost needs a reason
  const [losing, setLosing] = useState(false);
  const [reason, setReason] = useState(LOST_REASONS[0]);

  const [demo, setDemo] = useState('');
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState({});

  const load = useCallback(async () => {
    try {
      const [l, acts] = await Promise.all([leadsApi.get(id), leadsApi.activities(id)]);
      setLead(l); setTimeline(acts); setDemo(toLocalInput(l.demoAt)); setError('');
    } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (work) => {
    setBusy(true); setError('');
    try { await work(); await load(); onChanged(); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
  };
  const update = (body) => save(() => leadsApi.update(id, body));

  const logActivity = async (e) => {
    e.preventDefault();
    const description = note.trim() || outcome || ACTIVITY_TYPES.find((t) => t.key === type)?.label;
    const ok = await save(() => leadsApi.log(id, {
      activityType: type, description, outcome: outcome || undefined,
      nextFollowUpAt: next ? new Date(next).toISOString() : undefined,
    }));
    if (ok) { setNote(''); setOutcome(''); setNext(''); }
  };

  const openWhatsApp = (t) => {
    const text = fillTemplate(t.text, { lead, me: me?.name?.split(' ')[0] });
    window.open(`https://wa.me/${phoneDigits(lead.phone)}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    // Prefill the log so sending it is one click to record.
    setType('Whatsapp'); setNote(`Sent "${t.label}" on WhatsApp`); setOutcome('');
  };

  const changeStage = (status) => {
    if (status === 'Lost') { setLosing(true); return; }
    update({ status });
  };

  if (!lead) {
    return (
      <Shell onClose={onClose} title="Lead">
        {error ? <p className="p-6 text-err">{error}</p> : <Spinner label="Loading lead" />}
      </Shell>
    );
  }

  const stage = stageOf(lead.status);
  const phone = phoneDigits(lead.phone);
  const templates = TEMPLATES.filter((t) => t.when(lead));

  return (
    <Shell onClose={onClose} title={lead.company || fullName(lead)}>
      <div className="grid gap-6 p-5 sm:p-6">
        {/* Who */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={stage.tone}>{stage.label}</Badge>
            {lead.companySize && <Badge>{lead.companySize} members</Badge>}
            {lead.source && <Badge>{lead.source}</Badge>}
          </div>
          <p className="mt-2 text-[15px]"><b>{fullName(lead)}</b> · {lead.phone || 'no phone'}{lead.email ? ` · ${lead.email}` : ''}</p>
          <p className="text-[12px] text-faint">Asked {relative(lead.createdAt)} ({formatWhen(lead.createdAt)}){lead.lastContactedAt ? ` · last contact ${relative(lead.lastContactedAt)}` : ' · not contacted yet'}</p>
          {lead.notes && <p className="mt-2 rounded-xl bg-white/5 px-3 py-2 text-sm text-sub">“{lead.notes}”</p>}
          {lead.status === 'Lost' && lead.lostReason && <p className="mt-2 text-sm text-err">Lost: {lead.lostReason}</p>}
          <button type="button" className="mt-2 text-[13px] font-semibold text-brand" onClick={() => { setEditing(!editing); setDetails({ firstName: lead.firstName ?? '', lastName: lead.lastName ?? '', company: lead.company ?? '', companySize: lead.companySize ?? '', phone: lead.phone ?? '', email: lead.email ?? '' }); }}>
            {editing ? 'Cancel editing' : 'Edit details'}
          </button>
          {editing && (
            <form className="mt-3 grid grid-cols-2 gap-2" onSubmit={async (e) => { e.preventDefault(); if (await update(details)) setEditing(false); }}>
              {[['firstName', 'First name'], ['lastName', 'Last name'], ['company', 'Gym'], ['companySize', 'Members'], ['phone', 'Phone'], ['email', 'Email']].map(([k, label]) => (
                <input key={k} className="field" placeholder={label} aria-label={label} value={details[k]} onChange={(e) => setDetails({ ...details, [k]: e.target.value })} />
              ))}
              <Button type="submit" variant="primary" disabled={busy} className="col-span-2">Save details</Button>
            </form>
          )}
        </div>

        {lead.status === 'Converted' && (
          <OnboardingPanel lead={lead} me={me} busy={busy} setBusy={setBusy} setError={setError}
            assigneeName={(uid) => assignees.find((a) => a.id === uid)?.name ?? ''}
            onSaved={async () => { await load(); onChanged(); }} />
        )}

        {/* Reach out */}
        {phone && (
          <div className="grid gap-2">
            <div className="flex gap-2">
              <a href={`tel:+${phone}`} onClick={() => setType('Call')} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-bold text-black hover:bg-[#8fe03a]"><Icon name="phone" size={16} />Call</a>
              {lead.email && <a href={`mailto:${lead.email}`} onClick={() => setType('Email')} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold hover:border-faint"><Icon name="mail" size={16} />Email</a>}
            </div>
            <details className="rounded-xl border border-line bg-panel">
              <summary className="flex cursor-pointer items-center gap-2 px-4 py-2.5 text-sm font-semibold"><Icon name="chat" size={16} className="text-brand" />WhatsApp with a ready message</summary>
              <div className="grid gap-1.5 px-2 pb-2">
                {templates.map((t) => (
                  <button key={t.key} type="button" onClick={() => openWhatsApp(t)} className="rounded-lg px-3 py-2 text-left hover:bg-white/5">
                    <div className="text-sm font-semibold">{t.label}</div>
                    <div className="line-clamp-2 text-[12px] text-sub">{fillTemplate(t.text, { lead, me: me?.name?.split(' ')[0] })}</div>
                  </button>
                ))}
              </div>
            </details>
          </div>
        )}

        {/* Stage, owner, demo */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Stage">
            <select className="field" value={lead.status} disabled={busy} onChange={(e) => changeStage(e.target.value)}>
              {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Owner">
            <select className="field" value={lead.assignedTo ?? ''} disabled={busy} onChange={(e) => update({ assignedTo: e.target.value || null })}>
              <option value="">Unassigned</option>
              {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}{a.id === me?.id ? ' (me)' : ''}</option>)}
            </select>
          </Field>
        </div>
        {losing && (
          <div className="grid gap-2 rounded-2xl border border-err/30 bg-err/5 p-4">
            <Field label="Why was it lost?">
              <select className="field" value={reason} onChange={(e) => setReason(e.target.value)}>
                {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <div className="flex gap-2">
              <Button variant="danger" disabled={busy} onClick={async () => { if (await update({ status: 'Lost', lostReason: reason })) setLosing(false); }}>Mark as lost</Button>
              <Button variant="plain" onClick={() => setLosing(false)}>Cancel</Button>
            </div>
          </div>
        )}
        <Field label="Demo">
          <div className="flex gap-2">
            <input type="datetime-local" className="field" value={demo} onChange={(e) => setDemo(e.target.value)} />
            <Button disabled={busy || !demo || demo === toLocalInput(lead.demoAt)}
              onClick={() => update({ demoAt: new Date(demo).toISOString(), ...(lead.status === 'New' || lead.status === 'Contacted' ? { status: 'Qualified' } : {}) })}>
              {lead.demoAt ? 'Move' : 'Book'}
            </Button>
            {lead.demoAt && <Button variant="plain" disabled={busy} onClick={() => update({ clearDemo: true })}>Cancel</Button>}
          </div>
        </Field>

        {/* Log a follow-up */}
        <form onSubmit={logActivity} className="grid gap-3 rounded-2xl border border-line bg-panel p-4">
          <h3 className="font-bold">Log follow-up</h3>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type">
            {ACTIVITY_TYPES.map((t) => (
              <button key={t.key} type="button" role="radio" aria-checked={type === t.key} onClick={() => setType(t.key)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold ${type === t.key ? 'border-brand bg-brand/10 text-brand' : 'border-line text-sub hover:text-white'}`}>
                <Icon name={t.icon} size={13} />{t.label}
              </button>
            ))}
          </div>
          {['Call', 'Whatsapp', 'Sms', 'Email'].includes(type) && (
            <div className="flex flex-wrap gap-1.5" aria-label="Outcome">
              {OUTCOMES.map((o) => (
                <button key={o} type="button" onClick={() => setOutcome(outcome === o ? '' : o)}
                  className={`rounded-full border px-2.5 py-1 text-[12px] ${outcome === o ? 'border-gold bg-gold/10 text-gold' : 'border-line text-sub hover:text-white'}`}>{o}</button>
              ))}
            </div>
          )}
          <textarea className="field h-20 py-2.5" placeholder="What happened? (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
          <Field label="Next follow-up">
            <div className="flex flex-wrap gap-1.5">
              {followUpPresets().map((p) => {
                const v = toLocalInput(p.at);
                return <button key={p.label} type="button" onClick={() => setNext(next === v ? '' : v)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold ${next === v ? 'border-brand bg-brand/10 text-brand' : 'border-line text-sub hover:text-white'}`}>{p.label}</button>;
              })}
            </div>
            <input type="datetime-local" className="field" value={next} onChange={(e) => setNext(e.target.value)} aria-label="Next follow-up date and time" />
          </Field>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save to timeline'}</Button>
          {lead.nextFollowUpAt && <p className="text-[12px] text-faint">Currently due {formatWhen(lead.nextFollowUpAt)} ({relative(lead.nextFollowUpAt)}).</p>}
        </form>

        {error && <p role="alert" className="rounded-xl border border-err/30 bg-err/10 px-3 py-2 text-sm text-err">{error}</p>}

        {/* Timeline */}
        <section>
          <h3 className="mb-3 font-bold">Timeline</h3>
          {!timeline ? <Spinner label="Loading timeline" /> : (
            <ol className="relative grid gap-4 border-l border-line pl-5">
              {timeline.map((a) => (
                <li key={a.id} className="relative">
                  <span className="absolute -left-[31px] grid h-5 w-5 place-items-center rounded-full border border-line bg-bg text-sub">
                    <Icon name={ACTIVITY_ICON[a.activityType] ?? 'note'} size={11} />
                  </span>
                  <p className="text-sm">
                    {a.activityType === 'Onboarding' ? describeOnboarding(a.description) : a.description}
                    {a.activityType === 'Demo' && a.outcome && !Number.isNaN(Date.parse(a.outcome))
                      ? <span className="text-violet"> · {formatWhen(a.outcome)}</span>
                      : a.outcome && a.outcome !== a.description ? <span className="text-gold"> · {a.outcome}</span> : null}
                  </p>
                  <p className="text-[12px] text-faint">{a.userName ?? 'Website'} · {formatWhen(a.createdAt)}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Shell>
  );
}

function Shell({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label={title} className="drawer-in relative flex h-full w-full max-w-xl flex-col overflow-hidden border-l border-line bg-bg-2">
        <header className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
          <h2 className="truncate text-xl font-bold">{title}</h2>
          <Button size="sm" variant="plain" onClick={onClose} aria-label="Close"><Icon name="x" /></Button>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>
  );
}
