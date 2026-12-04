// GymBro API client: sign-in, silent token refresh, and the Leads endpoints the desk uses.
export const API_URL = (import.meta.env.VITE_API_URL || 'https://gymbro-application.onrender.com/api').replace(/\/+$/, '');

const KEY = 'gymbro-sales-desk.session';
let accessToken = null;
let refreshing = null;
const listeners = new Set();

/** Where the refresh token lives: localStorage with "keep me signed in", otherwise this tab only. */
function store(persist) {
  try { return persist ? window.localStorage : window.sessionStorage; } catch { return null; }
}

function readSession() {
  for (const s of [store(false), store(true)]) {
    try {
      const raw = s?.getItem(KEY);
      if (raw) return { ...JSON.parse(raw), persist: s === store(true) };
    } catch { /* blocked or corrupt */ }
  }
  return null;
}

function writeSession(session) {
  for (const s of [store(false), store(true)]) { try { s?.removeItem(KEY); } catch { /* ignore */ } }
  if (!session) return;
  try { store(session.persist)?.setItem(KEY, JSON.stringify(session)); } catch { /* ignore */ }
}

let session = readSession();

export const getSession = () => session;
export function onSessionChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function setSession(next) {
  session = next;
  writeSession(next);
  listeners.forEach((fn) => fn(next));
}

function apply(data, persist) {
  accessToken = data.accessToken;
  setSession({ refreshToken: data.refreshToken, userId: data.userId, email: data.email, role: data.role, tenantId: data.tenantId, persist });
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function raw(path, { method = 'GET', body, auth = true } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach the GymBro server. Check your connection (it may also be waking up — try again in a minute).", 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const msg = json?.errors?.[0] || json?.message || (res.status === 403 ? "Your account doesn't have the Leads module." : `Request failed (${res.status}).`);
    throw new ApiError(msg, res.status);
  }
  return json?.data;
}

/** Swaps the refresh token for a new access token (one at a time). False when the session is over. */
async function refresh() {
  if (!session?.refreshToken) return false;
  refreshing ??= raw('/auth/refresh-token', { method: 'POST', body: { refreshToken: session.refreshToken }, auth: false })
    .then((data) => {
      if (!data?.accessToken || data.twoFactorSetupBlocking) return false;
      apply(data, session?.persist);
      return true;
    })
    .catch((e) => (e.status === 0 ? Promise.reject(e) : false))
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api(path, options = {}) {
  if (!accessToken && !(await refresh())) { setSession(null); throw new ApiError('Please sign in again.', 401); }
  try {
    return await raw(path, options);
  } catch (e) {
    if (e.status !== 401) throw e;
    if (!(await refresh())) { setSession(null); throw new ApiError('Your session ended. Please sign in again.', 401); }
    return raw(path, options);
  }
}

/** Restores a saved sign-in on load; false when there is none or it has expired. */
export async function resume() {
  if (!session) return false;
  try {
    if (await refresh()) return true;
  } catch { return true; } // offline: keep the session, calls will retry
  setSession(null);
  return false;
}

/**
 * Signs in. Returns { twoFactor: { challengeToken, methods } } when a second step is needed,
 * otherwise null once signed in.
 */
export async function signIn(email, password, persist) {
  const data = await raw('/auth/login', { method: 'POST', body: { email, password }, auth: false });
  if (data.requiresTwoFactor) return { twoFactor: { challengeToken: data.challengeToken, methods: data.methods ?? ['totp'] }, persist };
  if (data.twoFactorSetupBlocking) throw new ApiError('Finish setting up two-step sign-in in the GymBro app first.', 403);
  apply(data, persist);
  return null;
}

export async function verifyTwoFactor(challengeToken, code, method, persist) {
  const data = await raw('/auth/2fa/verify', { method: 'POST', body: { challengeToken, code, method }, auth: false });
  apply(data, persist);
}

export async function signOut() {
  const token = session?.refreshToken;
  if (token && accessToken) await raw('/auth/logout', { method: 'POST', body: { refreshToken: token } }).catch(() => {});
  accessToken = null;
  setSession(null);
}

const tz = () => -new Date().getTimezoneOffset();
const qs = (params) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, String(v)); });
  return q.toString();
};

export const leadsApi = {
  /** One page of leads. */
  // Pinned to the signed-in team's own tenant: a super admin would otherwise see every gym's leads.
  list: (params) => api(`/leads?${qs({ pageSize: 100, tzOffsetMinutes: tz(), tenantId: session?.tenantId, ...params })}`),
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
  assignees: () => api('/leads/assignees'),
  summary: () => api(`/leads/summary?tzOffsetMinutes=${tz()}`),
  // Client onboarding
  setStep: (id, step, done, note) => api(`/leads/${id}/onboarding/${step}`, { method: 'PUT', body: { done, note } }),
  createGym: (id, body) => api(`/leads/${id}/client-gym`, { method: 'POST', body }),
  linkGym: (id, tenantId) => api(`/leads/${id}/client-gym`, { method: 'PUT', body: { tenantId } }),
  setup: (id) => api(`/leads/${id}/client-setup`),
  gyms: () => api('/tenants'),
};
