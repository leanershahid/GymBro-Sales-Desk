import { useEffect, useMemo, useRef, useState } from 'react';
import { outreachApi } from '../../lib/api.js';
import { formatWhen, relative } from '../../lib/leads.js';
import { CONTACT_STATUSES, parseContacts, statusTone } from '../../lib/outreach.js';
import { Badge, Button, Empty, Icon } from '../ui.jsx';

/** Gym owners to reach out to: import a list, track each person's status, turn interested ones into leads. */
export default function ContactsPanel({ contacts, isAdmin, onChanged, onOpenLead }) {
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(null);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => (!status || c.status === status)
      && (!q || [c.name, c.gym, c.phone, c.city].join(' ').toLowerCase().includes(q)));
  }, [contacts, search, status]);

  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_auto]">
        <label className="relative">
          <span className="sr-only">Search contacts</span>
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-3.5 text-faint" />
          <input className="field pl-10" placeholder="Search name, gym, phone or city" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select className="field" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses ({contacts.length})</option>
          {CONTACT_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.key} ({contacts.filter((c) => c.status === s.key).length})</option>)}
        </select>
        <Button variant="primary" onClick={() => setImporting(true)}><Icon name="upload" size={15} />Add numbers</Button>
      </div>

      {contacts.length === 0 ? (
        <Empty icon="user" title="No gym owners yet">Add numbers: paste a list or upload a CSV (name, gym, phone, city).</Empty>
      ) : shown.length === 0 ? <Empty icon="search" title="No one matches">Try another search or status.</Empty> : (
        <div className="grid gap-2">
          {shown.slice(0, 500).map((c) => (
            <button key={c.id} type="button" onClick={() => setOpen(c)}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 text-left transition hover:border-faint">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-semibold">{c.gym || c.name || c.phone}</span>
                  <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                  {c.leadId && <Badge tone="brand">Lead</Badge>}
                </div>
                <div className="text-[13px] text-sub">
                  {[c.name, c.phone, c.city].filter(Boolean).join(' · ')}
                  {c.lastMessagedAt && <span className="text-faint"> · messaged {relative(c.lastMessagedAt)}</span>}
                </div>
              </div>
            </button>
          ))}
          {shown.length > 500 && <p className="text-[13px] text-faint">Showing the first 500 of {shown.length}. Search to narrow down.</p>}
        </div>
      )}

      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={() => { setImporting(false); onChanged(); }} />}
      {open && <ContactDialog contact={open} isAdmin={isAdmin} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); onChanged(); }} onOpenLead={onOpenLead} />}
    </>
  );
}

function ImportDialog({ onClose, onDone }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const file = useRef(null);
  const parsed = useMemo(() => parseContacts(text), [text]);

  const readFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) setText(await f.text());
  };
  const save = async () => {
    setBusy(true); setError('');
    try { setResult(await outreachApi.importContacts(parsed.contacts)); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-40 grid place-items-center p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={result ? onDone : onClose} />
      <div role="dialog" aria-modal="true" aria-label="Add numbers" className="relative grid max-h-[92dvh] w-full max-w-xl gap-3 overflow-y-auto rounded-3xl border border-line bg-bg-2 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Add gym owners</h2>
          <Button size="sm" variant="plain" onClick={result ? onDone : onClose} aria-label="Close"><Icon name="x" /></Button>
        </div>
        {result ? (
          <>
            <p className="text-sm"><b className="text-brand">{result.added} added.</b>{result.existing > 0 && <> {result.existing} {result.existing === 1 ? 'was' : 'were'} already on the list.</>}</p>
            <Button variant="primary" onClick={onDone}>Done</Button>
          </>
        ) : (
          <>
            <p className="text-[13px] text-sub">One per line: <code className="text-white">Name, Gym, Phone, City</code> (any order; only the phone is needed). Or upload a CSV with a header row.</p>
            <textarea className="field h-48 py-2.5 font-mono text-[13px]" aria-label="Numbers" placeholder={'Ravi, Titan Gym, 98470 11111, Kochi\nMeera, Core Studio, +91 98470 22222\n98470 33333'}
              value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex flex-wrap items-center gap-2">
              <input ref={file} type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={readFile} />
              <Button size="sm" onClick={() => file.current?.click()}><Icon name="upload" size={14} />Upload CSV</Button>
              {text && <span className="text-[13px] text-sub">{parsed.contacts.length} ready{parsed.skipped.length > 0 && `, ${parsed.skipped.length} skipped`}</span>}
            </div>
            {parsed.skipped.length > 0 && (
              <details className="text-[12px] text-faint"><summary className="cursor-pointer">Why some lines were skipped</summary>
                <ul className="mt-1 grid gap-0.5">{parsed.skipped.slice(0, 20).map((s, i) => <li key={i}>“{s.line.slice(0, 60)}”: {s.reason}</li>)}</ul>
              </details>
            )}
            {error && <p role="alert" className="text-sm text-err">{error}</p>}
            <Button variant="primary" disabled={busy || !parsed.contacts.length} onClick={save}>{busy ? 'Adding…' : `Add ${parsed.contacts.length || ''} to the list`}</Button>
          </>
        )}
      </div>
    </div>
  );
}

