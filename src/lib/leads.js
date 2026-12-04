// Pure helpers for the desk (no React, no fetch) — unit-tested in leads.test.js.

/** Pipeline stages, in order. `key` is the API's LeadStatus. */
export const STAGES = [
  { key: 'New', label: 'New', tone: 'gold', hint: 'Not contacted yet' },
  { key: 'Contacted', label: 'Contacted', tone: 'sky', hint: 'Reached, demo not booked' },
  { key: 'Qualified', label: 'Demo booked', tone: 'violet', hint: 'Demo on the calendar' },
  { key: 'Proposal', label: 'Proposal sent', tone: 'sky', hint: 'Pricing shared after the demo' },
  { key: 'Negotiation', label: 'Negotiation', tone: 'gold', hint: 'Discussing terms' },
  { key: 'Converted', label: 'Won', tone: 'brand', hint: 'Signed up' },
  { key: 'Lost', label: 'Lost', tone: 'err', hint: 'Not going ahead' },
];
export const OPEN_STAGES = STAGES.filter((s) => s.key !== 'Converted' && s.key !== 'Lost');
export const stageOf = (key) => STAGES.find((s) => s.key === key) ?? STAGES[0];
export const isOpen = (lead) => lead.status !== 'Converted' && lead.status !== 'Lost';

export const LOST_REASONS = [
  'Too expensive', 'Chose another software', 'Using spreadsheets / no need', 'No response after follow-ups',
  'Not the decision maker', 'Gym closing / not opening', 'Bad timing — revisit later', 'Other',
];

/** Activity types the API accepts, with what logging one means. */
export const ACTIVITY_TYPES = [
  { key: 'Call', label: 'Call', icon: 'phone' },
  { key: 'Whatsapp', label: 'WhatsApp', icon: 'chat' },
  { key: 'Email', label: 'Email', icon: 'mail' },
  { key: 'Sms', label: 'SMS', icon: 'sms' },
  { key: 'Demo', label: 'Demo held', icon: 'screen' },
  { key: 'Visit', label: 'Visit', icon: 'pin' },
  { key: 'Note', label: 'Note', icon: 'note' },
];

/** Common call/WhatsApp outcomes, as one-tap chips. */
export const OUTCOMES = ['No answer', 'Busy — call back', 'Interested', 'Demo booked', 'Wants pricing', 'Thinking about it', 'Not interested', 'Wrong number'];

export const fullName = (l) => [l.firstName, l.lastName].filter(Boolean).join(' ') || 'No name';

/** Digits for wa.me / tel: links. 10-digit Indian numbers get +91. */
export function phoneDigits(phone) {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d;
}

/** Where a lead stands for follow-up right now. */
export function dueState(lead, now = Date.now()) {
  if (!isOpen(lead) || !lead.nextFollowUpAt) return 'none';
  const at = Date.parse(lead.nextFollowUpAt);
  if (at < now) return 'overdue';
  const end = new Date(now); end.setHours(24, 0, 0, 0);
  return at < end.getTime() ? 'today' : 'later';
}

/** Minutes a New, uncontacted lead has waited (speed to lead); null once contacted. */
export function waitingMinutes(lead, now = Date.now()) {
  if (lead.status !== 'New' || lead.lastContactedAt) return null;
  return Math.max(0, Math.floor((now - Date.parse(lead.createdAt)) / 60000));
}

export function relative(iso, now = Date.now()) {
  if (!iso) return '';
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  const m = Math.round(abs / 60000);
  const text = m < 1 ? 'now' : m < 60 ? `${m} min` : m < 60 * 24 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
  if (text === 'now') return 'just now';
  return diff < 0 ? `${text} ago` : `in ${text}`;
}

export function formatWhen(iso, { year = false } = {}) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' });
}

/** Quick picks for "next follow-up", as Date objects from `now`. */
export function followUpPresets(now = new Date()) {
  const at = (days, hour) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  const inHours = (h) => new Date(now.getTime() + h * 3600000);
  return [
    { label: 'In 1 hour', at: inHours(1) },
    { label: 'Tomorrow 10 am', at: at(1, 10) },
    { label: 'In 3 days', at: at(3, 10) },
    { label: 'Next week', at: at(7, 10) },
  ];
}

/** Value for <input type="datetime-local"> from a Date/ISO (local time). */
export function toLocalInput(value) {
  if (!value) return '';
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** CSV of leads for spreadsheets (Excel-safe: quoted, formula-looking cells neutralised). */
export function toCsv(leads, assigneeName = () => '') {
  const cols = [
    ['Name', fullName], ['Gym', (l) => l.company], ['Members', (l) => l.companySize], ['Phone', (l) => l.phone],
    ['Email', (l) => l.email], ['Stage', (l) => stageOf(l.status).label], ['Owner', (l) => assigneeName(l.assignedTo)],
    ['Next follow-up', (l) => formatWhen(l.nextFollowUpAt, { year: true })], ['Demo', (l) => formatWhen(l.demoAt, { year: true })],
    ['Lost reason', (l) => l.lostReason], ['Source', (l) => l.source], ['Created', (l) => formatWhen(l.createdAt, { year: true })],
  ];
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [cols.map(([h]) => cell(h)).join(','), ...leads.map((l) => cols.map(([, f]) => cell(f(l))).join(','))].join('\r\n');
}
