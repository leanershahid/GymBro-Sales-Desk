-- Sales Desk without sign-in (run after schema.sql, in the SQL Editor).
--
-- The desk sends a long random DESK KEY with every request (header x-desk-key, from the desk's
-- VITE_DESK_KEY). Requests carrying it get team access; the public website never has the key, so its
-- anon key can still only submit demo requests. Who is acting is picked on the desk (header
-- x-desk-user = a team member's id) so the timeline still names people.
--
-- After running this file, create the key (shown once — copy it into Vercel as VITE_DESK_KEY on the
-- Sales Desk project only, then redeploy):
--     select public.new_desk_key();
-- Run it again any time to replace the key; the old one stops working immediately.

create table public.desk_secrets (
  id          int primary key default 1 check (id = 1),
  key_hash    text not null,
  created_at  timestamptz not null default now()
);
alter table public.desk_secrets enable row level security;   -- no policies: nobody reads it
revoke all on public.desk_secrets from anon, authenticated;

-- A request header (PostgREST exposes them lower-cased in request.headers).
create function public.request_header(p_name text) returns text
language sql stable as $$
  select nullif(current_setting('request.headers', true), '')::json ->> lower(p_name)
$$;

-- Does this request carry the current desk key? Only a hash is stored.
create function public.desk_key_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(length(public.request_header('x-desk-key')) >= 32, false)
     and exists (
       select 1 from public.desk_secrets
       where key_hash = encode(sha256(convert_to(public.request_header('x-desk-key'), 'UTF8')), 'hex')
     )
$$;

-- Makes (or replaces) the desk key and returns it once. Only runnable from the SQL Editor.
create function public.new_desk_key() returns text
language plpgsql security definer set search_path = public as $$
declare k text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  insert into public.desk_secrets (id, key_hash)
  values (1, encode(sha256(convert_to(k, 'UTF8')), 'hex'))
  on conflict (id) do update set key_hash = excluded.key_hash, created_at = now();
  return k;
end $$;
revoke execute on function public.new_desk_key() from public, anon, authenticated;

-- The acting team member: a signed-in member, or — with the desk key — the member picked on the desk.
create or replace function public.current_member_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select id from public.team_members
     where active and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))),
    (select id from public.team_members
     where active and public.desk_key_ok() and id::text = coalesce(public.request_header('x-desk-user'), '')))
$$;

-- Team access: a signed-in member, or any request with the desk key.
create or replace function public.is_team_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.current_member_id() is not null or public.desk_key_ok()
$$;

-- Admin rights follow the acting member's role (signed in, or picked on the desk).
create or replace function public.is_team_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members where id = public.current_member_id() and active and role = 'admin')
$$;

-- The policies were written for signed-in users; let desk-key requests (role anon) through them too.
-- Each still checks is_team_member()/is_team_admin(), which the website's requests never pass.
alter policy "team reads team" on public.team_members to anon, authenticated;
alter policy "admins add members" on public.team_members to anon, authenticated;
alter policy "admins edit members" on public.team_members to anon, authenticated;
alter policy "admins remove members" on public.team_members to anon, authenticated;
alter policy "team reads leads" on public.leads to anon, authenticated;
alter policy "team adds leads" on public.leads to anon, authenticated;
alter policy "team edits leads" on public.leads to anon, authenticated;
alter policy "admins delete leads" on public.leads to anon, authenticated;
alter policy "team reads timeline" on public.lead_activities to anon, authenticated;
alter policy "team adds to timeline" on public.lead_activities to anon, authenticated;
alter policy "team reads templates" on public.message_templates to anon, authenticated;
alter policy "team adds templates" on public.message_templates to anon, authenticated;
alter policy "team edits templates" on public.message_templates to anon, authenticated;
alter policy "team deletes templates" on public.message_templates to anon, authenticated;
alter policy "team reads contacts" on public.outreach_contacts to anon, authenticated;
alter policy "team adds contacts" on public.outreach_contacts to anon, authenticated;
alter policy "team edits contacts" on public.outreach_contacts to anon, authenticated;
alter policy "admins delete contacts" on public.outreach_contacts to anon, authenticated;
alter policy "team reads send log" on public.outreach_messages to anon, authenticated;
alter policy "team logs sends" on public.outreach_messages to anon, authenticated;
alter policy "team uploads posters" on storage.objects to anon, authenticated;
alter policy "team replaces posters" on storage.objects to anon, authenticated;
alter policy "team removes posters" on storage.objects to anon, authenticated;

-- anon now needs the helper functions the policies and column defaults call.
grant execute on function public.request_header(text), public.desk_key_ok(), public.current_member_id(),
  public.is_team_member(), public.is_team_admin(), public.whoami(), public.desk_summary(int) to anon, authenticated;
