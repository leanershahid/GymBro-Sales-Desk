// Sales Desk data: the desk's own Supabase project, used directly from the browser. No sign-in: every
// request carries the desk key (VITE_DESK_KEY, see supabase/002_desk_key.sql), which the database's
// row-level security checks. The website never has that key. Who is acting is picked once per device
// and sent as x-desk-user, so the timeline names people.
import { createClient } from '@supabase/supabase-js';

// The project URL and anon key are public by design (the database rules protect the data).
// Set them as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in Vercel, or fill them in here.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const DESK_KEY = import.meta.env.VITE_DESK_KEY || '';
export const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && DESK_KEY);

// Who is using the desk on this device (a team member id).
const ME_KEY = 'gymbro-sales-desk.me';
let meId = (() => { try { return window.localStorage.getItem(ME_KEY) || null; } catch { return null; } })();
const meListeners = new Set();
export const getMeId = () => meId;
export function setMeId(id) {
  meId = id || null;
  try { if (meId) window.localStorage.setItem(ME_KEY, meId); else window.localStorage.removeItem(ME_KEY); } catch { /* storage blocked */ }
  meListeners.forEach((fn) => fn(meId));
}
export function onMeChange(fn) { meListeners.add(fn); return () => meListeners.delete(fn); }

// Adds the desk key and the picked member to every request (database and storage).
function deskFetch(input, init = {}) {
  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
  headers.set('x-desk-key', DESK_KEY);
  if (meId) headers.set('x-desk-user', meId); else headers.delete('x-desk-user');
  return fetch(input, { ...init, headers });
}

export const supabase = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: deskFetch } })
  : null;

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Unwraps a Supabase response, turning failures into readable messages. */
function check({ data, error }) {
  if (!error) return data;
  const msg = error.message || 'Something went wrong.';
  if (/Failed to fetch|NetworkError|fetch failed/i.test(msg)) throw new ApiError("Can't reach the database. Check your connection and try again.", 0);
  if (/JWT expired|invalid JWT/i.test(msg)) throw new ApiError('Your session ended. Please sign in again.', 401);
  throw new ApiError(msg, error.code === '42501' ? 403 : 400);
}

/** The picked member's team row, or null (nobody picked, or no longer on the team). */
export async function whoami() {
  if (!meId) return null;
  const row = check(await supabase.rpc('whoami'));
  return row?.id ? toMember(row) : null;
}

// ─── Shapes (database snake_case → the camelCase the screens use) ─────────────────────────────────
const toMember = (m) => ({ id: m.id, name: m.name, email: m.email, role: m.role, active: m.active, createdAt: m.created_at });
const toLead = (r) => ({
  id: r.id, firstName: r.first_name, lastName: r.last_name, email: r.email, phone: r.phone,
  company: r.company, companySize: r.company_size, source: r.source, notes: r.notes, status: r.status,
  assignedTo: r.assigned_to, nextFollowUpAt: r.next_follow_up_at, demoAt: r.demo_at, lostReason: r.lost_reason,
  lastContactedAt: r.last_contacted_at, onboarding: r.onboarding ?? {}, onboardingStartedAt: r.onboarding_started_at,
  goLiveTarget: r.go_live_target, createdAt: r.created_at, updatedAt: r.updated_at,
});
const FIELDS = {
  firstName: 'first_name', lastName: 'last_name', email: 'email', phone: 'phone', company: 'company',
  companySize: 'company_size', source: 'source', notes: 'notes', status: 'status', assignedTo: 'assigned_to',
  nextFollowUpAt: 'next_follow_up_at', demoAt: 'demo_at', lostReason: 'lost_reason', goLiveTarget: 'go_live_target',
};
/** Changes from the screens → a row update. Blank text becomes null; assignedTo 0 = unassign. */
function toRow(body) {
  const row = {};
  Object.entries(body).forEach(([k, v]) => {
    if (!(k in FIELDS)) return;
    if (k === 'assignedTo') row.assigned_to = v || null;
    else row[FIELDS[k]] = typeof v === 'string' ? (v.trim() || null) : v;
  });
  if (body.clearDemo) row.demo_at = null;
  if (body.clearNextFollowUp) row.next_follow_up_at = null;
  if (body.clearGoLiveTarget) row.go_live_target = null;
  return row;
}

