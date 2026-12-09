-- Link expiry (created_at + 5 days) and 3-day screening reminder selection.
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/test_reminder_and_link_expiry.sql
-- Needs a published job with screening URL (seed: data-engineering-intern). All data below is fake.
begin;

update site.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  gate_hash_prev = null, max_applications_per_ip_hour = 1000, max_status_lookups_per_ip_hour = 1000;
update screening.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  is_open = true
 where exists (select 1 from screening.config);

create temp table t (k text primary key, v text);
grant all on t to anon;

create function pg_temp.expect(q text, err text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FAIL: expected % from %', err, q;
exception when others then
  if sqlerrm <> err and sqlstate <> err then raise exception 'FAIL: expected %, got % (%) from %', err, sqlerrm, sqlstate, q; end if;
end $$;
grant execute on function pg_temp.expect(text, text) to anon;

set local role anon;
do $$
declare
  g text := 'test-gate-secret-0123456789abcdef0123';
  r jsonb;
  keys text[] := array['fresh', 'due', 'early', 'late', 'attempt', 'optout', 'expired', 'rejected'];
  i int;
begin
  for i in 1..array_length(keys, 1) loop
    r := public.site_submit_application(g, 'data-engineering-intern', 'Expiry <Test>', 'exp.' || keys[i] || '@example.com',
      '+91 91100 10' || lpad(i::text, 3, '0'), null, 'https://example.com/cv.pdf', null, null, true, repeat('b', 64), 'test', 'linux',
      '{"degree":"B.Tech","university":"Example University","college":"Example College","year":2025,"scoreType":"cgpa",
        "score":8,"city":"Testpur","delhiOffice":true,"income":"5l_10l","family":[{"relationship":"father","occupation":"Teacher"}]}'::jsonb
        || jsonb_build_object('joinDate', current_date + 30), true);
    insert into t values (keys[i], r->>'id'), (keys[i] || '_tok', r->>'trackingToken');
  end loop;
end $$;
reset role;

create function pg_temp.app(k text) returns uuid language sql as $$ select v::uuid from t where k = $1 $$;
create function pg_temp.tok(k text) returns text language sql as $$ select v from t where k = $1 || '_tok' $$;
grant execute on function pg_temp.app(text) to anon;
grant execute on function pg_temp.tok(text) to anon;

-- Age rows into the reminder / expiry windows.
update site.job_applications set created_at = now() - interval '72 hours' where id = pg_temp.app('due');
update site.job_applications set created_at = now() - interval '48 hours' where id = pg_temp.app('early');
update site.job_applications set created_at = now() - interval '96 hours' where id = pg_temp.app('late');
update site.job_applications set created_at = now() - interval '72 hours' where id = pg_temp.app('attempt');
update site.job_applications set created_at = now() - interval '72 hours' where id = pg_temp.app('optout');
update site.job_applications set created_at = now() - interval '6 days' where id = pg_temp.app('expired');
update site.job_applications set created_at = now() - interval '72 hours', status = 'rejected' where id = pg_temp.app('rejected');

update site.job_applications set email_opt_out_at = now() where id = pg_temp.app('optout');

insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin, consent_at,
  started_at, deadline_at, status, application_id)
values (repeat('a', 64), 'Attempt', 'exp.attempt@example.com', site.norm_email('exp.attempt@example.com'),
  '9110010005', '9110010005', '', now(), now(), now() + interval '1 hour', 'in_progress', pg_temp.app('attempt'));

