-- Candidate progress lookup (20261030121000). Runs in a transaction that is rolled back:
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/application_status.sql
-- Needs a published job with a screening URL (seed: data-engineering-intern).
begin;

update site.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  max_status_lookups_per_ip_hour = 6;

create temp table t (k text primary key, v text);
grant all on t to anon;

set local role anon;

-- Without the gate secret the publishable key alone cannot look anything up.
do $$ begin
  perform public.site_application_status('wrong', repeat('a', 64), repeat('1', 64));
  raise exception 'FAIL: lookup without gate succeeded';
exception when insufficient_privilege then null;
end $$;

-- Anon cannot read the table or the hash directly.
do $$ begin
  perform 1 from site.job_applications;
  raise exception 'FAIL: anon read site.job_applications';
exception when insufficient_privilege then null;
end $$;

do $$
declare r jsonb;
begin
  r := public.site_submit_application('test-gate-secret-0123456789abcdef0123', 'data-engineering-intern',
    'Test Candidate', 'Test.Candidate+x@Gmail.com', '+91 98765 43210', null, 'https://example.com/cv.pdf',
    null, null, true, repeat('2', 64), 'test', 'linux',
    jsonb_build_object('degree', 'B.Sc', 'university', 'Example University', 'college', 'Example College', 'year', 2024,
      'scoreType', 'percent', 'score', 70, 'city', 'Testpur', 'joinDate', current_date + 7, 'delhiOffice', true,
      'income', 'below_5l', 'family', '[{"relationship":"father","occupation":"Farmer"}]'::jsonb), true);
  assert r->>'trackingToken' ~ '^[0-9a-f]{64}$', 'token is 32 random bytes as hex';
  insert into t values ('token', r->>'trackingToken'), ('id', r->>'id');
end $$;

reset role;

do $$
declare tok text := (select v from t where k = 'token');
begin
  assert (select tracking_hash from site.job_applications where id = (select v from t where k = 'id')::uuid)
         = encode(sha256(convert_to(tok, 'UTF8')), 'hex'), 'only the hash is stored';
  assert not exists (select 1 from site.job_applications where tracking_hash = tok), 'plain token not stored';
  update site.job_applications set admin_notes = 'SECRET-NOTE', status = 'contacted'
   where id = (select v from t where k = 'id')::uuid;
end $$;

set local role anon;

do $$
declare
  g text := 'test-gate-secret-0123456789abcdef0123'; ip text := repeat('3', 64);
  tok text := (select v from t where k = 'token'); r jsonb;
begin
  r := public.site_application_status(g, tok, ip);
  assert r is not null, 'valid token found';
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k)
         = array['appliedAt', 'expired', 'expiresAt', 'jobTitle', 'screening', 'screeningUrl', 'stage'],
         'only safe top-level keys: ' || r::text;
  assert r->>'expired' = 'false' and r->>'expiresAt' is not null, 'expiry fields present';
  assert r->>'stage' = 'review', 'contacted maps to review';
  assert r->'screening'->>'state' = 'not_started' and r->>'screeningUrl' like 'https://%app=%', 'screening not started + unique login link';
  assert r::text !~* 'SECRET-NOTE|candidate|gmail|example\.com|contacted', 'no notes / contact details / raw status';

  assert public.site_application_status(g, repeat('0', 64), ip) is null, 'unknown token -> null';
  assert public.site_application_status(g, upper(tok), ip) is null, 'case-altered token -> null';
  assert public.site_application_status(g, 'not-a-token', ip) is null, 'malformed token -> null';
  assert public.site_application_status(g, null, ip) is null, 'null token -> null';
  assert public.site_application_status(g, tok, ip) is not null, '6th lookup (limit 6) still allowed';
  begin
    perform public.site_application_status(g, tok, ip);
    raise exception 'FAIL: 7th lookup in an hour was not rate limited';
  exception when raise_exception then
    if sqlerrm <> 'rate_limited' then raise; end if;
  end;
  assert public.site_application_status(g, tok, repeat('4', 64)) is not null, 'other IP unaffected';
end $$;

reset role;

-- Completed screening attempt with a score + telemetry; status shortlisted, then rejected.
insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin, consent_at,
    deadline_at, finished_at, status, score, max_score, pct, telemetry, review_notes, review_status)
  values (repeat('f', 64), 'Test Candidate', 'testcandidate@gmail.com', screening.norm_email('Test.Candidate+x@Gmail.com'),
    '+919876543210', '9876543210', 'https://linkedin.com/in/test', now(), now(), now() - interval '1 hour',
    'submitted', 13, 20, 65.00, '{"blur": 7, "paste": 3}', 'SCREEN-NOTE', 'shortlisted');
-- Intentionally leave site.job_applications.status as-is: candidate page must follow screening review.

set local role anon;

do $$
declare r jsonb := public.site_application_status('test-gate-secret-0123456789abcdef0123',
  (select v from t where k = 'token'), repeat('5', 64));
begin
  assert r->>'stage' = 'shortlisted', 'shortlisted';
  assert r->'screening'->>'state' = 'completed' and r->'screening'->>'completedAt' is not null, 'screening completed';
  assert r->'screeningUrl' = 'null'::jsonb, 'no test link once taken';
  assert (select array_agg(k order by k) from jsonb_object_keys(r->'screening') k) = array['completedAt', 'state'],
    'screening has only state + date: ' || r::text;
  assert r::text !~* 'score|pct|pass|blur|paste|telemetry|SCREEN-NOTE|expired|submitted', 'no score/pass/anti-cheat: ' || r::text;
end $$;

reset role;
update site.job_applications set status = 'rejected' where id = (select v from t where k = 'id')::uuid;
set local role anon;

do $$ begin
  assert public.site_application_status('test-gate-secret-0123456789abcdef0123',
    (select v from t where k = 'token'), repeat('6', 64))->>'stage' = 'closed', 'rejected maps to closed';
end $$;

reset role;
select 'application_status tests passed' as result;
rollback;
