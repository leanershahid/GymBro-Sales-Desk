import { useState } from 'react';
import { leadsApi } from '../lib/api.js';
import { Button, Icon } from './ui.jsx';

const SOURCES = ['Phone call', 'WhatsApp', 'Walk-in', 'Referral', 'Event', 'Instagram / Facebook', 'Other'];
const SIZES = ['Under 100', '100 – 300', '300 – 1,000', '1,000+', 'Multiple branches'];

/** A lead that didn't come through the website form (a call, a referral, an event). */
export default function AddLeadModal({ onClose, onCreated }) {
  const [f, setF] = useState({ name: '', company: '', phone: '', email: '', companySize: '', source: SOURCES[0], notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const name = f.name.trim();
    const space = name.indexOf(' ');
    setBusy(true); setError('');
    try {
      const lead = await leadsApi.create({
        firstName: space > 0 ? name.slice(0, space) : name,
        lastName: space > 0 ? name.slice(space + 1).trim() : undefined,
        company: f.company.trim(), phone: f.phone.trim(), email: f.email.trim() || undefined,
        companySize: f.companySize || undefined, source: f.source, notes: f.notes.trim() || undefined,
      });
      onCreated(lead);
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-40 grid place-items-center p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Add lead" className="relative grid w-full max-w-md gap-3 rounded-3xl border border-line bg-bg-2 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Add lead</h2>
          <Button size="sm" variant="plain" onClick={onClose} aria-label="Close"><Icon name="x" /></Button>
        </div>
        <input className="field" placeholder="Contact name" aria-label="Contact name" required value={f.name} onChange={set('name')} autoFocus />
        <input className="field" placeholder="Gym name" aria-label="Gym name" required value={f.company} onChange={set('company')} />
        <div className="grid grid-cols-2 gap-2">
          <input className="field" type="tel" placeholder="Phone" aria-label="Phone" required value={f.phone} onChange={set('phone')} />
          <input className="field" type="email" placeholder="Email (optional)" aria-label="Email" value={f.email} onChange={set('email')} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select className="field" aria-label="Members" value={f.companySize} onChange={set('companySize')}>
            <option value="">Members?</option>
            {SIZES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="field" aria-label="Source" value={f.source} onChange={set('source')}>
            {SOURCES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <textarea className="field h-20 py-2.5" placeholder="Notes (optional)" aria-label="Notes" value={f.notes} onChange={set('notes')} maxLength={2000} />
        {error && <p role="alert" className="text-sm text-err">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Adding…' : 'Add lead'}</Button>
      </form>
    </div>
  );
}
