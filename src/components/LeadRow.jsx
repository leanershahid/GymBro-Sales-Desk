import { memo } from 'react';
import { dueState, formatWhen, fullName, phoneDigits, relative, stageOf, waitingMinutes } from '../lib/leads.js';
import { Badge, Icon } from './ui.jsx';

/** One lead as a compact card: who, which gym, stage, when to follow up, quick call/WhatsApp. */
function LeadRow({ lead, nameOf, onOpen, showDemo = false }) {
  const stage = stageOf(lead.status);
  const due = dueState(lead);
  const wait = waitingMinutes(lead);
  const phone = phoneDigits(lead.phone);
  const owner = nameOf(lead.assignedTo);

  return (
    <div className="group flex items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 transition hover:border-faint">
      <button type="button" onClick={() => onOpen(lead.id)} className="min-w-0 flex-1 text-left" aria-label={`Open ${fullName(lead)}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-semibold">{lead.company || fullName(lead)}</span>
          <Badge tone={stage.tone}>{stage.label}</Badge>
          {lead.companySize && <Badge>{lead.companySize}</Badge>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-sub">
          <span>{fullName(lead)}{lead.phone ? ` · ${lead.phone}` : ''}</span>
          {owner && <span className="flex items-center gap-1"><Icon name="user" size={12} />{owner}</span>}
          {wait !== null && (
            <span className={`flex items-center gap-1 font-semibold ${wait >= 5 ? 'text-err' : 'text-gold'}`}>
              <Icon name="clock" size={12} />waiting {relative(lead.createdAt).replace(' ago', '')}
            </span>
          )}
          {wait === null && due === 'overdue' && <span className="flex items-center gap-1 font-semibold text-err"><Icon name="alert" size={12} />due {relative(lead.nextFollowUpAt)}</span>}
          {wait === null && due === 'today' && <span className="flex items-center gap-1 text-gold"><Icon name="clock" size={12} />{formatWhen(lead.nextFollowUpAt)}</span>}
          {showDemo && lead.demoAt && <span className="flex items-center gap-1 text-violet"><Icon name="screen" size={12} />Demo {formatWhen(lead.demoAt)}</span>}
        </div>
      </button>
      {phone && (
        <div className="flex shrink-0 gap-1.5">
          <a href={`tel:+${phone}`} className="grid h-9 w-9 place-items-center rounded-xl border border-line text-sub hover:border-brand hover:text-brand" aria-label={`Call ${fullName(lead)}`} title="Call">
            <Icon name="phone" size={16} />
          </a>
          <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" className="grid h-9 w-9 place-items-center rounded-xl border border-line text-sub hover:border-brand hover:text-brand" aria-label={`WhatsApp ${fullName(lead)}`} title="WhatsApp">
            <Icon name="chat" size={16} />
          </a>
        </div>
      )}
    </div>
  );
}

export default memo(LeadRow);
