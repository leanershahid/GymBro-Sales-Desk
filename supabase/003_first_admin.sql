-- Lets the desk add the FIRST admin from the web (run after 002_desk_key.sql, in the SQL Editor).
-- Only works while the team is completely empty, and only with the desk key; after that, admins add
-- people on the desk's Team page.

create function public.add_first_admin(p_name text, p_email text) returns public.team_members
language plpgsql security definer set search_path = public as $$
declare r public.team_members;
begin
  if not (public.desk_key_ok() or public.is_team_member()) then
    raise exception 'Not allowed.';
  end if;
  -- One at a time, so two people can't both become "first".
  lock table public.team_members in share row exclusive mode;
  if exists (select 1 from public.team_members) then
    raise exception 'The team already has members. Ask an admin to add you on the Team page.';
  end if;
  insert into public.team_members (name, email, role)
  values (btrim(coalesce(p_name, '')), lower(btrim(coalesce(p_email, ''))), 'admin')
  returning * into r;
  return r;
end $$;

revoke execute on function public.add_first_admin(text, text) from public;
grant execute on function public.add_first_admin(text, text) to anon, authenticated;
