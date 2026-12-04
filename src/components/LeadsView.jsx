import { useEffect, useState } from 'react';
import { leadsApi } from '../lib/api.js';
import { STAGES, toCsv } from '../lib/leads.js';
import LeadRow from './LeadRow.jsx';
import { Button, Empty, Icon, Spinner } from './ui.jsx';

/** Every lead, searchable and filterable, with CSV export. */
export default function LeadsView({ nameOf, assignees, onOpen }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [owner, setOwner] = useState('');
  const [leads, setLeads] = useState(null);
  const [error, setError] = useState('');

  // Search as you type, without a request per keystroke.
  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 350); return () => clearTimeout(t); }, [search]);

  useEffect(() => {
    let live = true;
    setLeads(null); setError('');
    leadsApi.all({ search: query, status, assignedTo: owner, sort: 'updated' })
      .then((items) => { if (live) setLeads(items); })
      .catch((e) => { if (live) { setError(e.message); setLeads([]); } });
    return () => { live = false; };
  }, [query, status, owner]);

  const exportCsv = () => {
    const blob = new Blob(['﻿', toCsv(leads ?? [], nameOf)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gymbro-demo-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <>
      <div className="mb-5 grid gap-2 sm:grid-cols-[1fr_180px_180px_auto]">
        <label className="relative">
          <span className="sr-only">Search leads</span>
          <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-3.5 text-faint" />
          <input className="field pl-10" placeholder="Search name, gym, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select className="field" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Stage">
          <option value="">All stages</option>
          <option value="open">Open only</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select className="field" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner">
          <option value="">Anyone</option>
          <option value="0">Unassigned</option>
          {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <Button onClick={exportCsv} disabled={!leads?.length}><Icon name="download" size={15} /> CSV</Button>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-err">{error}</p>}
      {!leads ? <Spinner label="Loading leads" />
        : leads.length === 0 ? <Empty icon="search" title="No leads match">Try another search or filter.</Empty>
          : (
            <>
              <p className="mb-3 text-[13px] text-faint">{leads.length} lead{leads.length === 1 ? '' : 's'}</p>
              <div className="grid gap-2">{leads.map((l) => <LeadRow key={l.id} lead={l} nameOf={nameOf} onOpen={onOpen} showDemo />)}</div>
            </>
          )}
    </>
  );
}
