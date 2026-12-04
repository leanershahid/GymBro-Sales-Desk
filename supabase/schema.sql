-- GymBro Sales Desk database (Supabase). Run once in the new project's SQL Editor, then add the
-- first admin (see the end of this file). Safe to re-run only on an empty project.
--
-- Who can do what (enforced here by row-level security — the browser talks to the database directly):
--   • anon (the public website): only `submit_demo_request(...)`. It can't read or change any table.
--   • a signed-in user whose email is an ACTIVE row in team_members: read/write leads and their timeline.
--   • team admins: also add, edit and deactivate team members.
--   • anyone else who signs in: nothing (they're not on the team).

-- ─── Team ────────────────────────────────────────────────────────────────────────────────────────
create table public.team_members (
  id          uuid primary key default gen_random_uuid(),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  name        text not null check (length(btrim(name)) between 1 and 100),
  role        text not null default 'member' check (role in ('admin', 'member')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index team_members_email_key on public.team_members (lower(email));

-- The team member behind the current request (null for the website and for non-members).
create function public.current_member_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.team_members
  where active and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create function public.is_team_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.current_member_id() is not null
$$;

create function public.is_team_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_members
    where active and role = 'admin' and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;

-- The signed-in person's team row (the desk calls this right after sign-in).
create function public.whoami() returns public.team_members
language sql stable security definer set search_path = public as $$
  select * from public.team_members where id = public.current_member_id()
$$;

-- Never leave the team without an active admin.
create function public.keep_an_admin() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (
    select 1 from public.team_members
    where active and role = 'admin' and id <> coalesce(old.id, '00000000-0000-0000-0000-000000000000')
  ) and (tg_op = 'DELETE' or not new.active or new.role <> 'admin') then
    raise exception 'The team needs at least one active admin.';
  end if;
  return coalesce(new, old);
end $$;
create trigger team_members_keep_admin
  before update or delete on public.team_members
  for each row when (old.role = 'admin' and old.active)
  execute function public.keep_an_admin();

-- ─── Leads ───────────────────────────────────────────────────────────────────────────────────────
create table public.leads (
  id                    bigint generated always as identity primary key,
  first_name            text check (length(first_name) <= 100),
  last_name             text check (length(last_name) <= 100),
  email                 text check (length(email) <= 200),
  phone                 text check (length(phone) <= 30),
  company               text check (length(company) <= 150),
  company_size          text check (length(company_size) <= 50),
  source                text check (length(source) <= 150),
  notes                 text check (length(notes) <= 2000),
  status                text not null default 'New'
                        check (status in ('New', 'Contacted', 'Qualified', 'Proposal', 'Negotiation', 'Converted', 'Lost')),
  assigned_to           uuid references public.team_members (id) on delete set null,
  next_follow_up_at     timestamptz,
  demo_at               timestamptz,
  lost_reason           text check (length(lost_reason) <= 300),
  last_contacted_at     timestamptz,
  -- Client onboarding (after the lead is won): { "stepKey": { "doneAt": ISO, "by": member uuid } }
  onboarding            jsonb not null default '{}'::jsonb check (jsonb_typeof(onboarding) = 'object'),
  onboarding_started_at timestamptz,
  go_live_target        timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index leads_status_idx on public.leads (status);
create index leads_follow_up_idx on public.leads (next_follow_up_at) where status not in ('Converted', 'Lost');
create index leads_created_idx on public.leads (created_at desc);

create table public.lead_activities (
  id           bigint generated always as identity primary key,
  lead_id      bigint not null references public.leads (id) on delete cascade,
  -- Who did it; filled in from the signed-in member (null = the website / the system).
  member_id    uuid references public.team_members (id) on delete set null default public.current_member_id(),
  type         text not null check (type in ('Call', 'Email', 'Whatsapp', 'Sms', 'Visit', 'Note', 'StatusChange', 'Demo', 'Assignment', 'Onboarding')),
  description  text check (length(description) <= 2000),
  outcome      text check (length(outcome) <= 500),
  created_at   timestamptz not null default now()
);
create index lead_activities_lead_idx on public.lead_activities (lead_id, created_at desc);

-- Before an update: keep updated_at; a closed lead needs no chasing; a won lead starts onboarding;
-- onboarding steps only for won leads, with valid keys.
create function public.leads_before_update() returns trigger
language plpgsql set search_path = public as $$
declare k text;
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    if new.status in ('Converted', 'Lost') then new.next_follow_up_at := null; end if;
    if new.status = 'Converted' then new.onboarding_started_at := coalesce(new.onboarding_started_at, now()); end if;
  end if;
  if new.onboarding is distinct from old.onboarding then
    if new.status <> 'Converted' then raise exception 'Mark the lead as won before onboarding it.'; end if;
    for k in select jsonb_object_keys(new.onboarding) loop
      if k !~ '^[a-z][a-z0-9-]{1,39}$' then raise exception 'Unknown onboarding step.'; end if;
    end loop;
    if (select count(*) from jsonb_object_keys(new.onboarding)) > 40 then raise exception 'Too many onboarding steps.'; end if;
  end if;
  return new;
end $$;
create trigger leads_before_update before update on public.leads
  for each row execute function public.leads_before_update();

-- After an update: write stage, owner, demo and onboarding changes to the timeline.
create function public.leads_log_changes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.current_member_id();
  text_ text;
  k text;
begin
  if new.status is distinct from old.status then
    text_ := old.status || ' → ' || new.status;
    if new.status = 'Lost' and new.lost_reason is not null then text_ := text_ || ': ' || new.lost_reason; end if;
    insert into lead_activities (lead_id, member_id, type, description) values (new.id, me, 'StatusChange', text_);
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into lead_activities (lead_id, member_id, type, description)
    values (new.id, me, 'Assignment', coalesce('Assigned to ' || (select name from team_members where id = new.assigned_to), 'Unassigned'));
  end if;
  if new.demo_at is distinct from old.demo_at then
    insert into lead_activities (lead_id, member_id, type, description, outcome)
    values (new.id, me, 'Demo',
      case when new.demo_at is null then 'Demo cancelled' when old.demo_at is null then 'Demo booked' else 'Demo moved' end,
      to_char(new.demo_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  end if;
  if new.onboarding is distinct from old.onboarding then
    for k in select jsonb_object_keys(new.onboarding) except select jsonb_object_keys(old.onboarding) loop
      insert into lead_activities (lead_id, member_id, type, description) values (new.id, me, 'Onboarding', 'Onboarding: ' || k || ' done');
    end loop;
    for k in select jsonb_object_keys(old.onboarding) except select jsonb_object_keys(new.onboarding) loop
      insert into lead_activities (lead_id, member_id, type, description) values (new.id, me, 'Onboarding', 'Onboarding: ' || k || ' reopened');
    end loop;
  end if;
  return null;
end $$;
create trigger leads_log_changes after update on public.leads
  for each row execute function public.leads_log_changes();

-- Reaching the person counts as contact: the first one moves a new lead to Contacted.
create function public.activity_counts_as_contact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.type in ('Call', 'Email', 'Whatsapp', 'Sms', 'Visit', 'Demo') then
    update leads set last_contacted_at = new.created_at,
                     status = case when status = 'New' then 'Contacted' else status end
    where id = new.lead_id;
  end if;
  return null;
end $$;
create trigger lead_activities_contact after insert on public.lead_activities
  for each row execute function public.activity_counts_as_contact();

-- ─── Website demo requests (the only thing the public can do) ─────────────────────────────────────
create table public.demo_request_throttle (
  ip  text not null,
  at  timestamptz not null default now()
);
create index demo_request_throttle_idx on public.demo_request_throttle (ip, at);

create function public.submit_demo_request(
  p_name text, p_gym text, p_phone text,
  p_members text default null, p_campaign text default null, p_website text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_ip text;
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  tail text;
  first_ text; last_ text;
  existing bigint;
  new_id bigint;
begin
  -- Bots fill the hidden field: answer as if it worked, store nothing.
  if coalesce(p_website, '') <> '' then return json_build_object('received', true); end if;

  p_name := btrim(coalesce(p_name, '')); p_gym := btrim(coalesce(p_gym, '')); p_phone := btrim(coalesce(p_phone, ''));
  if length(p_name) not between 1 and 100 then raise exception 'Please enter your name.'; end if;
  if length(p_gym) not between 1 and 150 then raise exception 'Please enter your gym''s name.'; end if;
  if length(p_phone) > 30 or length(digits) not between 8 and 15 then raise exception 'Please enter a valid phone number.'; end if;
  p_members := nullif(left(btrim(coalesce(p_members, '')), 50), '');
  p_campaign := nullif(left(btrim(coalesce(p_campaign, '')), 100), '');

  -- At most 5 requests per 10 minutes from one network.
  v_ip := btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1));
  if v_ip <> '' then
    delete from demo_request_throttle where at < now() - interval '1 day';
    if (select count(*) from demo_request_throttle where demo_request_throttle.ip = v_ip and at > now() - interval '10 minutes') >= 5 then
      raise exception 'Too many requests from this network. Please try again in a few minutes.';
    end if;
    insert into demo_request_throttle (ip) values (v_ip);
  end if;

  -- The same person sending the form twice in a day: one lead, with the repeat on its timeline.
  tail := right(digits, 10);
  select id into existing from leads
  where created_at > now() - interval '1 day' and status not in ('Converted', 'Lost')
    and right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = tail
  order by created_at desc limit 1;
  if existing is not null then
    insert into lead_activities (lead_id, member_id, type, description) values (existing, null, 'Note', 'Sent the demo form again.');
    return json_build_object('received', true);
  end if;

  first_ := split_part(p_name, ' ', 1);
  last_ := nullif(btrim(substr(p_name, length(first_) + 1)), '');
  insert into leads (first_name, last_name, phone, company, company_size, source, status, next_follow_up_at)
  values (first_, last_, p_phone, p_gym, p_members,
          case when p_campaign is null then 'Website demo' else 'Website demo · ' || p_campaign end,
          'New', now())  -- speed to lead: due straight away
  returning id into new_id;
  insert into lead_activities (lead_id, member_id, type, description) values (new_id, null, 'Note', 'Requested a demo on the website.');
  return json_build_object('received', true);
end $$;

-- ─── Dashboard numbers (for team members) ─────────────────────────────────────────────────────────
create function public.desk_summary(p_tz_offset_minutes int default 0) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  now_ timestamptz := now();
  offset_ interval := make_interval(mins => greatest(-840, least(840, coalesce(p_tz_offset_minutes, 0))));
  day_end timestamptz;
  won int; lost int;
  result json;
begin
  if not public.is_team_member() then raise exception 'Not on the team.'; end if;
  day_end := (date_trunc('day', (now_ at time zone 'UTC') + offset_) + interval '1 day' - offset_) at time zone 'UTC';
  select count(*) filter (where status = 'Converted'), count(*) filter (where status = 'Lost') into won, lost from leads;
  select json_build_object(
    'byStatus', (select json_object_agg(s, (select count(*) from leads where status = s))
                 from unnest(array['New','Contacted','Qualified','Proposal','Negotiation','Converted','Lost']) s),
    'overdue', (select count(*) from leads where status not in ('Converted','Lost') and next_follow_up_at < now_),
    'dueToday', (select count(*) from leads where status not in ('Converted','Lost') and next_follow_up_at >= now_ and next_follow_up_at < day_end),
    'uncontacted', (select count(*) from leads where status = 'New' and last_contacted_at is null),
    'upcomingDemos', (select count(*) from leads where status not in ('Converted','Lost') and demo_at >= now_),
    'newLast30Days', (select count(*) from leads where created_at >= now_ - interval '30 days'),
    'winRate', case when won + lost > 0 then round(won * 100.0 / (won + lost), 1) end,
    'medianFirstResponseMinutes', (
      select round(percentile_disc(0.5) within group (order by mins))::int from (
        select greatest(0, extract(epoch from (min(a.created_at) - l.created_at)) / 60) as mins
        from leads l join lead_activities a on a.lead_id = l.id
        where l.created_at >= now_ - interval '90 days' and a.type in ('Call','Email','Whatsapp','Sms','Visit','Demo')
        group by l.id, l.created_at) x)
  ) into result;
  return result;
end $$;

-- ─── WhatsApp outreach to gym owners ─────────────────────────────────────────────────────────────
-- Messages are sent from the team's own WhatsApp (the desk opens each chat with the text ready); the
-- database keeps the templates, the contact list and a log of who was messaged with what.

create table public.message_templates (
  id          bigint generated always as identity primary key,
  title       text not null check (length(btrim(title)) between 1 and 80),
  body        text not null check (length(btrim(body)) between 1 and 2000),
  -- A poster: a public image URL (the desk's poster uploads, or any https link).
  poster_url  text check (poster_url is null or (poster_url ~ '^https://' and length(poster_url) <= 500)),
  sort        int not null default 100,
  created_by  uuid references public.team_members (id) on delete set null default public.current_member_id(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.outreach_contacts (
  id                bigint generated always as identity primary key,
  name              text check (length(name) <= 100),
  gym               text check (length(gym) <= 150),
  phone             text not null check (length(phone) <= 30 and length(regexp_replace(phone, '\D', '', 'g')) between 8 and 15),
  city              text check (length(city) <= 100),
  status            text not null default 'New'
                    check (status in ('New', 'Messaged', 'Replied', 'Interested', 'Not interested', 'Do not contact')),
  notes             text check (length(notes) <= 1000),
  lead_id           bigint references public.leads (id) on delete set null,
  last_messaged_at  timestamptz,
  created_at        timestamptz not null default now()
);
-- One contact per phone number (compared on the last 10 digits, so +91 / spaces don't matter).
create unique index outreach_contacts_phone_key on public.outreach_contacts (right(regexp_replace(phone, '\D', '', 'g'), 10));
create index outreach_contacts_status_idx on public.outreach_contacts (status);

create table public.outreach_messages (
  id           bigint generated always as identity primary key,
  contact_id   bigint not null references public.outreach_contacts (id) on delete cascade,
  template_id  bigint references public.message_templates (id) on delete set null,
  member_id    uuid references public.team_members (id) on delete set null default public.current_member_id(),
  body         text check (length(body) <= 2600),
  sent_at      timestamptz not null default now()
);
create index outreach_messages_contact_idx on public.outreach_messages (contact_id, sent_at desc);

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger message_templates_touch before update on public.message_templates
  for each row execute function public.touch_updated_at();

-- Logging a send marks the contact as messaged (unless they already replied or opted out).
create function public.outreach_message_sent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update outreach_contacts
  set last_messaged_at = new.sent_at,
      status = case when status = 'New' then 'Messaged' else status end
  where id = new.contact_id;
  return null;
end $$;
create trigger outreach_messages_sent after insert on public.outreach_messages
  for each row execute function public.outreach_message_sent();

-- Never message someone who asked not to be contacted.
create function public.outreach_respect_opt_out() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select status from outreach_contacts where id = new.contact_id) = 'Do not contact' then
    raise exception 'This person asked not to be contacted.';
  end if;
  return new;
end $$;
create trigger outreach_messages_opt_out before insert on public.outreach_messages
  for each row execute function public.outreach_respect_opt_out();

-- Starter messages ({name}, {gym}, {me} are filled in when sending). Edit or replace them in the desk.
insert into public.message_templates (title, body, poster_url, sort, created_by) values
('Introduction',
 E'Hi {name} 👋 This is {me} from GymBro.\n\nGymBro is an all-in-one app for gyms like {gym}: memberships and renewals, online payments (UPI/cards), face & QR check-in, class booking, trainer workout plans and a member app.\n\nCan I show you a free 20-minute demo this week?\n\n(Reply STOP if you\'d rather not hear from us.)',
 'https://gym-bro-explore.vercel.app/assets/plan-feed-4x5.png', 10, null),
('Free demo offer',
 E'Hi {name}, quick one from GymBro 💪\n\nWe\'re offering gym owners a free walkthrough of GymBro, set up with {gym}\'s own plans and classes, so you can see exactly how it would run.\n\nWhat day suits you for 20 minutes?\n\n(Reply STOP to opt out.)',
 'https://gym-bro-explore.vercel.app/assets/coach-feed-4x5.png', 20, null),
('Renewals & payments',
 E'Hi {name}, do members at {gym} ever forget to renew?\n\nGymBro sends renewal reminders automatically and lets members pay online by UPI or card, so you collect on time without chasing anyone.\n\nWant to see how it works? Reply YES and I\'ll set up a short demo.\n\n(Reply STOP to opt out.)',
 null, 30, null),
('Check-in & member app',
 E'Hi {name}! With GymBro, members at {gym} check in with their face or a QR code, book classes and follow their trainer\'s workout plan in their own app 📱\n\nYou see who came in, who\'s due and what\'s paid, all in one place.\n\nFree demo? Reply YES.\n\n(Reply STOP to opt out.)',
 'https://gym-bro-explore.vercel.app/assets/log-feed-4x5.png', 40, null),
('Follow-up',
 E'Hi {name}, just following up on my message about GymBro for {gym}. Would a quick demo be useful, or is now not a good time?\n\n(Reply STOP to opt out.)',
 null, 50, null);

-- ─── Row-level security ──────────────────────────────────────────────────────────────────────────
alter table public.team_members enable row level security;
alter table public.leads enable row level security;
alter table public.lead_activities enable row level security;
alter table public.demo_request_throttle enable row level security;  -- no policies: nobody reads it directly

create policy "team reads team" on public.team_members for select to authenticated using (public.is_team_member());
create policy "admins add members" on public.team_members for insert to authenticated with check (public.is_team_admin());
create policy "admins edit members" on public.team_members for update to authenticated using (public.is_team_admin()) with check (public.is_team_admin());
create policy "admins remove members" on public.team_members for delete to authenticated using (public.is_team_admin());

create policy "team reads leads" on public.leads for select to authenticated using (public.is_team_member());
create policy "team adds leads" on public.leads for insert to authenticated with check (public.is_team_member());
create policy "team edits leads" on public.leads for update to authenticated using (public.is_team_member()) with check (public.is_team_member());
create policy "admins delete leads" on public.leads for delete to authenticated using (public.is_team_admin());

-- The timeline is append-only, and an entry is always signed by whoever adds it.
create policy "team reads timeline" on public.lead_activities for select to authenticated using (public.is_team_member());
create policy "team adds to timeline" on public.lead_activities for insert to authenticated
  with check (public.is_team_member() and member_id is not distinct from public.current_member_id());

alter table public.message_templates enable row level security;
alter table public.outreach_contacts enable row level security;
alter table public.outreach_messages enable row level security;

create policy "team reads templates" on public.message_templates for select to authenticated using (public.is_team_member());
create policy "team adds templates" on public.message_templates for insert to authenticated with check (public.is_team_member());
create policy "team edits templates" on public.message_templates for update to authenticated using (public.is_team_member()) with check (public.is_team_member());
create policy "team deletes templates" on public.message_templates for delete to authenticated using (public.is_team_member());

create policy "team reads contacts" on public.outreach_contacts for select to authenticated using (public.is_team_member());
create policy "team adds contacts" on public.outreach_contacts for insert to authenticated with check (public.is_team_member());
create policy "team edits contacts" on public.outreach_contacts for update to authenticated using (public.is_team_member()) with check (public.is_team_member());
create policy "admins delete contacts" on public.outreach_contacts for delete to authenticated using (public.is_team_admin());

-- The send log is append-only and signed, like the lead timeline.
create policy "team reads send log" on public.outreach_messages for select to authenticated using (public.is_team_member());
create policy "team logs sends" on public.outreach_messages for insert to authenticated
  with check (public.is_team_member() and member_id is not distinct from public.current_member_id());

-- Posters: Supabase's storage tables can only be changed from its dashboard, not this editor.
-- See the README ("Poster uploads"): a public bucket named "posters" with team-only upload rules.
-- Without it, posters still work by pasting an image link.

-- Functions: the website (anon) may only submit a demo request.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.submit_demo_request(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.whoami(), public.desk_summary(int), public.current_member_id(),
  public.is_team_member(), public.is_team_admin() to authenticated;
revoke all on public.demo_request_throttle from anon, authenticated;

-- Table access. Newer Supabase projects don't grant this automatically; row-level security above
-- still decides which rows each request can see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.team_members, public.leads, public.lead_activities,
  public.message_templates, public.outreach_contacts, public.outreach_messages
to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- ─── First admin ─────────────────────────────────────────────────────────────────────────────────
-- Replace the name and email, then run this line. That person signs in to the desk with an
-- emailed link and can add everyone else from the desk's Team page.
-- insert into public.team_members (name, email, role) values ('Your Name', 'you@example.com', 'admin');
