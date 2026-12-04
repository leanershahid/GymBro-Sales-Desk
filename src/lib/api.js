// GymBro Sales Desk API client. No sign-in: the API's /api/sales-desk routes are open (when
// SalesDesk__Open is on) and confined to the GymBro team's own tenant. Who is using the desk is
// picked once per device and sent as X-Desk-User so the timeline shows names.
export const API_URL = (import.meta.env.VITE_API_URL || 'https://gymbro-application.onrender.com/api').replace(/\/+$/, '');
const BASE = `${API_URL}/sales-desk`;

const ME_KEY = 'gymbro-sales-desk.me';
let me = (() => { try { return Number(window.localStorage.getItem(ME_KEY)) || null; } catch { return null; } })();
const listeners = new Set();

export const getMe = () => me;
export function setMe(id) {
  me = id || null;
  try { if (me) window.localStorage.setItem(ME_KEY, String(me)); else window.localStorage.removeItem(ME_KEY); } catch { /* storage blocked */ }
  listeners.forEach((fn) => fn(me));
}
export function onMeChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(me ? { 'X-Desk-User': String(me) } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach the GymBro server. Check your connection (it may also be waking up — try again in a minute).", 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    throw new ApiError(json?.errors?.[0] || json?.message || `Request failed (${res.status}).`, res.status);
  }
  return json?.data;
}

const tz = () => -new Date().getTimezoneOffset();
const qs = (params) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, String(v)); });
  return q.toString();
};

export const leadsApi = {
  /** One page of leads. */
  list: (params) => api(`/leads?${qs({ pageSize: 100, tzOffsetMinutes: tz(), ...params })}`),
  /** Every lead matching the filter (up to 1,000). */
  async all(params) {
    const first = await leadsApi.list({ ...params, pageNumber: 1 });
    const items = [...first.items];
    const pages = Math.min(first.totalPages, 10);
    for (let p = 2; p <= pages; p += 1) items.push(...(await leadsApi.list({ ...params, pageNumber: p })).items);
    return items;
  },
  get: (id) => api(`/leads/${id}`),
  create: (body) => api('/leads', { method: 'POST', body }),
  update: (id, body) => api(`/leads/${id}`, { method: 'PUT', body }),
  log: (id, body) => api(`/leads/${id}/followup`, { method: 'POST', body }),
  activities: (id) => api(`/leads/${id}/activities`),
  assignees: () => api('/assignees'),
  summary: () => api(`/summary?tzOffsetMinutes=${tz()}`),
  // Client onboarding
  setStep: (id, step, done, note) => api(`/leads/${id}/onboarding/${step}`, { method: 'PUT', body: { done, note } }),
  createGym: (id, body) => api(`/leads/${id}/client-gym`, { method: 'POST', body }),
  linkGym: (id, tenantId) => api(`/leads/${id}/client-gym`, { method: 'PUT', body: { tenantId } }),
  setup: (id) => api(`/leads/${id}/client-setup`),
  gyms: () => api('/client-gyms'),
};
