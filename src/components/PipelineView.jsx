import { useMemo, useState } from 'react';
import { leadsApi } from '../lib/api.js';
import { OPEN_STAGES, dueState, formatWhen, fullName, waitingMinutes } from '../lib/leads.js';
import { Badge, Icon, Spinner } from './ui.jsx';

/**
 * Open leads by stage. Drag a card to another column (or onto "Won") to move it forward;
 * the change is logged on the lead's timeline. Marking a lead lost is done in its panel, with a reason.
 */
export default function PipelineView({ leads, nameOf, onOpen, onChanged, summary }) {
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const [error, setError] = useState('');
  const [moved, setMoved] = useState({}); // optimistic stage per lead id

  const columns = useMemo(() => {
    const list = (leads ?? []).map((l) => (moved[l.id] ? { ...l, status: moved[l.id] } : l));
    return OPEN_STAGES.map((s) => ({ ...s, leads: list.filter((l) => l.status === s.key) }));
  }, [leads, moved]);

  if (!leads) return <Spinner label="Loading pipeline" />;

  const move = async (id, status) => {
    const lead = leads.find((l) => l.id === id);
    if (!lead || lead.status === status) return;
    setMoved((m) => ({ ...m, [id]: status }));
    setError('');
    try {
      await leadsApi.update(id, { status });
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setMoved((m) => { const { [id]: _, ...rest } = m; return rest; });
    }
  };

  const dropProps = (status) => ({
    onDragOver: (e) => { e.preventDefault(); setOver(status); },
    onDragLeave: () => setOver((o) => (o === status ? null : o)),
    onDrop: (e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData('text/plain')); if (id) move(id, status); },
  });

  return (
    <>
      {error && <p role="alert" className="mb-4 rounded-xl border border-err/30 bg-err/10 px-3 py-2 text-sm text-err">{error}</p>}
      <p className="mb-4 text-[13px] text-faint">Drag a card to move it to the next stage. Open a card to log a call, book the demo or mark it lost.</p>
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        {columns.map((col) => (
          <section key={col.key} {...dropProps(col.key)} aria-label={col.label}
            className={`flex w-72 shrink-0 flex-col rounded-2xl border bg-bg-2 transition ${over === col.key ? 'border-brand' : 'border-line'}`}>
            <header className="flex items-center justify-between px-4 pb-2 pt-3">
              <div>
                <h3 className="text-sm font-bold">{col.label}</h3>
                <p className="text-[11px] text-faint">{col.hint}</p>
              </div>
              <Badge tone={col.tone}>{col.leads.length}</Badge>
            </header>
            <div className="flex min-h-24 flex-1 flex-col gap-2 p-2">
              {col.leads.map((l) => {
                const due = dueState(l);
                const wait = waitingMinutes(l);
                return (
                  <button key={l.id} type="button" draggable onClick={() => onOpen(l.id)}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(l.id)); setDragging(l.id); }}
                    onDragEnd={() => setDragging(null)}
                    className={`cursor-grab rounded-xl border border-line bg-panel p-3 text-left transition hover:border-faint active:cursor-grabbing ${dragging === l.id ? 'opacity-40' : ''}`}>
                    <div className="truncate font-semibold">{l.company || fullName(l)}</div>
                    <div className="truncate text-[12px] text-sub">{fullName(l)}{l.companySize ? ` · ${l.companySize}` : ''}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {wait !== null && <Badge tone={wait >= 5 ? 'err' : 'gold'}><Icon name="clock" size={11} />new</Badge>}
                      {wait === null && due === 'overdue' && <Badge tone="err">overdue</Badge>}
                      {wait === null && due === 'today' && <Badge tone="gold">today</Badge>}
                      {l.demoAt && <Badge tone="violet"><Icon name="screen" size={11} />{formatWhen(l.demoAt)}</Badge>}
                      {nameOf(l.assignedTo) && <Badge>{nameOf(l.assignedTo).split(' ')[0]}</Badge>}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        <section {...dropProps('Converted')} aria-label="Won"
          className={`flex w-48 shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-4 text-center transition ${over === 'Converted' ? 'border-brand bg-brand/10' : 'border-line'}`}>
          <Icon name="trophy" className="text-brand" />
          <div className="text-sm font-bold">Won</div>
          <div className="text-[12px] text-faint">Drop here when they sign up: onboarding starts in Clients</div>
          {summary && <Badge tone="brand">{summary.byStatus.Converted} won · {summary.byStatus.Lost} lost</Badge>}
        </section>
      </div>
    </>
  );
}
