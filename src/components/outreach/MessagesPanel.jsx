import { useRef, useState } from 'react';
import { outreachApi } from '../../lib/api.js';
import { fillMessage } from '../../lib/outreach.js';
import { Button, Empty, Icon } from '../ui.jsx';

const SAMPLE = { name: 'Ravi Kumar', gym: 'Titan Gym' };

/** The message library: text (with {name}, {gym}, {me}) and an optional poster. */
export default function MessagesPanel({ templates, me, onChanged }) {
  const [editing, setEditing] = useState(null); // template being edited, or {} for a new one

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-sub">Use <code className="text-white">{'{name}'}</code>, <code className="text-white">{'{gym}'}</code> and <code className="text-white">{'{me}'}</code>; they're filled in for each person. Keep an opt-out line ("Reply STOP…").</p>
        <Button variant="primary" onClick={() => setEditing({})}><Icon name="plus" size={15} />New message</Button>
      </div>
      {templates.length === 0 ? <Empty icon="chat" title="No messages yet">Create one to start reaching out.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => (
            <button key={t.id} type="button" onClick={() => setEditing(t)}
              className="flex flex-col overflow-hidden rounded-2xl border border-line bg-panel text-left transition hover:border-faint">
              {t.posterUrl && <img src={t.posterUrl} alt="" loading="lazy" className="h-40 w-full bg-bg object-cover" />}
              <div className="grid gap-1.5 p-4">
                <span className="font-semibold">{t.title}</span>
                <span className="line-clamp-4 whitespace-pre-line text-[13px] text-sub">{fillMessage(t.body, { contact: SAMPLE, me: me?.name?.split(' ')[0] })}</span>
              </div>
            </button>
          ))}
        </div>
      )}
      {editing && <TemplateEditor template={editing} me={me} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </>
  );
}

function TemplateEditor({ template, me, onClose, onSaved }) {
  const [f, setF] = useState({ title: template.title ?? '', body: template.body ?? '', posterUrl: template.posterUrl ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef(null);

  const run = async (work) => {
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const upload = (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (chosen) {
      run(async () => {
        const url = await outreachApi.uploadPoster(chosen);
        setF((cur) => ({ ...cur, posterUrl: url }));
      });
    }
  };

  return (
    <div className="fixed inset-0 z-40 grid place-items-center p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form role="dialog" aria-modal="true" aria-label="Message" onSubmit={(e) => { e.preventDefault(); run(async () => { await outreachApi.saveTemplate({ ...f, id: template.id }); onSaved(); }); }}
        className="relative grid max-h-[92dvh] w-full max-w-2xl gap-3 overflow-y-auto rounded-3xl border border-line bg-bg-2 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{template.id ? 'Edit message' : 'New message'}</h2>
          <Button size="sm" variant="plain" onClick={onClose} aria-label="Close"><Icon name="x" /></Button>
        </div>
        <input className="field" placeholder="Title (only your team sees it)" aria-label="Title" required maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <textarea className="field h-48 py-2.5" placeholder="Message" aria-label="Message" required maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />

        <div className="grid gap-2 rounded-2xl border border-line bg-panel p-3">
          <span className="text-[13px] font-semibold text-sub">Poster (optional)</span>
          {f.posterUrl && <img src={f.posterUrl} alt="Poster preview" className="max-h-56 w-auto self-start rounded-xl" />}
          <div className="flex flex-wrap gap-2">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={upload} />
            <Button size="sm" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{f.posterUrl ? 'Replace image' : 'Upload image'}</Button>
            {f.posterUrl && <Button size="sm" variant="plain" onClick={() => setF({ ...f, posterUrl: '' })}>Remove</Button>}
          </div>
          <input className="field h-9 text-[13px]" placeholder="…or paste an image link (https://…)" aria-label="Poster link" value={f.posterUrl} onChange={(e) => setF({ ...f, posterUrl: e.target.value })} />
        </div>

        <div className="rounded-2xl border border-brand/20 bg-brand/[0.04] p-3">
          <div className="mb-1 text-[12px] font-semibold text-faint">Preview for "{SAMPLE.name}, {SAMPLE.gym}"</div>
          <p className="whitespace-pre-line text-sm">{fillMessage(f.body, { contact: SAMPLE, me: me?.name?.split(' ')[0] }) || '…'}</p>
        </div>

        {error && <p role="alert" className="text-sm text-err">{error}</p>}
        <div className="flex flex-wrap justify-between gap-2">
          {template.id ? (
            <Button variant="danger" disabled={busy} onClick={() => { if (window.confirm(`Delete "${template.title}"?`)) run(async () => { await outreachApi.deleteTemplate(template.id); onSaved(); }); }}>
              <Icon name="trash" size={14} />Delete
            </Button>
          ) : <span />}
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save message'}</Button>
        </div>
      </form>
    </div>
  );
}