-- Expiry helpers
do $$
declare a site.job_applications;
begin
  select * into a from site.job_applications where id = pg_temp.app('fresh');
  assert site.application_expires_at(a) = a.created_at + interval '5 days', 'expires_at = created_at + 5 days';
  assert not site.application_link_expired(a), 'fresh not expired';
  assert not site.application_page_expired(a), 'fresh page not expired';

  select * into a from site.job_applications where id = pg_temp.app('expired');
  assert site.application_link_expired(a), '6-day-old link expired';
  assert site.application_page_expired(a), '6-day-old early-stage page expired';

  -- Boundary: exactly at created_at + 5 days is not yet expired (now() > expires_at).
  update site.job_applications set created_at = now() - interval '5 days' where id = pg_temp.app('fresh');
  select * into a from site.job_applications where id = pg_temp.app('fresh');
  assert not site.application_link_expired(a), 'exactly +5 days: not expired yet';
  update site.job_applications set created_at = now() - interval '5 days' - interval '1 second'
   where id = pg_temp.app('fresh');
  select * into a from site.job_applications where id = pg_temp.app('fresh');
  assert site.application_link_expired(a), '1s past +5 days: expired';
  -- Restore fresh for later checks
  update site.job_applications set created_at = now() where id = pg_temp.app('fresh');
end $$;

-- Page still works after expiry if they already started
do $$
declare a site.job_applications;
begin
  update site.job_applications set created_at = now() - interval '6 days' where id = pg_temp.app('attempt');
  select * into a from site.job_applications where id = pg_temp.app('attempt');
  assert site.application_link_expired(a), 'attempt app link time-expired';
  assert not site.application_page_expired(a), 'in-progress attempt keeps page';
end $$;

-- Reminder selection
do $$
declare due uuid[];
begin
  select coalesce(array_agg(id order by id), '{}') into due from site.email_test_reminders_due(50);
  assert pg_temp.app('due') = any(due), '72h-old without attempt is due';
  assert not (pg_temp.app('fresh') = any(due)), 'fresh not due';
  assert not (pg_temp.app('early') = any(due)), '48h too early';
  assert not (pg_temp.app('late') = any(due)), '96h outside +/-12h window';
  assert not (pg_temp.app('attempt') = any(due)), 'in-progress skips reminder';
  assert not (pg_temp.app('optout') = any(due)), 'opted out skipped';
  assert not (pg_temp.app('expired') = any(due)), 'expired link skipped';
  assert not (pg_temp.app('rejected') = any(due)), 'rejected skipped';
end $$;

-- Stamp is idempotent for selection
do $$
declare g text := 'test-gate-secret-0123456789abcdef0123';
begin
  perform public.site_email_test_reminder_sent(g, pg_temp.app('due'));
  assert not exists (
    select 1 from site.email_test_reminders_due(50) d where d.id = pg_temp.app('due')
  ), 'stamped row no longer due';
end $$;

-- Status: expired wall vs normal
set local role anon;
do $$
declare
  g text := 'test-gate-secret-0123456789abcdef0123';
  ip text := repeat('9', 64);
  r jsonb;
begin
  r := public.site_application_status(g, pg_temp.tok('expired'), ip);
  assert r->>'expired' = 'true' and r->'screeningUrl' = 'null'::jsonb, 'expired page wall';

  r := public.site_application_status(g, pg_temp.tok('due'), ip);
  assert r->>'expired' = 'false' and r->>'expiresAt' is not null, 'due still open';
  assert r->>'screeningUrl' like 'https://%#app=%', 'screening url while not expired';
end $$;

-- js_start refuses new start after expiry; resume of in-progress still allowed
do $$
declare
  g text := 'test-gate-secret-0123456789abcdef0123';
  r jsonb;
begin
  perform pg_temp.expect(format(
    $q$select public.js_start(%L, 'x', 'exp.expired@example.com', '9110010007', 'https://linkedin.com/in/x',
      true, repeat('c', 64), 'test', %L)$q$, g, pg_temp.tok('expired')),
    'link_expired');

  r := public.js_start(g, 'x', 'exp.attempt@example.com', '9110010005', 'https://linkedin.com/in/x',
    true, repeat('d', 64), 'test', pg_temp.tok('attempt'));
  assert r->>'resumed' = 'true', 'in-progress resume after day 5';
end $$;

select 'test_reminder_and_link_expiry tests passed' as result;

rollback;
