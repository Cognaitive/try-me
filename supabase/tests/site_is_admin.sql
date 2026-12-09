-- site_is_admin / require_admin recursion + allow-list behaviour.
-- Local only (inserts fake auth.users; rolls back):
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/site_is_admin.sql
-- Definition-only (safe on linked prod, no inserts):
--   supabase-cog db query --linked -f supabase/tests/site_is_admin_definition.sql
--
-- Regression: wrapping site_is_admin() so it calls site.require_admin() (or vice versa) recurses,
-- hits stack depth, and the EXCEPTION handler in the broken wrapper returns false — every
-- confirmed allow-listed admin looks locked out via site_admin_me / site.require_admin.
begin;

-- ---------------------------------------------------------------- definition (no side effects)
do $$
declare
  admin_def text := pg_get_functiondef('public.site_is_admin()'::regprocedure);
  req_def text := pg_get_functiondef('site.require_admin()'::regprocedure);
  scr_admin text := pg_get_functiondef('screening.is_admin()'::regprocedure);
  scr_req text := pg_get_functiondef('screening.require_admin()'::regprocedure);
begin
  assert admin_def is not null, 'site_is_admin missing';
  assert req_def is not null, 'site.require_admin missing';
  -- site_is_admin must NOT call require_admin (direct allow-list check only).
  assert admin_def !~* 'require_admin',
    'FAIL: public.site_is_admin() body must not call require_admin (recursion lockout class)';
  -- require_admin may call site_is_admin (one-way only).
  assert req_def ~* 'site_is_admin',
    'FAIL: site.require_admin() should call public.site_is_admin()';
  assert scr_admin !~* 'require_admin',
    'FAIL: screening.is_admin() must not call require_admin';
  assert scr_req ~* 'is_admin',
    'FAIL: screening.require_admin() should call screening.is_admin()';
end $$;

-- ---------------------------------------------------------------- behavioural (rolled back)
create temp table t (k text primary key, v text);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin.allowlist@example.com', now()),
  ('00000000-0000-4000-8000-0000000000a2', 'normal.user@example.com', now()),
  ('00000000-0000-4000-8000-0000000000a3', 'unconfirmed.admin@example.com', null);

insert into site.admins (email) values ('admin.allowlist@example.com'), ('unconfirmed.admin@example.com')
  on conflict do nothing;
insert into screening.admins (email) values ('admin.allowlist@example.com'), ('unconfirmed.admin@example.com')
  on conflict do nothing;

create function pg_temp.expect_fail(q text, want text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FAIL: expected % from %', want, q;
exception when others then
  if sqlstate <> want and sqlerrm <> want and position(want in sqlerrm) = 0 then
    raise exception 'FAIL: expected %, got % (%) from %', want, sqlerrm, sqlstate, q;
  end if;
end $$;

-- No JWT (as definer-capable role): auth.uid() is null → false, not admin.
reset role;
select set_config('request.jwt.claims', '', true);
do $$
begin
  assert public.site_is_admin() is false, 'no JWT must not be site admin';
  assert screening.is_admin() is false, 'no JWT must not be screening admin';
  perform pg_temp.expect_fail('select site.require_admin()', 'not_admin');
  perform pg_temp.expect_fail('select screening.require_admin()', 'not_admin');
  perform pg_temp.expect_fail('select public.js_admin_list(false)', 'not_admin');
end $$;

-- Anon must not even be able to execute admin RPCs (grants are authenticated-only).
set local role anon;
do $$
begin
  perform pg_temp.expect_fail('select public.site_is_admin()', '42501');
  perform pg_temp.expect_fail('select public.site_admin_me()', '42501');
  perform pg_temp.expect_fail('select public.js_admin_list(false)', '42501');
end $$;

-- Confirmed allow-listed admin.
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare me jsonb;
begin
  assert public.site_is_admin() is true, 'allow-listed confirmed email must be site admin';
  assert screening.is_admin() is true, 'allow-listed confirmed email must be screening admin';
  perform site.require_admin();
  perform screening.require_admin();
  me := public.site_admin_me();
  assert (me->>'isAdmin')::boolean is true, 'site_admin_me must report isAdmin for allow-listed admin';
  me := public.js_admin_me();
  assert (me->>'isAdmin')::boolean is true, 'js_admin_me must report isAdmin for allow-listed admin';
  -- Listing attempts must succeed for admin (shape only; may be empty).
  perform public.js_admin_list(false);
end $$;

-- Confirmed non-admin must be refused.
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare me jsonb;
begin
  assert public.site_is_admin() is false, 'non-admin must not be site admin';
  assert screening.is_admin() is false, 'non-admin must not be screening admin';
  me := public.site_admin_me();
  assert (me->>'isAdmin')::boolean is false, 'site_admin_me must be false for non-admin';
  perform pg_temp.expect_not_admin('select site.require_admin()');
  perform pg_temp.expect_not_admin('select public.js_admin_list(false)');
end $$;

-- Unconfirmed allow-listed email must still be refused.
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  assert public.site_is_admin() is false, 'unconfirmed allow-listed email must not be admin';
  perform pg_temp.expect_not_admin('select site.require_admin()');
  perform pg_temp.expect_not_admin('select public.js_admin_list(false)');
end $$;

rollback;
