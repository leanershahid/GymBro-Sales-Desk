import { useEffect, useState } from 'react';
import { leadsApi } from '../lib/api.js';
import { formatWhen, toLocalInput } from '../lib/leads.js';
import { ONBOARDING_STEPS, clientHealth, detectedSteps, progress } from '../lib/onboarding.js';
import { Badge, Button, Icon } from './ui.jsx';

/**
 * A won client's onboarding: their GymBro account (create or link), live setup numbers from that
 * account, the step checklist (steps their account shows as done are flagged to confirm), and the
 * go-live date. Every tick is written to the lead's timeline.
 */
export default function OnboardingPanel({ lead, assigneeName, onSaved, busy, setBusy, setError }) {
  const [setup, setSetup] = useState(null);
  const [setupError, setSetupError] = useState('');
  const [gyms, setGyms] = useState(null);
  const [linking, setLinking] = useState('');
  const [plan, setPlan] = useState('Starter');
  const [goLive, setGoLive] = useState(toLocalInput(lead.goLiveTarget));

  useEffect(() => { setGoLive(toLocalInput(lead.goLiveTarget)); }, [lead.goLiveTarget]);
  useEffect(() => {
    if (!lead.clientTenantId) { setSetup(null); return; }
    leadsApi.setup(lead.id).then(setSetup).catch((e) => setSetupError(e.status === 403 ? 'Sign in as the GymBro platform owner to see their account.' : e.message));
  }, [lead.id, lead.clientTenantId]);

  const run = async (work) => {
    setBusy(true); setError('');
    try { await work(); await onSaved(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const tick = (key, done) => run(() => leadsApi.setStep(lead.id, key, done));

  const prog = progress(lead);
  const health = clientHealth(lead);
  const detected = new Set(detectedSteps(lead, setup).map((s) => s.key));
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

      {/* Their GymBro account */}
      {lead.clientTenantId ? (
        <div className="rounded-xl border border-line bg-panel p-3">
          {setup ? (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <b>{setup.name}</b><Badge>{setup.plan}</Badge><Badge tone={setup.status === 'Active' ? 'brand' : 'gold'}>{setup.status}</Badge>
                {setup.trialEndsAt && setup.status === 'Trial' && <span className="text-[12px] text-faint">trial ends {formatWhen(setup.trialEndsAt).split(',')[0]}</span>}
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center text-[12px]">
                {[['Branches', setup.branches], ['Plans', setup.membershipPlans], ['Staff', setup.staff + setup.admins],
                  ['Members', setup.members], ['In member app', setup.membersSignedIn], ['Check-ins 7d', setup.checkInsLast7Days]].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-white/5 py-1.5"><dd className="text-base font-bold">{v}</dd><dt className="text-faint">{k}</dt></div>
                ))}
              </dl>
            </>
          ) : <p className="text-[13px] text-sub">{setupError || 'Loading their GymBro account…'}</p>}
        </div>
      ) : (
        <div className="grid gap-2 rounded-xl border border-gold/30 bg-gold/5 p-3">
          <p className="text-sm"><b>No GymBro account yet.</b> Create their gym, or link one that already exists.</p>
          <div className="flex flex-wrap gap-2">
            <select className="field h-9 w-auto" value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan">
              {['Starter', 'Pro', 'Enterprise', 'WhiteLabel'].map((p) => <option key={p}>{p}</option>)}
            </select>
            <Button size="sm" variant="primary" disabled={busy} onClick={() => run(() => leadsApi.createGym(lead.id, { plan }))}>
              Create “{lead.company || 'gym'}” (14-day trial)
            </Button>
            <Button size="sm" disabled={busy} onClick={() => { if (!gyms) leadsApi.gyms().then(setGyms).catch((e) => setError(e.message)); setLinking(linking ? '' : ' '); }}>Link existing</Button>
          </div>
          {linking && (
            <div className="flex gap-2">
              <select className="field h-9" value={linking.trim()} onChange={(e) => setLinking(e.target.value)} aria-label="Existing gym">
                <option value="">{gyms ? 'Choose a gym…' : 'Loading gyms…'}</option>
                {(gyms ?? []).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.slug})</option>)}
              </select>
              <Button size="sm" disabled={busy || !linking.trim()} onClick={() => run(() => leadsApi.linkGym(lead.id, Number(linking)))}>Link</Button>
            </div>
          )}
          <p className="text-[12px] text-faint">Needs the GymBro platform owner (super admin) sign-in. Then add the owner's admin login in the GymBro app.</p>
        </div>
      )}

      {detected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky/30 bg-sky/5 px-3 py-2 text-[13px]">
          <span><b className="text-sky">{detected.size} step{detected.size > 1 ? 's' : ''}</b> {detected.size > 1 ? 'look' : 'looks'} done in their account.</span>
          <Button size="sm" disabled={busy} onClick={() => run(async () => { for (const k of detected) await leadsApi.setStep(lead.id, k, true, 'Detected in their GymBro account'); })}>
            Tick {detected.size > 1 ? 'them' : 'it'}
          </Button>
        </div>
      )}

      {/* Checklist */}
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
                  <span className={`block text-sm font-semibold ${state ? 'text-sub line-through decoration-faint' : ''}`}>
                    {s.title} {detected.has(s.key) && <Badge tone="sky" className="ml-1 no-underline">detected</Badge>}
                  </span>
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
