-- Rejection email eligibility + idempotency (20261117180000). Rolled back.
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/rejection_email.sql
-- Needs a published job (seed: data-engineering-intern). All data below is fake.
begin;

update site.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  gate_hash_prev = null, max_applications_per_ip_hour = 1000;
update screening.config set pass_pct = 70
 where exists (select 1 from screening.config);

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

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
declare g text := 'test-gate-secret-0123456789abcdef0123'; r jsonb; k text;
begin
  foreach k in array array['fail', 'pass', 'voided', 'admin', 'optout', 'stamped'] loop
    r := public.site_submit_application(g, 'data-engineering-intern', 'Reject <Test>', 'rej.' || k || '@example.com',
      '+91 90000 00011', null, 'https://example.com/cv.pdf', null, null, true, repeat('a', 64), 'test', 'linux',
      '{"degree":"B.Tech","university":"Example University","college":"Example College","year":2025,"scoreType":"cgpa",
        "score":8,"city":"Testpur","delhiOffice":true,"income":"5l_10l","family":[{"relationship":"father","occupation":"Teacher"}]}'::jsonb
        || jsonb_build_object('joinDate', current_date + 30), true);
    insert into t values (k, r->>'id');
  end loop;
end $$;
reset role;

create function pg_temp.app(k text) returns uuid language sql as $$ select v::uuid from t where k = $1 $$;
grant execute on function pg_temp.app(text) to anon, authenticated;

-- Linked screening attempts: fail (<70), pass (>=70), voided (must not auto-qualify).
insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin, consent_at,
  started_at, deadline_at, finished_at, status, score, max_score, pct, application_id)
values
  (repeat('1', 64), 'Fail', 'rej.fail@example.com', site.norm_email('rej.fail@example.com'), '9000000011', '9000000011', '',
   now(), now() - interval '1 hour', now(), now(), 'submitted', 10, 100, 10, pg_temp.app('fail')),
  (repeat('2', 64), 'Pass', 'rej.pass@example.com', site.norm_email('rej.pass@example.com'), '9000000012', '9000000012', '',
   now(), now() - interval '1 hour', now(), now(), 'submitted', 80, 100, 80, pg_temp.app('pass')),
  (repeat('3', 64), 'Void', 'rej.voided@example.com', site.norm_email('rej.voided@example.com'), '9000000013', '9000000013', '',
   now(), now() - interval '1 hour', now(), now(), 'voided', 5, 100, 5, pg_temp.app('voided'));

update site.job_applications set status = 'rejected' where id = pg_temp.app('admin');
update site.job_applications set email_opt_out_at = now() where id = pg_temp.app('optout');
update site.job_applications set status = 'rejected', rejected_email_sent_at = now() where id = pg_temp.app('stamped');
-- Opted-out address also has a failing attempt so eligibility must still skip.
insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin, consent_at,
  started_at, deadline_at, finished_at, status, score, max_score, pct, application_id)
values (repeat('4', 64), 'Opt', 'rej.optout@example.com', site.norm_email('rej.optout@example.com'), '9000000014', '9000000014', '',
  now(), now() - interval '1 hour', now(), now(), 'submitted', 1, 100, 1, pg_temp.app('optout'));

set local role anon;
do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; t jsonb; due jsonb; ids text[];
begin
  perform pg_temp.expect('select public.site_email_rejection_target(''wrong-gate-0123456789abcdef0123456789'', gen_random_uuid())', 'forbidden');
  perform pg_temp.expect('select public.site_email_rejections_due(''wrong-gate-0123456789abcdef0123456789'', 10)', 'forbidden');

  t := public.site_email_rejection_target(g, pg_temp.app('fail'));
  assert t->>'email' = 'rej.fail@example.com' and t->>'jobTitle' is not null, 'fail attempt: ' || coalesce(t::text, 'null');

  assert public.site_email_rejection_target(g, pg_temp.app('pass')) is null, 'passing attempt: no rejection email';
  assert public.site_email_rejection_target(g, pg_temp.app('voided')) is null, 'voided attempt: skipped';
  assert public.site_email_rejection_target(g, pg_temp.app('optout')) is null, 'opted out: skipped';
  assert public.site_email_rejection_target(g, pg_temp.app('stamped')) is null, 'already sent: skipped';

  t := public.site_email_rejection_target(g, pg_temp.app('admin'));
  assert t->>'email' = 'rej.admin@example.com', 'admin rejected: ' || coalesce(t::text, 'null');

  due := public.site_email_rejections_due(g, 100);
  select coalesce(array_agg(x->>'id' order by x->>'id'), '{}') into ids from jsonb_array_elements(due) x;
  assert pg_temp.app('fail')::text = any(ids), 'due includes fail';
  assert pg_temp.app('admin')::text = any(ids), 'due includes admin reject';
  assert not (pg_temp.app('pass')::text = any(ids)), 'due excludes pass';
  assert not (pg_temp.app('voided')::text = any(ids)), 'due excludes voided';
  assert not (pg_temp.app('optout')::text = any(ids)), 'due excludes opt-out';
  assert not (pg_temp.app('stamped')::text = any(ids)), 'due excludes stamped';

  -- Idempotent stamp: once sent, target and due clear.
  perform public.site_email_rejection_sent(g, pg_temp.app('fail'));
  assert public.site_email_rejection_target(g, pg_temp.app('fail')) is null, 'stamped fail: no resend';
  perform public.site_email_rejection_sent(g, pg_temp.app('fail')); -- idempotent
  assert public.site_email_rejection_target(g, pg_temp.app('admin')) is not null, 'other apps unaffected';
end $$;
reset role;

-- Shortlisted after a fail: do not auto-email on score alone.
update site.job_applications set status = 'shortlisted', rejected_email_sent_at = null where id = pg_temp.app('fail');
set local role anon;
do $$
declare g text := 'test-gate-secret-0123456789abcdef0123';
begin
  assert public.site_email_rejection_target(g, pg_temp.app('fail')) is null, 'shortlisted: no auto rejection';
end $$;
reset role;

select 'rejection_email tests passed' as result;
rollback;
