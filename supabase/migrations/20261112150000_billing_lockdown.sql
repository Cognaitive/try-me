-- 2026-11-12
-- Billing tables (public.billing_*) were created outside this repo's migrations with full table
-- grants to anon and authenticated. RLS is on and every policy targets authenticated only, so:
-- 1) anon loses all table privileges and EXECUTE on the billing helpers.
-- 2) authenticated keeps only the privileges its RLS policies can use (TRUNCATE, which bypasses
--    RLS, plus REFERENCES and TRIGGER are removed).
-- 3) is_billing_admin() requires a confirmed auth.users email, like site/screening admin checks,
--    instead of trusting the JWT email claim.

-- ---------------------------------------------------------------- 1) anon

revoke all on table
  public.billing_admins, public.billing_clients, public.billing_projects,
  public.billing_plans, public.billing_invoices, public.billing_events
from anon;

revoke execute on function public.is_billing_admin() from public, anon;
revoke execute on function public.billing_current_plan(uuid) from public, anon;
revoke execute on function public.billing_set_updated_at() from public, anon;

-- ---------------------------------------------------------------- 2) authenticated

revoke all on table
  public.billing_admins, public.billing_clients, public.billing_projects,
  public.billing_plans, public.billing_invoices, public.billing_events
from authenticated;

grant select on table public.billing_admins to authenticated;
grant select, insert, update on table public.billing_clients to authenticated;
grant select, insert, update, delete on table
  public.billing_projects, public.billing_plans, public.billing_invoices
to authenticated;
grant select, insert on table public.billing_events to authenticated;

-- ---------------------------------------------------------------- 3) confirmed-email admin check

create or replace function public.is_billing_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u join public.billing_admins a on a.email = lower(u.email)
     where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;