function ContactDialog({ contact, isAdmin, onClose, onChanged, onOpenLead }) {
  const [f, setF] = useState({ name: contact.name ?? '', gym: contact.gym ?? '', phone: contact.phone, city: contact.city ?? '', status: contact.status, notes: contact.notes ?? '' });
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { outreachApi.history(contact.id).then(setHistory).catch(() => setHistory([])); }, [contact.id]);

  const run = async (work) => {
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-40 grid place-items-center p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form role="dialog" aria-modal="true" aria-label="Contact" onSubmit={(e) => { e.preventDefault(); run(async () => { await outreachApi.updateContact(contact.id, f); onChanged(); }); }}
        className="relative grid max-h-[92dvh] w-full max-w-lg gap-3 overflow-y-auto rounded-3xl border border-line bg-bg-2 p-6">
        <div className="flex items-center justify-between">
          <h2 className="truncate text-xl font-bold">{contact.gym || contact.name || contact.phone}</h2>
          <Button size="sm" variant="plain" onClick={onClose} aria-label="Close"><Icon name="x" /></Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[['name', 'Owner name'], ['gym', 'Gym'], ['phone', 'Phone'], ['city', 'City']].map(([k, label]) => (
            <input key={k} className="field" placeholder={label} aria-label={label} value={f[k]} required={k === 'phone'} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
          ))}
        </div>
        <select className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status">
          {CONTACT_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.key}: {s.hint}</option>)}
        </select>
        <textarea className="field h-20 py-2.5" placeholder="Notes" aria-label="Notes" maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={busy}>Save</Button>
          {contact.leadId ? (
            <Button onClick={() => { onClose(); onOpenLead(contact.leadId); }}>Open lead</Button>
          ) : (
            <Button disabled={busy} onClick={() => run(async () => { const lead = await outreachApi.makeLead({ ...contact, ...f }); onChanged(); onOpenLead(lead.id); })}>
              <Icon name="flag" size={14} />Make a lead
            </Button>
          )}
          {isAdmin && (
            <Button variant="danger" disabled={busy} onClick={() => { if (window.confirm('Delete this contact and its message history?')) run(async () => { await outreachApi.deleteContact(contact.id); onChanged(); }); }}>
              <Icon name="trash" size={14} />Delete
            </Button>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-err">{error}</p>}

        <section>
          <h3 className="mb-2 text-sm font-bold">Messages sent</h3>
          {!history ? <p className="text-[13px] text-faint">Loading…</p> : history.length === 0 ? <p className="text-[13px] text-faint">None yet.</p> : (
            <ol className="grid gap-2">
              {history.map((h) => (
                <li key={h.id} className="rounded-xl bg-white/5 px-3 py-2">
                  <div className="text-[12px] text-faint">{h.template ?? 'Message'} · {h.by ?? 'someone'} · {formatWhen(h.sentAt)}</div>
                  <p className="line-clamp-3 whitespace-pre-line text-[13px] text-sub">{h.body}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </form>
    </div>
  );
}
