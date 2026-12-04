import { useEffect, useState } from 'react';
import { leadsApi } from '../lib/api.js';
import { formatWhen, toLocalInput } from '../lib/leads.js';
import { ONBOARDING_STEPS, clientHealth, progress } from '../lib/onboarding.js';
import { Badge, Button, Icon } from './ui.jsx';

/**
 * A won client's onboarding: the step checklist and the go-live date. Every tick and reopen is
 * written to the lead's timeline by the database.
 */
export default function OnboardingPanel({ lead, me, assigneeName, onSaved, busy, setBusy, setError }) {
  const [goLive, setGoLive] = useState(toLocalInput(lead.goLiveTarget));
  useEffect(() => { setGoLive(toLocalInput(lead.goLiveTarget)); }, [lead.goLiveTarget]);

  const run = async (work) => {
    setBusy(true); setError('');
    try { await work(); await onSaved(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const tick = (key, done) => run(() => leadsApi.setStep(lead.id, key, done, me?.id));

  const prog = progress(lead);
  const health = clientHealth(lead);
  let phase = '';

  return (
    <section className="grid gap-4 rounded-2xl border border-brand/30 bg-brand/[0.04] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold"><Icon name="trophy" size={16} className="text-brand" />Client onboarding</h3>
        <Badge tone={health.tone}>{health.label}</Badge>
      </div>
      <div>
        <div className="mb-1.5 flex justify-between text-[12px] text-sub">
          <span>{prog.done} of {prog.total} steps</span><span>{prog.pct}%</span>
        </div>
        <span className="block h-2 rounded-full bg-white/5"><span className="block h-full rounded-full bg-grad transition-all" style={{ width: `${prog.pct}%` }} /></span>
      </div>

      <ol className="grid gap-1">
        {ONBOARDING_STEPS.map((s) => {
          const state = lead.onboarding?.[s.key];
          const header = s.phase !== phase ? (phase = s.phase) : null;
          return (
            <li key={s.key}>
              {header && <div className="mb-1 mt-2 text-[11px] font-bold uppercase tracking-wider text-faint">{header}</div>}
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 hover:bg-white/5 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
                <input type="checkbox" className="mt-0.5 h-4.5 w-4.5 accent-[#7ED321]" checked={!!state} onChange={(e) => tick(s.key, e.target.checked)} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-semibold ${state ? 'text-sub line-through decoration-faint' : ''}`}>{s.title}</span>
                  <span className="block text-[12px] text-faint">
                    {state ? `Done ${formatWhen(state.doneAt)}${assigneeName(state.by) ? ` by ${assigneeName(state.by)}` : ''}` : s.hint}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ol>

      <label className="grid gap-1.5 text-[13px]">
        <span className="font-semibold text-sub">Go-live target</span>
        <div className="flex gap-2">
          <input type="date" className="field" value={goLive.slice(0, 10)} onChange={(e) => setGoLive(e.target.value ? `${e.target.value}T10:00` : '')} />
          <Button disabled={busy || goLive === toLocalInput(lead.goLiveTarget)}
            onClick={() => run(() => leadsApi.update(lead.id, goLive ? { goLiveTarget: new Date(goLive).toISOString() } : { clearGoLiveTarget: true }))}>
            Save
          </Button>
        </div>
      </label>
    </section>
  );
}
