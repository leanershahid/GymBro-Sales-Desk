import { useCallback, useEffect, useState } from 'react';
import { outreachApi } from '../../lib/api.js';
import { Spinner } from '../ui.jsx';
import SendPanel from './SendPanel.jsx';
import ContactsPanel from './ContactsPanel.jsx';
import MessagesPanel from './MessagesPanel.jsx';

const PANELS = [
  { key: 'send', label: 'Send' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'messages', label: 'Messages' },
];

/** WhatsApp outreach to gym owners, sent from your own WhatsApp. */
export default function OutreachView({ me, onOpenLead }) {
  const [panel, setPanel] = useState('send');
  const [templates, setTemplates] = useState(null);
  const [contacts, setContacts] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [t, c] = await Promise.all([outreachApi.templates(), outreachApi.contacts()]);
      setTemplates(t); setContacts(c); setError('');
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error && !templates) return <p role="alert" className="text-sm text-err">{error}</p>;
  if (!templates || !contacts) return <Spinner label="Loading outreach" />;

  return (
    <>
      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Outreach">
        {PANELS.map((p) => (
          <button key={p.key} type="button" role="tab" aria-selected={panel === p.key} onClick={() => setPanel(p.key)}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${panel === p.key ? 'border-brand bg-brand/10 text-brand' : 'border-line text-sub hover:text-white'}`}>
            {p.label}
            {p.key === 'contacts' && <span className="ml-1.5 text-faint">{contacts.length}</span>}
            {p.key === 'messages' && <span className="ml-1.5 text-faint">{templates.length}</span>}
          </button>
        ))}
      </div>
      {panel === 'send' && <SendPanel templates={templates} contacts={contacts} me={me} onChanged={load} />}
      {panel === 'contacts' && <ContactsPanel contacts={contacts} isAdmin={me?.role === 'admin'} onChanged={load} onOpenLead={onOpenLead} />}
      {panel === 'messages' && <MessagesPanel templates={templates} me={me} onChanged={load} />}
    </>
  );
}
