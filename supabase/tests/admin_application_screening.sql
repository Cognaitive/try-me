-- Admin application screening join + ranking + anon denied (20261118120000).
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/admin_application_screening.sql
-- All data below is fake (example.com).
begin;

update site.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  gate_hash_prev = null, max_applications_per_ip_hour = 1000;
update screening.config set pass_pct = 70
 where exists (select 1 from screening.config);

do $$ begin
  assert site.screening_rank_band('submitted') = 1;
  assert site.screening_rank_band('expired') = 1;
  assert site.screening_rank_band('in_progress') = 2;
  assert site.screening_rank_band('voided') = 3;
end $$;

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

create function pg_temp.expect(q text, err text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FAIL: expected % from %', err, q;
exception when others then
  if sqlerrm <> err and sqlstate <> err then raise exception 'FAIL: expected %, got % (%) from %', err, sqlerrm, sqlstate, q; end if;
end $$;
grant execute on function pg_temp.expect(text, text) to anon, authenticated;

-- Anon: no EXECUTE on admin RPCs.
set local role anon;
do $$
begin
  perform pg_temp.expect('select public.site_admin_data()', '42501');
  perform pg_temp.expect(format('select public.site_admin_application_detail(%L)', gen_random_uuid()), '42501');
end $$;
reset role;

-- Fake applications + linked screening attempts (by email_norm).
set local role anon;
do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; r jsonb;
  keys text[] := array['hi', 'mid', 'voided', 'open', 'none'];
  phones text[] := array['9111000001', '9111000002', '9111000003', '9111000004', '9111000005'];
  i int;
begin
  for i in 1..array_length(keys, 1) loop
    r := public.site_submit_application(g, 'data-engineering-intern', 'Rank Test ' || keys[i], 'rank.' || keys[i] || '@example.com',
      phones[i], null, 'https://example.com/cv.pdf', null, null, true, repeat('b', 64), 'test', 'linux',
      '{"degree":"B.Tech","university":"Example University","college":"Example College","year":2025,"scoreType":"cgpa",
        "score":8,"city":"Testpur","delhiOffice":true,"income":"5l_10l","family":[{"relationship":"father","occupation":"Teacher"}]}'::jsonb
        || jsonb_build_object('joinDate', current_date + 30), true);
    insert into t values (keys[i], r->>'id');
  end loop;
end $$;
reset role;

create function pg_temp.app(k text) returns uuid language sql as $$ select v::uuid from t where k = $1 $$;
grant execute on function pg_temp.app(text) to anon, authenticated;

insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin, consent_at,
  started_at, deadline_at, finished_at, status, score, max_score, pct, void_reason, voided_at, application_id)
values
  (repeat('a', 64), 'Hi', 'rank.hi@example.com', site.norm_email('rank.hi@example.com'), '9111000001', '9111000001', '',
   now(), now() - interval '2 hours', now(), now() - interval '1 hour', 'submitted', 90, 100, 90, null, null, pg_temp.app('hi')),
  (repeat('b', 64), 'Mid', 'rank.mid@example.com', site.norm_email('rank.mid@example.com'), '9111000002', '9111000002', '',
   now(), now() - interval '2 hours', now(), now() - interval '30 minutes', 'submitted', 50, 100, 50, null, null, pg_temp.app('mid')),
  (repeat('c', 64), 'Void', 'rank.voided@example.com', site.norm_email('rank.voided@example.com'), '9111000003', '9111000003', '',
   now(), now() - interval '2 hours', now(), now() - interval '20 minutes', 'voided', 95, 100, 95, 'window_blur', now(), pg_temp.app('voided')),
  (repeat('d', 64), 'Open', 'rank.open@example.com', site.norm_email('rank.open@example.com'), '9111000004', '9111000004', '',
   now(), now() - interval '10 minutes', now() + interval '1 hour', null, 'in_progress', null, null, null, null, null, pg_temp.app('open'));

