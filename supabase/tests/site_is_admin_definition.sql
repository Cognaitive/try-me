-- Safe on linked production: definition-only checks (no inserts, no passwords).
--   supabase-cog db query --linked -f supabase/tests/site_is_admin_definition.sql
--
-- CHECK: never wrap site_is_admin ↔ require_admin (or screening.is_admin ↔ screening.require_admin).
-- That recursion class locks out every allow-listed admin.

do $$
declare
  admin_def text := pg_get_functiondef('public.site_is_admin()'::regprocedure);
  req_def text := pg_get_functiondef('site.require_admin()'::regprocedure);
  scr_admin text := pg_get_functiondef('screening.is_admin()'::regprocedure);
  scr_req text := pg_get_functiondef('screening.require_admin()'::regprocedure);
begin
  assert admin_def is not null, 'site_is_admin missing';
  assert req_def is not null, 'site.require_admin missing';
  assert admin_def !~* 'require_admin',
    'FAIL: public.site_is_admin() body must not call require_admin (recursion lockout class)';
  assert req_def ~* 'site_is_admin',
    'FAIL: site.require_admin() should call public.site_is_admin()';
  assert scr_admin !~* 'require_admin',
    'FAIL: screening.is_admin() must not call require_admin';
  assert scr_req ~* 'is_admin',
    'FAIL: screening.require_admin() should call screening.is_admin()';
  raise notice 'PASS: site_is_admin / screening.is_admin definition checks';
end $$;
