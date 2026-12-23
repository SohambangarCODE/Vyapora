-- New Supabase projects no longer grant table access to `anon` / `authenticated` automatically.
-- Grant exactly what the app uses. RLS policies (20261223000002_rls.sql) still decide which rows
-- each signed-in user sees; signed-out visitors (`anon`) get no table access at all.
-- Every future table needs its own `grant select` (and column-level `grant update`) here.

grant usage on schema public to authenticated;

grant select on
  public.plans,
  public.modules,
  public.business_type_templates,
  public.profiles,
  public.organizations,
  public.businesses,
  public.memberships,
  public.business_modules,
  public.audit_log
to authenticated;

-- Older projects and the local stack still hand out these by default; none is needed by the app.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Policy helpers: callable by signed-in users (policies run as them), never by signed-out visitors.
revoke execute on function public.has_role(uuid, public.member_role[]) from public, anon;
revoke execute on function public.module_enabled(uuid, text) from public, anon;
revoke execute on function public.manages_member(uuid) from public, anon;
grant execute on function public.has_role(uuid, public.member_role[]) to authenticated;
grant execute on function public.module_enabled(uuid, text) to authenticated;
grant execute on function public.manages_member(uuid) to authenticated;
grant execute on function public.plan_rank(public.plan_key) to authenticated;
