import { useMemo, useState } from 'react';
import { outreachApi } from '../../lib/api.js';
import { relative } from '../../lib/leads.js';
import { SENDABLE, fillMessage, messageWithPoster, parseContacts, phoneKey, statusTone, whatsappLink } from '../../lib/outreach.js';
import { Badge, Button, Empty, Icon } from '../ui.jsx';

/**
 * Guided sending from your own WhatsApp: pick a message and who gets it, then go person by person —
 * the desk opens their chat with the text ready, you press Send in WhatsApp, then "Sent, next".
 */
export default function SendPanel({ templates, contacts, me, onChanged }) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [statuses, setStatuses] = useState(['New']);
  const [skipRecent, setSkipRecent] = useState(true);
  const [picked, setPicked] = useState(null); // Set of ids, or null = everyone in the filter
  const [queue, setQueue] = useState(null);
  // "list" = pick from Contacts; "typed" = numbers typed/pasted here (saved to Contacts on start).
  const [mode, setMode] = useState(contacts.length ? 'list' : 'typed');
  const [typed, setTyped] = useState('');
  const [starting, setStarting] = useState(false);
  const [note, setNote] = useState('');
  const parsedTyped = useMemo(() => parseContacts(typed), [typed]);

  const template = templates.find((t) => t.id === Number(templateId));
  const candidates = useMemo(() => {
    const weekAgo = Date.now() - 7 * 86400000;
    return contacts.filter((c) => statuses.includes(c.status)
      && !(skipRecent && c.lastMessagedAt && Date.parse(c.lastMessagedAt) > weekAgo));
  }, [contacts, statuses, skipRecent]);
  const chosen = picked ? candidates.filter((c) => picked.has(c.id)) : candidates;

  if (queue) {
    return <Queue queue={queue} template={template} me={me} notice={note} onExit={() => { setQueue(null); setPicked(null); setNote(''); onChanged(); }} />;
  }
  if (!templates.length) return <Empty icon="chat" title="No messages yet">Create a message in the Messages tab first.</Empty>;

  // Typed numbers: add new ones to Contacts (so history and opt-outs are kept), then queue them.
  const startTyped = async () => {
    setStarting(true); setNote('');
    try {
      await outreachApi.importContacts(parsedTyped.contacts);
      const all = await outreachApi.contacts();
      const byKey = new Map(all.map((c) => [phoneKey(c.phone), c]));
      const list = parsedTyped.contacts.map((c) => byKey.get(phoneKey(c.phone))).filter(Boolean);
      const blocked = list.filter((c) => c.status === 'Do not contact');
      const sendable = list.filter((c) => c.status !== 'Do not contact');
      if (!sendable.length) { setNote(blocked.length ? 'Everyone in that list asked not to be contacted.' : 'No valid numbers.'); return; }
      if (blocked.length) setNote(`${blocked.length} skipped: they asked not to be contacted.`);
      setTyped('');
      setQueue(sendable);
    } catch (e) { setNote(e.message); } finally { setStarting(false); }
  };

  const toggle = (id) => {
    const next = new Set(picked ?? candidates.map((c) => c.id));
    if (next.has(id)) next.delete(id); else next.add(id);
    setPicked(next);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
      <div className="grid content-start gap-4">
        <label className="grid gap-1.5 text-[13px]">
          <span className="font-semibold text-sub">1. Message</span>
          <select className="field" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.title}{t.posterUrl ? ' 🖼' : ''}</option>)}
          </select>
        </label>
        {template && (
          <div className="overflow-hidden rounded-2xl border border-brand/20 bg-brand/[0.04]">
            {template.posterUrl && <img src={template.posterUrl} alt="" className="max-h-56 w-full object-cover" />}
            <p className="whitespace-pre-line p-3 text-[13px] text-sub">{fillMessage(template.body, { contact: chosen[0] ?? {}, me: me?.name?.split(' ')[0] })}</p>
          </div>
        )}
        <fieldset className="grid gap-2 text-[13px]">
          <legend className="mb-1 font-semibold text-sub">2. Who</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1" role="tablist" aria-label="Recipients">
            {[['list', 'From my contacts'], ['typed', 'Type numbers']].map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
                className={`rounded-lg px-2 py-1.5 font-semibold ${mode === k ? 'bg-brand/15 text-brand' : 'text-sub hover:text-white'}`}>{label}</button>
            ))}
          </div>
          {mode === 'typed' ? (
            <>
              <textarea className="field h-36 py-2.5 font-mono text-[13px]" aria-label="Numbers to message"
                placeholder={'One per line, e.g.\n98470 11111\nRavi, Titan Gym, 98470 22222, Kochi'} value={typed} onChange={(e) => setTyped(e.target.value)} />
              <p className="text-faint">{typed ? `${parsedTyped.contacts.length} number${parsedTyped.contacts.length === 1 ? '' : 's'} ready${parsedTyped.skipped.length ? `, ${parsedTyped.skipped.length} line${parsedTyped.skipped.length === 1 ? '' : 's'} skipped` : ''}. ` : ''}New numbers are saved to Contacts so you can follow up later.</p>
            </>
          ) : (<>
          <div className="flex flex-wrap gap-1.5">
            {SENDABLE.map((s) => (
              <button key={s} type="button" aria-pressed={statuses.includes(s)}
                onClick={() => { setPicked(null); setStatuses(statuses.includes(s) ? statuses.filter((x) => x !== s) : [...statuses, s]); }}
                className={`rounded-full border px-3 py-1 font-semibold ${statuses.includes(s) ? 'border-brand bg-brand/10 text-brand' : 'border-line text-sub hover:text-white'}`}>{s}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sub">
            <input type="checkbox" className="accent-[#7ED321]" checked={skipRecent} onChange={(e) => { setPicked(null); setSkipRecent(e.target.checked); }} />
            Skip anyone messaged in the last 7 days
          </label>
          <p className="text-faint">"Do not contact" numbers are never included.</p>
          </>)}
        </fieldset>
        {mode === 'typed' ? (
          <Button variant="primary" disabled={!template || starting || parsedTyped.contacts.length === 0} onClick={startTyped}>
            <Icon name="send" size={15} />{starting ? 'Preparing…' : `Start sending to ${parsedTyped.contacts.length}`}
          </Button>
        ) : (
          <Button variant="primary" disabled={!template || chosen.length === 0} onClick={() => setQueue(chosen)}>
            <Icon name="send" size={15} />Start sending to {chosen.length}
          </Button>
        )}
        {note && <p role="status" className="text-[13px] text-gold">{note}</p>}
        <p className="rounded-xl border border-gold/30 bg-gold/5 px-3 py-2 text-[12px] text-sub">
          WhatsApp limits numbers that send lots of unexpected messages. Send at a steady pace (a few dozen a day), personalise where you can, and honour STOP replies by marking them "Do not contact".
        </p>
      </div>

      {mode === 'list' && <div>
        <div className="mb-2 flex items-center justify-between text-[13px]">
          <span className="text-sub">{chosen.length} of {candidates.length} selected</span>
          <span className="flex gap-3">
            <button type="button" className="font-semibold text-brand" onClick={() => setPicked(null)}>All</button>
            <button type="button" className="font-semibold text-sub hover:text-white" onClick={() => setPicked(new Set())}>None</button>
          </span>
        </div>
        {candidates.length === 0 ? <Empty icon="search" title="No one matches">Pick other statuses, or untick "skip recent".</Empty> : (
          <div className="grid max-h-[60dvh] gap-1.5 overflow-y-auto pr-1">
            {candidates.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2 hover:border-faint">
                <input type="checkbox" className="accent-[#7ED321]" checked={!picked || picked.has(c.id)} onChange={() => toggle(c.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c.gym || c.name || c.phone}</span>
                  <span className="block truncate text-[12px] text-sub">{[c.name, c.phone, c.city].filter(Boolean).join(' · ')}</span>
                </span>
                <Badge tone={statusTone(c.status)}>{c.status}</Badge>
              </label>
            ))}
          </div>
        )}
      </div>}
    </div>
  );
}