const SORT = { followup: ['next_follow_up_at', { ascending: true, nullsFirst: false }], updated: ['updated_at', { ascending: false }] };
const clean = (s) => s.replace(/[,()%*\\]/g, ' ').trim();

export const leadsApi = {
  /** Every lead matching the filter (up to 2,000). */
  async all({ status, search, assignedTo, sort } = {}) {
    const items = [];
    for (let from = 0; from < 2000; from += 500) {
      let q = supabase.from('leads').select('*');
      if (status === 'open') q = q.not('status', 'in', '(Converted,Lost)');
      else if (status) q = q.eq('status', status);
      if (assignedTo === '0' || assignedTo === 0) q = q.is('assigned_to', null);
      else if (assignedTo) q = q.eq('assigned_to', assignedTo);
      const term = search ? clean(search) : '';
      if (term) q = q.or(['first_name', 'last_name', 'company', 'phone', 'email'].map((c) => `${c}.ilike.%${term}%`).join(','));
      const [col, opts] = SORT[sort] ?? ['created_at', { ascending: false }];
      const page = check(await q.order(col, opts).order('id', { ascending: false }).range(from, from + 499));
      items.push(...page.map(toLead));
      if (page.length < 500) break;
    }
    return items;
  },
  async get(id) { return toLead(check(await supabase.from('leads').select('*').eq('id', id).single())); },
  async create(body) {
    const row = { ...toRow(body), status: 'New', next_follow_up_at: new Date().toISOString() };
    const lead = toLead(check(await supabase.from('leads').insert(row).select().single()));
    await leadsApi.log(lead.id, { activityType: 'Note', description: `Added by hand (${body.source || 'other'}).` });
    return lead;
  },
  async update(id, body) { return toLead(check(await supabase.from('leads').update(toRow(body)).eq('id', id).select().single())); },
  /** Adds to the timeline (signed by the database as the current member); can set the next follow-up. */
  async log(id, { activityType, description, outcome, nextFollowUpAt }) {
    check(await supabase.from('lead_activities').insert({ lead_id: id, type: activityType, description, outcome: outcome || null }));
    if (nextFollowUpAt) await leadsApi.update(id, { nextFollowUpAt });
  },
  async activities(id) {
    const rows = check(await supabase.from('lead_activities')
      .select('id, type, description, outcome, member_id, created_at, team_members(name)')
      .eq('lead_id', id).order('created_at', { ascending: false }).order('id', { ascending: false }));
    return rows.map((a) => ({
      id: a.id, activityType: a.type, description: a.description, outcome: a.outcome,
      userId: a.member_id, userName: a.team_members?.name ?? null, createdAt: a.created_at,
    }));
  },
  /** Active team members (for owners). */
  async assignees() {
    return check(await supabase.from('team_members').select('*').eq('active', true).order('name')).map(toMember);
  },
  async summary() { return check(await supabase.rpc('desk_summary', { p_tz_offset_minutes: -new Date().getTimezoneOffset() })); },
  /** Ticks or reopens an onboarding step (the database logs it on the timeline). */
  async setStep(id, step, done, meId) {
    const lead = await leadsApi.get(id);
    const onboarding = { ...lead.onboarding };
    if (done) onboarding[step] = { doneAt: new Date().toISOString(), by: meId ?? null };
    else delete onboarding[step];
    return toLead(check(await supabase.from('leads').update({ onboarding }).eq('id', id).select().single()));
  },
};

// ─── Team (admins manage it; the database refuses anyone else) ───────────────────────────────────
export const teamApi = {
  async list() { return check(await supabase.from('team_members').select('*').order('active', { ascending: false }).order('name')).map(toMember); },
  async add({ name, email, role }) {
    return toMember(check(await supabase.from('team_members').insert({ name: name.trim(), email: email.trim().toLowerCase(), role }).select().single()));
  },
  async update(id, changes) { return toMember(check(await supabase.from('team_members').update(changes).eq('id', id).select().single())); },
  /** Only while the team is empty: makes this person the first admin (supabase/003_first_admin.sql). */
  async addFirstAdmin({ name, email }) {
    const { data, error } = await supabase.rpc('add_first_admin', { p_name: name.trim(), p_email: email.trim() });
    if (error && /add_first_admin|function|schema cache/i.test(error.message) && /find|exist/i.test(error.message)) {
      throw new ApiError('Run supabase/003_first_admin.sql in the Supabase SQL Editor first (one time), then try again.', 404);
    }
    return toMember(check({ data, error }));
  },
};

