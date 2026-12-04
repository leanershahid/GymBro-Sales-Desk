// Runs supabase/schema.sql on real Postgres (PGlite) set up the way Supabase is — anon and
// authenticated roles with Supabase's default table grants, auth.jwt() from request.jwt.claims — and
// checks the security rules and triggers. Run: npm run test:db
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const deskKeySql = readFileSync(new URL('./002_desk_key.sql', import.meta.url), 'utf8');
let DESK_KEY;
let db;

// Supabase's pieces the schema relies on.
const SUPABASE_SHIM = `
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.jwt() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant all on storage.objects to anon, authenticated;
`;

/** Runs `sql` as a role: anon (website), or authenticated with that email in the JWT. */
async function as(who, sql, params = [], headers = {}) {
  const role = who === 'anon' ? 'anon' : 'authenticated';
  const claims = who === 'anon' ? { role: 'anon' } : { role: 'authenticated', email: who };
  await db.query(`select set_config('request.jwt.claims', $1, false), set_config('request.headers', $2, false)`,
    [JSON.stringify(claims), JSON.stringify(headers)]);
  await db.query(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.query('reset role'); }
}
const rejects = (p, re) => assert.rejects(p, re);
const submit = (name, gym, phone, extra = {}, ip = '1.1.1.1') => as('anon',
  'select public.submit_demo_request($1, $2, $3, $4, $5, $6) as r',
  [name, gym, phone, extra.members ?? null, extra.campaign ?? null, extra.website ?? null], { 'x-forwarded-for': ip });

const ADMIN = 'boss@gymbro.test', REP = 'rep@gymbro.test', STRANGER = 'someone@else.test';

before(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_SHIM);
  await db.exec(schema);
  await db.exec(deskKeySql);
  DESK_KEY = (await db.query('select public.new_desk_key() as k')).rows[0].k;
  await db.exec(`insert into public.team_members (name, email, role) values ('Boss', '${ADMIN}', 'admin')`);
});

test('the website can submit a demo request and nothing else', async () => {
  await submit('Arjun Menon', 'Iron Den', '+91 90000 00001', { members: '100 – 300', campaign: 'instagram' });
  // Supabase grants anon table privileges by default; RLS (no anon policies) filters everything out.
  assert.deepEqual(await as('anon', 'select * from public.leads'), []);
  assert.deepEqual(await as('anon', 'select * from public.lead_activities'), []);
  assert.deepEqual(await as('anon', 'select * from public.team_members'), []);
  await rejects(as('anon', 'select * from public.demo_request_throttle'), /permission denied/);
  await rejects(as('anon', `insert into public.leads (company) values ('x')`), /row-level security/);
  await rejects(as('anon', `insert into public.team_members (name, email) values ('x', 'x@y.test')`), /row-level security/);
  assert.equal((await as('anon', `update public.leads set status = 'Lost' returning id`)).length, 0);
  assert.equal((await as('anon', `delete from public.leads returning id`)).length, 0);
  await rejects(as('anon', 'select public.desk_summary(0)'), /permission denied|Not on the team/);

  const [lead] = await as(ADMIN, `select * from public.leads where company = 'Iron Den'`);
  assert.equal(lead.first_name, 'Arjun'); assert.equal(lead.last_name, 'Menon');
  assert.equal(lead.status, 'New'); assert.equal(lead.source, 'Website demo · instagram');
  assert.ok(lead.next_follow_up_at, 'due straight away');
  const timeline = await as(ADMIN, 'select type, description, member_id from public.lead_activities where lead_id = $1', [lead.id]);
  assert.deepEqual(timeline, [{ type: 'Note', description: 'Requested a demo on the website.', member_id: null }]);
});

test('form validation, honeypot, same-day duplicates and the per-network limit', async () => {
  await rejects(submit('', 'Gym', '9000000000'), /your name/);
  await rejects(submit('A', 'Gym', '123'), /valid phone/);
  const r = await submit('Bot', 'Spam', '9000000000', { website: 'http://spam' });
  assert.deepEqual(r[0].r, { received: true });
  assert.equal((await as(ADMIN, `select count(*)::int n from public.leads where company = 'Spam'`))[0].n, 0);

  await submit('Fatima', 'FitZone', '9000000002', {}, '2.2.2.2');
  await submit('Fatima', 'FitZone', '+91 90000 00002', {}, '2.2.2.2');
  const leads = await as(ADMIN, `select id from public.leads where company = 'FitZone'`);
  assert.equal(leads.length, 1);
  const notes = await as(ADMIN, 'select description from public.lead_activities where lead_id = $1 order by id', [leads[0].id]);
  assert.deepEqual(notes.map((n) => n.description), ['Requested a demo on the website.', 'Sent the demo form again.']);

  for (let i = 0; i < 3; i += 1) await submit(`P${i}`, `G${i}`, `90000001${i}0`, {}, '2.2.2.2');
  await rejects(submit('P9', 'G9', '9000000190', {}, '2.2.2.2'), /Too many requests/);
  await submit('Other', 'Other gym', '9000000777', {}, '3.3.3.3'); // another network is fine
});