-- Mirror rank order: hi (90) → mid (50) → open/none (band 2) → voided (band 3).
do $$
declare ids uuid[];
begin
  select array_agg(a.id order by
      case when att.id is null then 2 else site.screening_rank_band(att.status) end,
      case when att.status = 'voided' then null
           when att.status in ('submitted', 'expired') then att.pct end desc nulls last,
      att.score desc nulls last,
      a.created_at desc)
    into ids
    from site.job_applications a
    left join lateral (
      select x.* from screening.attempts x
       where x.application_id = a.id or x.email_norm = site.norm_email(a.email)
       order by x.started_at desc limit 1
    ) att on true
   where a.id in (pg_temp.app('hi'), pg_temp.app('mid'), pg_temp.app('voided'), pg_temp.app('open'), pg_temp.app('none'));

  assert ids[1] = pg_temp.app('hi'), 'rank1 hi: ' || ids[1]::text;
  assert ids[2] = pg_temp.app('mid'), 'rank2 mid: ' || ids[2]::text;
  assert ids[5] = pg_temp.app('voided'), 'voided last among sample: ' || ids[5]::text;
  assert pg_temp.app('open') = any(ids[3:4]) and pg_temp.app('none') = any(ids[3:4]), 'open/none in middle band';
end $$;

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000c1', 'rank.nobody@example.com', now()),
  ('00000000-0000-4000-8000-0000000000c2', 'rank.admin@example.com', now());
insert into site.admins (email) values ('rank.admin@example.com') on conflict do nothing;
insert into screening.admins (email) values ('rank.admin@example.com') on conflict do nothing;

-- Non-admin authenticated: denied.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
do $$ begin
  perform pg_temp.expect('select public.site_admin_data()', 'not_admin');
  perform pg_temp.expect(format('select public.site_admin_application_detail(%L)', pg_temp.app('hi')), 'not_admin');
end $$;

-- Admin: list order + detail scores.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c2","role":"authenticated"}', true);
do $$
declare d jsonb; apps jsonb; scr jsonb; detail jsonb; hi uuid := pg_temp.app('hi');
  ordered text[];
begin
  d := public.site_admin_data();
  assert (d->'screening'->>'available')::boolean, 'screening available';
  assert (d->'screening'->>'passPct')::numeric = 70, 'pass pct';
  assert d->'screening'->>'rankRule' is not null, 'rank rule documented';

  apps := d->'applications';
  select coalesce(array_agg(x->>'email' order by (x->>'rank')::int), '{}') into ordered
    from jsonb_array_elements(apps) x
   where x->>'email' like 'rank.%@example.com';
  assert ordered[1] = 'rank.hi@example.com', 'admin list rank1: ' || coalesce(ordered[1], 'null');
  assert ordered[2] = 'rank.mid@example.com', 'admin list rank2: ' || coalesce(ordered[2], 'null');
  assert ordered[array_length(ordered, 1)] = 'rank.voided@example.com', 'voided last';

  scr := d->'screening'->'byEmail'->'rank.hi@example.com';
  assert (scr->>'pct')::numeric = 90 and (scr->>'score')::numeric = 90, 'hi summary scores';
  assert (scr->>'passed')::boolean is true, 'hi passed';
  assert jsonb_typeof(scr->'sections') = 'array', 'section chips present';

  scr := d->'screening'->'byEmail'->'rank.voided@example.com';
  assert scr->>'status' = 'voided' and scr->>'voidReason' = 'window_blur', 'void reason';
  assert (scr->>'passed')::boolean is false, 'voided never passed';

  detail := public.site_admin_application_detail(hi);
  assert detail->'application'->>'email' = 'rank.hi@example.com', 'detail application';
  assert (detail->'screening'->>'pct')::numeric = 90, 'detail screening score';
  assert detail->'screening'->'telemetry' is not null, 'detail includes telemetry';
  assert (detail->>'passPct')::numeric = 70, 'detail pass pct';
end $$;
reset role;

select 'admin_application_screening tests passed' as result;
rollback;