// ─── WhatsApp outreach (templates, gym-owner contacts, send log) ──────────────────────────────────
const toTemplate = (t) => ({ id: t.id, title: t.title, body: t.body, posterUrl: t.poster_url, sort: t.sort, updatedAt: t.updated_at });
const toContact = (c) => ({
  id: c.id, name: c.name, gym: c.gym, phone: c.phone, city: c.city, status: c.status, notes: c.notes,
  leadId: c.lead_id, lastMessagedAt: c.last_messaged_at, createdAt: c.created_at,
});
const last10 = (p) => String(p ?? '').replace(/\D/g, '').slice(-10);

export const outreachApi = {
  async templates() {
    return check(await supabase.from('message_templates').select('*').order('sort').order('id')).map(toTemplate);
  },
  async saveTemplate({ id, title, body, posterUrl }) {
    const row = { title: title.trim(), body: body.trim(), poster_url: posterUrl?.trim() || null };
    const q = id ? supabase.from('message_templates').update(row).eq('id', id) : supabase.from('message_templates').insert(row);
    return toTemplate(check(await q.select().single()));
  },
  async deleteTemplate(id) { check(await supabase.from('message_templates').delete().eq('id', id)); },
  /** Uploads a poster image to the public "posters" bucket; returns its public https URL. */
  async uploadPoster(file) {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new ApiError('Choose a PNG, JPG, WebP or GIF image.', 400);
    if (file.size > 5 * 1024 * 1024) throw new ApiError('Posters must be under 5 MB.', 400);
    const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    check(await supabase.storage.from('posters').upload(path, file, { contentType: file.type, cacheControl: '31536000' }));
    return supabase.storage.from('posters').getPublicUrl(path).data.publicUrl;
  },

  async contacts() {
    const items = [];
    for (let from = 0; from < 10000; from += 1000) {
      const page = check(await supabase.from('outreach_contacts').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + 999));
      items.push(...page.map(toContact));
      if (page.length < 1000) break;
    }
    return items;
  },
  /** Adds contacts, skipping numbers already on the list. Returns { added, existing }. */
  async importContacts(contacts) {
    const known = new Set((await outreachApi.contacts()).map((c) => last10(c.phone)));
    const fresh = contacts.filter((c) => !known.has(last10(c.phone)));
    for (let i = 0; i < fresh.length; i += 200) {
      check(await supabase.from('outreach_contacts').insert(fresh.slice(i, i + 200)));
    }
    return { added: fresh.length, existing: contacts.length - fresh.length };
  },
  async updateContact(id, changes) {
    const row = {};
    ['name', 'gym', 'phone', 'city', 'status', 'notes'].forEach((k) => { if (k in changes) row[k] = typeof changes[k] === 'string' ? (changes[k].trim() || null) : changes[k]; });
    return toContact(check(await supabase.from('outreach_contacts').update(row).eq('id', id).select().single()));
  },
  async deleteContact(id) { check(await supabase.from('outreach_contacts').delete().eq('id', id)); },
  /** An interested gym owner becomes a lead in the pipeline (linked back to the contact). */
  async makeLead(contact) {
    const [first, ...rest] = (contact.name || '').trim().split(/\s+/);
    const lead = await leadsApi.create({
      firstName: first || null, lastName: rest.join(' ') || null, phone: contact.phone,
      company: contact.gym, source: 'WhatsApp outreach', notes: contact.notes,
    });
    check(await supabase.from('outreach_contacts').update({ lead_id: lead.id, status: 'Interested' }).eq('id', contact.id));
    return lead;
  },
  /** Records that a message went out (marks the contact Messaged; refused for opted-out contacts). */
  async logSend(contactId, templateId, body) {
    check(await supabase.from('outreach_messages').insert({ contact_id: contactId, template_id: templateId ?? null, body }));
  },
  async history(contactId) {
    const rows = check(await supabase.from('outreach_messages')
      .select('id, body, sent_at, team_members(name), message_templates(title)').eq('contact_id', contactId).order('sent_at', { ascending: false }));
    return rows.map((r) => ({ id: r.id, body: r.body, sentAt: r.sent_at, by: r.team_members?.name ?? null, template: r.message_templates?.title ?? null }));
  },
};
