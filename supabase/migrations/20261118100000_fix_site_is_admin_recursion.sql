-- Fix: 20261117180000_rejection_email.sql replaced public.site_is_admin() with a wrapper that
-- calls site.require_admin(), but require_admin() itself calls site_is_admin(). That recursion
-- hits stack depth, the wrapper's EXCEPTION handler returns false, and every confirmed allow-listed
-- admin appears locked out ("not on the admin allow-list") via site_admin_me / site.require_admin.
-- Restore the direct allow-list check (same shape as the original 20261028120000 definition).
--
-- CHECK: never wrap site_is_admin ↔ require_admin (or screening.is_admin ↔ screening.require_admin).
-- One-way only: require_admin → is_admin. See supabase/tests/site_is_admin.sql.

create or replace function public.site_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join site.admins a on a.email = lower(u.email)
     where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;

revoke all on function public.site_is_admin() from public, anon, authenticated;
grant execute on function public.site_is_admin() to authenticated;