/** One person at a time: open their chat, then mark it sent (logged) or skip. */
function Queue({ queue, template, me, notice, onExit }) {
  const [i, setI] = useState(0);
  const [sent, setSent] = useState(0);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);

  const done = i >= queue.length;
  const c = queue[i];
  const text = c ? fillMessage(template.body, { contact: c, me: me?.name?.split(' ')[0] }) : '';
  const full = messageWithPoster(text, template.posterUrl);
  const canShareFiles = typeof navigator !== 'undefined' && !!navigator.canShare && /Android|iPhone|iPad/i.test(navigator.userAgent);

  const next = () => { setI(i + 1); setOpened(false); setError(''); };
  const markSent = async () => {
    setBusy(true); setError('');
    try { await outreachApi.logSend(c.id, template.id, full); setSent(sent + 1); next(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  // On a phone: share the poster image itself to WhatsApp (you pick the chat there).
  const sharePoster = async () => {
    setSharing(true); setError('');
    try {
      const blob = await (await fetch(template.posterUrl)).blob();
      const file = new File([blob], 'gymbro.png', { type: blob.type || 'image/png' });
      if (!navigator.canShare({ files: [file] })) throw new Error('This phone can’t share images from the browser. Use the link instead.');
      await navigator.share({ files: [file], text });
      setOpened(true);
    } catch (e) { if (e.name !== 'AbortError') setError(e.message); } finally { setSharing(false); }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-line bg-panel p-7 text-center">
        <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand/10 text-brand"><Icon name="check" /></span>
        <h2 className="text-xl font-bold">Done</h2>
        <p className="mt-1 text-sm text-sub">{sent} sent, {queue.length - sent} skipped. Replies come to your WhatsApp: mark them in Contacts.</p>
        <Button variant="primary" className="mt-5" onClick={onExit}>Back to Outreach</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <div className="flex items-center justify-between text-[13px] text-sub">
        <span>{i + 1} of {queue.length} · {sent} sent</span>
        <Button size="sm" variant="plain" onClick={onExit}>Stop</Button>
      </div>
      <span className="block h-1.5 rounded-full bg-white/5"><span className="block h-full rounded-full bg-grad" style={{ width: `${(i / queue.length) * 100}%` }} /></span>
      {notice && <p role="status" className="rounded-xl border border-gold/30 bg-gold/5 px-3 py-2 text-[13px] text-gold">{notice}</p>}

      <div className="rounded-3xl border border-line bg-panel p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-lg font-bold">{c.gym || c.name || c.phone}</span>
          <Badge tone={statusTone(c.status)}>{c.status}</Badge>
        </div>
        <p className="mb-3 text-[13px] text-sub">{[c.name, c.phone, c.city].filter(Boolean).join(' · ')}{c.lastMessagedAt && ` · last messaged ${relative(c.lastMessagedAt)}`}</p>
        <div className="overflow-hidden rounded-2xl bg-bg">
          {template.posterUrl && <img src={template.posterUrl} alt="" className="max-h-64 w-full object-cover" />}
          <p className="whitespace-pre-line p-3 text-sm">{text}</p>
        </div>

        <div className="mt-4 grid gap-2">
          <a href={whatsappLink(c.phone, full)} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-bold text-black hover:bg-[#8fe03a]">
            <Icon name="chat" size={16} />Open WhatsApp chat
          </a>
          {template.posterUrl && canShareFiles && (
            <Button disabled={sharing} onClick={sharePoster}><Icon name="share" size={15} />Share poster image instead</Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant={opened ? 'primary' : 'ghost'} disabled={busy} onClick={markSent}><Icon name="check" size={15} />Sent, next</Button>
            <Button disabled={busy} onClick={next}>Skip</Button>
          </div>
          <p className="text-[12px] text-faint">Press Send in WhatsApp, then come back and tap "Sent, next" so it's logged.{template.posterUrl && ' The poster goes as a link; WhatsApp shows it as an image preview.'}</p>
          {error && <p role="alert" className="text-sm text-err">{error}</p>}
        </div>
      </div>
    </div>
  );
}