test('only active team members see leads; strangers who sign in see nothing', async () => {
  assert.deepEqual(await as(STRANGER, 'select id from public.leads'), []);
  await rejects(as(STRANGER, `insert into public.leads (company) values ('x')`), /row-level security/);
  await rejects(as(STRANGER, `insert into public.team_members (name, email) values ('Me', '${STRANGER}')`), /row-level security/);
  assert.deepEqual(await as(STRANGER, 'select * from public.whoami()'), [{ id: null, email: null, name: null, role: null, active: null, created_at: null }]);
  await rejects(as(STRANGER, 'select public.desk_summary(330)'), /Not on the team/);
});

test('admins manage the team; members cannot; the last admin stays', async () => {
  await as(ADMIN, `insert into public.team_members (name, email) values ('Raj', '${REP}')`);
  const [me] = await as(REP, 'select name, role from public.whoami()');
  assert.deepEqual(me, { name: 'Raj', role: 'member' });
  await rejects(as(REP, `insert into public.team_members (name, email) values ('X', 'x@y.test')`), /row-level security/);
  assert.equal((await as(REP, `update public.team_members set role = 'admin' where email = '${REP}' returning id`)).length, 0);

  await rejects(as(ADMIN, `update public.team_members set role = 'member' where email = '${ADMIN}'`), /at least one active admin/);
  await rejects(as(ADMIN, `update public.team_members set active = false where email = '${ADMIN}'`), /at least one active admin/);
  await rejects(as(ADMIN, `delete from public.team_members where email = '${ADMIN}'`), /at least one active admin/);

  // A deactivated member loses access at once.
  await as(ADMIN, `insert into public.team_members (name, email) values ('Temp', 'temp@gymbro.test')`);
  assert.ok((await as('temp@gymbro.test', 'select id from public.leads')).length > 0);
  await as(ADMIN, `update public.team_members set active = false where email = 'temp@gymbro.test'`);
  assert.deepEqual(await as('temp@gymbro.test', 'select id from public.leads'), []);
});

test('first contact, stage, owner and demo changes go on the timeline, signed by the member', async () => {
  const [{ id }] = await as(ADMIN, `select id from public.leads where company = 'Iron Den'`);
  const [{ id: raj }] = await as(ADMIN, `select id from public.team_members where email = '${REP}'`);

  await as(REP, `insert into public.lead_activities (lead_id, type, description, outcome) values ($1, 'Call', 'Spoke to Arjun', 'Interested')`, [id]);
  let [lead] = await as(REP, 'select status, last_contacted_at from public.leads where id = $1', [id]);
  assert.equal(lead.status, 'Contacted'); assert.ok(lead.last_contacted_at);

  // Can't sign an entry as someone else.
  const [{ id: boss }] = await as(ADMIN, `select id from public.team_members where email = '${ADMIN}'`);
  await rejects(as(REP, `insert into public.lead_activities (lead_id, member_id, type, description) values ($1, $2, 'Note', 'fake')`, [id, boss]), /row-level security/);
  // Nor rewrite or delete the timeline.
  assert.equal((await as(REP, `update public.lead_activities set description = 'x' where lead_id = $1 returning id`, [id])).length, 0);
  assert.equal((await as(REP, `delete from public.lead_activities where lead_id = $1 returning id`, [id])).length, 0);

  await as(REP, `update public.leads set status = 'Qualified', assigned_to = $2, demo_at = '2026-12-10T10:30:00Z' where id = $1`, [id, raj]);
  await as(REP, `update public.leads set status = 'Lost', lost_reason = 'Too expensive' where id = $1`, [id]);
  [lead] = await as(REP, 'select status, next_follow_up_at from public.leads where id = $1', [id]);
  assert.equal(lead.status, 'Lost'); assert.equal(lead.next_follow_up_at, null);

  const rows = await as(REP, `select a.type, a.description, a.outcome, m.name from public.lead_activities a
    left join public.team_members m on m.id = a.member_id where lead_id = $1 order by a.id`, [id]);
  const said = rows.map((r) => `${r.type}|${r.description}|${r.name ?? 'website'}`);
  assert.deepEqual(said, [
    'Note|Requested a demo on the website.|website',
    'Call|Spoke to Arjun|Raj',
    'StatusChange|New → Contacted|Raj',
    'StatusChange|Contacted → Qualified|Raj',
    'Assignment|Assigned to Raj|Raj',
    'Demo|Demo booked|Raj',
    'StatusChange|Qualified → Lost: Too expensive|Raj',
  ]);
  assert.equal(rows.find((r) => r.type === 'Demo').outcome, '2026-12-10T10:30:00Z');
});

