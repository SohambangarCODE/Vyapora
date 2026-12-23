-- Phase 1: invite codes, joining a business, member roles. Spec §8.1.
-- Codes: 6 characters without look-alikes (no I, L, O, 0, 1), 7-day expiry, single use.

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  code text not null check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  role public.member_role not null default 'staff' check (role in ('manager', 'staff')),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index invites_open_code_idx on public.invites (code) where used_at is null;
create index invites_staff_idx on public.invites (staff_id);

-- Failed code attempts, for throttling guessers. Never readable by clients.
create table public.invite_attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index invite_attempts_user_idx on public.invite_attempts (user_id, attempted_at desc);

-- ---------------------------------------------------------------- helpers

create function public.random_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := decode(md5(gen_random_uuid()::text), 'hex');
  v_code text := '';
begin
  for i in 0..5 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 31) + 1, 1);
  end loop;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------- RPCs

create function public.create_invite(p_staff_id uuid, p_role public.member_role default 'staff') returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
  v_code text;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_staff.business_id, '{owner}', 'staff');
  if not v_staff.active or p_role not in ('manager', 'staff') then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if v_staff.user_id is not null then
    raise exception 'STAFF_ALREADY_JOINED' using errcode = 'P0001';
  end if;
  delete from public.invites where staff_id = p_staff_id and used_at is null;
  loop
    v_code := public.random_invite_code();
    begin
      insert into public.invites (business_id, staff_id, code, role, created_by)
      values (v_staff.business_id, p_staff_id, v_code, p_role, auth.uid());
      exit;
    exception when unique_violation then
      -- another open invite already has this code; draw again
    end;
  end loop;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_staff.business_id, auth.uid(), 'invite.created', 'staff', p_staff_id, jsonb_build_object('role', p_role));
  return v_code;
end;
$$;

-- Returns the joined business id, or null for an unknown, expired or used code.
create function public.accept_invite(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_invite public.invites%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if (select count(*) from public.invite_attempts
      where user_id = v_uid and attempted_at > now() - interval '1 hour') >= 10 then
    raise exception 'INVITE_TOO_MANY_ATTEMPTS' using errcode = 'P0001';
  end if;

  select * into v_invite from public.invites
  where code = v_code and used_at is null and expires_at > now()
  for update;
  if v_invite.id is null then
    -- Returning (not raising) keeps this attempt recorded.
    insert into public.invite_attempts (user_id) values (v_uid);
    return null;
  end if;

  if exists (select 1 from public.memberships
             where business_id = v_invite.business_id and user_id = v_uid and status = 'active') then
    raise exception 'ALREADY_MEMBER' using errcode = 'P0001';
  end if;

  insert into public.memberships (business_id, user_id, role, status, staff_id)
  values (v_invite.business_id, v_uid, v_invite.role, 'active', v_invite.staff_id)
  on conflict (business_id, user_id) do update
    set role = excluded.role, status = 'active', staff_id = excluded.staff_id;
  update public.staff set user_id = v_uid where id = v_invite.staff_id;
  update public.invites set used_at = now(), used_by = v_uid where id = v_invite.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_invite.business_id, v_uid, 'invite.accepted', 'staff', v_invite.staff_id, jsonb_build_object('role', v_invite.role));
  return v_invite.business_id;
end;
$$;

create function public.set_member_role(p_membership_id uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_member public.memberships%rowtype;
begin
  select * into v_member from public.memberships where id = p_membership_id;
  if v_member.id is null or not public.has_role(v_member.business_id, '{owner}')
     or v_member.role = 'owner' or p_role not in ('manager', 'staff') then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  update public.memberships set role = p_role where id = p_membership_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_member.business_id, auth.uid(), 'member.role_changed', 'membership', p_membership_id,
          jsonb_build_object('role', v_member.role), jsonb_build_object('role', p_role));
end;
$$;

-- Deactivation now also deletes the staff member's unused invite.
create or replace function public.set_staff_active(p_staff_id uuid, p_active boolean, p_left_on date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_staff.business_id, '{owner}', 'staff');
  if p_active = v_staff.active then
    return;
  end if;
  if p_active then
    perform public.assert_staff_capacity(v_staff.business_id);
    if v_staff.user_id is not null and exists (
      select 1 from public.staff s
      where s.business_id = v_staff.business_id and s.user_id = v_staff.user_id and s.active and s.id <> p_staff_id
    ) then
      -- They already came back under another staff record: free this one for a fresh invite.
      update public.staff set active = true, left_on = null, user_id = null where id = p_staff_id;
    else
      update public.staff set active = true, left_on = null where id = p_staff_id;
      -- Give a worker who had joined their access back.
      if v_staff.user_id is not null then
        update public.memberships set status = 'active', staff_id = p_staff_id
        where business_id = v_staff.business_id and user_id = v_staff.user_id and role <> 'owner';
      end if;
    end if;
  else
    update public.staff
    set active = false, left_on = coalesce(p_left_on, public.local_today(v_staff.business_id))
    where id = p_staff_id;
    update public.memberships set status = 'removed'
    where business_id = v_staff.business_id and staff_id = p_staff_id and role <> 'owner';
    delete from public.invites where staff_id = p_staff_id and used_at is null;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_staff.business_id, auth.uid(), case when p_active then 'staff.reactivated' else 'staff.deactivated' end,
          'staff', p_staff_id, to_jsonb(v_staff), public.staff_snapshot(p_staff_id));
end;
$$;

-- ---------------------------------------------------------------- RLS and grants

alter table public.invites enable row level security;
alter table public.invite_attempts enable row level security;

-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.invites, public.invite_attempts from anon, authenticated;
grant select on public.invites to authenticated;
create policy invites_read_owner on public.invites for select to authenticated
  using (public.has_role(business_id, '{owner}'));

revoke execute on function public.random_invite_code() from public, anon, authenticated;
revoke execute on function public.create_invite(uuid, public.member_role) from public, anon;
revoke execute on function public.accept_invite(text) from public, anon;
revoke execute on function public.set_member_role(uuid, public.member_role) from public, anon;
grant execute on function public.create_invite(uuid, public.member_role) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.set_member_role(uuid, public.member_role) to authenticated;