test('onboarding: only for won leads, ticks and reopens are logged, keys are checked', async () => {
  const [{ id }] = await as(ADMIN, `select id from public.leads where company = 'FitZone'`);
  await rejects(as(REP, `update public.leads set onboarding = '{"payment":{"doneAt":"x"}}' where id = $1`, [id]), /Mark the lead as won/);

  await as(REP, `update public.leads set status = 'Converted' where id = $1`, [id]);
  let [lead] = await as(REP, 'select onboarding_started_at from public.leads where id = $1', [id]);
  assert.ok(lead.onboarding_started_at);

  await as(REP, `update public.leads set onboarding = '{"payment":{"doneAt":"2026-12-04T10:00:00Z"},"plans":{"doneAt":"2026-12-04T10:00:00Z"}}' where id = $1`, [id]);
  await as(REP, `update public.leads set onboarding = onboarding - 'plans' where id = $1`, [id]);
  await rejects(as(REP, `update public.leads set onboarding = '{"Bad Key!":{}}' where id = $1`, [id]), /Unknown onboarding step/);
  const log = (await as(REP, `select description from public.lead_activities where lead_id = $1 and type = 'Onboarding' order by id`, [id])).map((r) => r.description);
  assert.deepEqual(log.sort(), ['Onboarding: payment done', 'Onboarding: plans done', 'Onboarding: plans reopened'].sort());
});

test('members cannot delete leads; admins can', async () => {
  const [{ id }] = await as(ADMIN, `select id from public.leads where company = 'Other gym'`);
  assert.equal((await as(REP, 'delete from public.leads where id = $1 returning id', [id])).length, 0);
  assert.equal((await as(ADMIN, 'delete from public.leads where id = $1 returning id', [id])).length, 1);
});

test('dashboard numbers for the team', async () => {
  const [{ s }] = await as(REP, 'select public.desk_summary(330) as s');
  assert.equal(s.byStatus.Lost, 1); assert.equal(s.byStatus.Converted, 1);
  assert.equal(s.winRate, 50);
  assert.ok(s.uncontacted >= 1);
  assert.ok(Number.isInteger(s.medianFirstResponseMinutes));
});

test('outreach: starter templates, team-only access, duplicates, send log and opt-outs', async () => {
  const templates = await as(REP, 'select title, poster_url from public.message_templates order by sort');
  assert.equal(templates.length, 5);
  assert.equal(templates[0].title, 'Introduction');
  assert.match(templates[0].poster_url, /^https:\/\//);
  assert.deepEqual(await as('anon', 'select id from public.message_templates'), []);
  assert.deepEqual(await as(STRANGER, 'select id from public.outreach_contacts'), []);
  await rejects(as(REP, `insert into public.message_templates (title, body, poster_url) values ('x', 'y', 'javascript:alert(1)')`), /check constraint/);

  const [{ id: tpl }] = await as(REP, `insert into public.message_templates (title, body) values ('Diwali offer', 'Hi {name}!') returning id`);
  const [{ id: c1 }] = await as(REP, `insert into public.outreach_contacts (name, gym, phone, city) values ('Ravi', 'Titan Gym', '+91 98470 11111', 'Kochi') returning id`);
  await rejects(as(REP, `insert into public.outreach_contacts (name, phone) values ('Dup', '9847011111')`), /duplicate key/);
  await rejects(as(REP, `insert into public.outreach_contacts (name, phone) values ('Bad', '123')`), /check constraint/);

  await as(REP, 'insert into public.outreach_messages (contact_id, template_id, body) values ($1, $2, $3)', [c1, tpl, 'Hi Ravi!']);
  const [contact] = await as(REP, 'select status, last_messaged_at from public.outreach_contacts where id = $1', [c1]);
  assert.equal(contact.status, 'Messaged'); assert.ok(contact.last_messaged_at);
  const [log] = await as(REP, `select m.body, t.name from public.outreach_messages m join public.team_members t on t.id = m.member_id where contact_id = $1`, [c1]);
  assert.deepEqual(log, { body: 'Hi Ravi!', name: 'Raj' });

  // Opted out: can't be messaged; the log can't be rewritten; members can't delete contacts.
  await as(REP, `update public.outreach_contacts set status = 'Do not contact' where id = $1`, [c1]);
  await rejects(as(REP, 'insert into public.outreach_messages (contact_id, body) values ($1, $2)', [c1, 'again']), /asked not to be contacted/);
  assert.equal((await as(REP, `update public.outreach_messages set body = 'x' returning id`)).length, 0);
  assert.equal((await as(REP, 'delete from public.outreach_contacts where id = $1 returning id', [c1])).length, 0);
  assert.equal((await as(ADMIN, 'delete from public.outreach_contacts where id = $1 returning id', [c1])).length, 1);
});

test('posters bucket: public to view, only the team can upload', async () => {
  const [bucket] = (await db.query(`select public from storage.buckets where id = 'posters'`)).rows;
  assert.equal(bucket.public, true);
  await rejects(as('anon', `insert into storage.objects (bucket_id, name) values ('posters', 'x.png')`), /row-level security/);
  await rejects(as(STRANGER, `insert into storage.objects (bucket_id, name) values ('posters', 'x.png')`), /row-level security/);
  await as(REP, `insert into storage.objects (bucket_id, name) values ('posters', 'diwali.png')`);
  await rejects(as(REP, `insert into storage.objects (bucket_id, name) values ('other', 'x.png')`), /row-level security/);
});

// ── Desk without sign-in (002_desk_key.sql) ──
const desk = (sql, params = [], user = null, key = DESK_KEY) =>
  as('anon', sql, params, { 'x-desk-key': key, ...(user ? { 'x-desk-user': user } : {}) });

test('desk key: the desk gets team access; the website (no key) and wrong keys still get nothing', async () => {
  assert.equal(DESK_KEY.length, 64);
  assert.ok((await desk('select id from public.leads')).length > 0);
  assert.ok((await desk('select id from public.message_templates')).length > 0);
  assert.deepEqual(await as('anon', 'select id from public.leads'), []);
  assert.deepEqual(await desk('select id from public.leads', [], null, 'x'.repeat(64)), []);
  assert.deepEqual(await desk('select id from public.leads', [], null, DESK_KEY.slice(0, 20)), []);
  await rejects(as('anon', 'select public.new_desk_key()'), /permission denied/);
  await rejects(desk('select * from public.desk_secrets'), /permission denied/);
  const [{ s }] = await desk('select public.desk_summary(330) as s');
  assert.ok(s.byStatus);
});

test('desk key: the picked member signs entries and their role decides admin actions', async () => {
  const [{ id: boss }] = await as(ADMIN, `select id from public.team_members where email = '${ADMIN}'`);
  const [{ id: raj }] = await as(ADMIN, `select id from public.team_members where email = '${REP}'`);
  const [{ id: lead }] = await desk(`insert into public.leads (company, phone) values ('Desk Gym', '9000000888') returning id`, [], raj);

  await desk(`insert into public.lead_activities (lead_id, type, description) values ($1, 'Note', 'via desk')`, [lead], raj);
  const [entry] = await desk(`select m.name from public.lead_activities a join public.team_members m on m.id = a.member_id where a.description = 'via desk'`);
  assert.equal(entry.name, 'Raj');
  await rejects(desk(`insert into public.lead_activities (lead_id, member_id, type, description) values ($1, $2, 'Note', 'fake')`, [lead, boss], raj), /row-level security/);
  // Nobody picked: allowed, unsigned.
  await desk(`insert into public.lead_activities (lead_id, type, description) values ($1, 'Note', 'anonymous desk')`, [lead]);

  assert.deepEqual((await desk('select name, role from public.whoami()', [], raj))[0], { name: 'Raj', role: 'member' });
  await rejects(desk(`insert into public.team_members (name, email) values ('New', 'new@gymbro.test')`, [], raj), /row-level security/);
  await desk(`insert into public.team_members (name, email) values ('New', 'new@gymbro.test')`, [], boss);
  assert.equal((await desk('delete from public.leads where id = $1 returning id', [lead], raj)).length, 0);
  assert.equal((await desk('delete from public.leads where id = $1 returning id', [lead], boss)).length, 1);
  // A picked id needs the key: the header alone does nothing.
  assert.deepEqual(await as('anon', 'select id from public.leads', [], { 'x-desk-user': boss }), []);
});

test('desk key: replacing it locks out the old one', async () => {
  const old = DESK_KEY;
  DESK_KEY = (await db.query('select public.new_desk_key() as k')).rows[0].k;
  assert.notEqual(DESK_KEY, old);
  assert.deepEqual(await desk('select id from public.leads', [], null, old), []);
  assert.ok((await desk('select id from public.leads')).length > 0);
});

