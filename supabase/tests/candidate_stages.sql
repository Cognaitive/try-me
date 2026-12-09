-- Staged candidate flow (20261112180000). Runs in a transaction that is rolled back:
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/candidate_stages.sql
-- Needs a published job (seed: data-engineering-intern). All data below is fake.
begin;

update site.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  gate_hash_prev = null, max_candidate_actions_per_ip_hour = 1000;

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

-- Fake ciphertext in the "v1.<iv>.<ct>" shape (the database never sees the key).
create function pg_temp.c(n int) returns text language sql as $$
  select 'v1.' || repeat('A', 16) || '.' || repeat(chr(65 + n), 40)
$$;
grant execute on function pg_temp.c(int) to anon, authenticated;

create function pg_temp.profile() returns jsonb language sql as $$
  select '{"degree":"B.Tech Test Engineering","university":"Example University","college":"Example College",
    "year":2025,"scoreType":"cgpa","score":8.4,"city":"Testpur","joinDate":"2099-01-01","delhiOffice":true,
    "income":"5l_10l","family":[{"relationship":"father","occupation":"Teacher","name":"SHOULD-BE-DROPPED","age":50},
    {"relationship":"mother","occupation":"Homemaker"}]}'::jsonb || jsonb_build_object('joinDate', current_date + 30)
$$;
grant execute on function pg_temp.profile() to anon;

create function pg_temp.expect(q text, err text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FAIL: expected % from %', err, q;
exception when others then
  if sqlerrm <> err and sqlstate <> err then raise exception 'FAIL: expected %, got % (%) from %', err, sqlerrm, sqlstate, q; end if;
end $$;
grant execute on function pg_temp.expect(text, text) to anon, authenticated;

-- ---------------------------------------------------------------- stage 1

set local role anon;

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; r jsonb;
begin
  -- Missing profile or declaration is rejected.
  perform pg_temp.expect(format($q$select public.site_submit_application(%L, 'data-engineering-intern', 'Test Person',
    'stage.test@example.com', '+91 90000 00000', null, 'https://example.com/cv.pdf', null, null, true, repeat('2', 64),
    'test', 'linux', null, true)$q$, g), 'invalid_input');
  perform pg_temp.expect(format($q$select public.site_submit_application(%L, 'data-engineering-intern', 'Test Person',
    'stage.test@example.com', '+91 90000 00000', null, 'https://example.com/cv.pdf', null, null, true, repeat('2', 64),
    'test', 'linux', pg_temp.profile(), false)$q$, g), 'invalid_input');
  -- Bad income bracket / empty family / CGPA above 10 are rejected.
  perform pg_temp.expect(format($q$select public.site_submit_application(%L, 'data-engineering-intern', 'Test Person',
    'stage.test@example.com', '+91 90000 00000', null, 'https://example.com/cv.pdf', null, null, true, repeat('2', 64),
    'test', 'linux', pg_temp.profile() || '{"income":"850000"}', true)$q$, g), 'invalid_input');
  perform pg_temp.expect(format($q$select public.site_submit_application(%L, 'data-engineering-intern', 'Test Person',
    'stage.test@example.com', '+91 90000 00000', null, 'https://example.com/cv.pdf', null, null, true, repeat('2', 64),
    'test', 'linux', pg_temp.profile() || '{"family":[]}', true)$q$, g), 'invalid_input');
  perform pg_temp.expect(format($q$select public.site_submit_application(%L, 'data-engineering-intern', 'Test Person',
    'stage.test@example.com', '+91 90000 00000', null, 'https://example.com/cv.pdf', null, null, true, repeat('2', 64),
    'test', 'linux', pg_temp.profile() || '{"score":11}', true)$q$, g), 'invalid_input');

  r := public.site_submit_application(g, 'data-engineering-intern', 'Test Person', 'stage.test@example.com',
    '+91 90000 00000', null, 'https://example.com/cv.pdf', null, null, true, repeat('2', 64), 'test', 'linux',
    pg_temp.profile(), true);
  insert into t values ('tok', r->>'trackingToken'), ('id', r->>'id');
  r := public.site_submit_application(g, 'data-engineering-intern', 'Other Person', 'other.test@example.com',
    '+91 90000 00001', null, 'https://example.com/cv2.pdf', null, null, true, repeat('2', 64), 'test', 'macos',
    pg_temp.profile(), true);
  insert into t values ('tok2', r->>'trackingToken'), ('id2', r->>'id');
end $$;

reset role;

do $$
declare a site.job_applications;
begin
  select * into a from site.job_applications where id = (select v from t where k = 'id')::uuid;
  assert a.household_income = '5l_10l' and a.delhi_office_ok and a.qual_score = 8.4 and a.declared_at is not null, 'stage 1 stored';
  assert a.family_members = '[{"relationship":"father","occupation":"Teacher"},{"relationship":"mother","occupation":"Homemaker"}]'::jsonb,
    'family keeps relationship + occupation only: ' || a.family_members::text;
end $$;

set local role anon;

-- Candidate page never shows stage 1 fields.
do $$
declare r jsonb := public.site_application_status('test-gate-secret-0123456789abcdef0123', (select v from t where k = 'tok'), repeat('3', 64));
begin
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k)
         = array['appliedAt', 'expired', 'expiresAt', 'jobTitle', 'screening', 'screeningUrl', 'stage'], 'status keys: ' || r::text;
  assert r::text !~* 'Testpur|Teacher|Homemaker|5l_10l|income|family|Example University|8\.4', 'no stage 1 data: ' || r::text;
  assert r->>'stage' = 'review', 'review';
end $$;

-- ---------------------------------------------------------------- session + gating

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; tok text := (select v from t where k = 'tok');
begin
  perform pg_temp.expect(format('select public.site_candidate_login(%L, %L, %L, %L)', g, tok, 'stage.test@example.com', repeat('4', 64)), 'not_available');
end $$;

reset role;
-- A session that already exists must still respect the stage gates (e.g. status moved back to review).
insert into site.candidate_sessions (hash, application_id, expires_at)
  values (encode(sha256(convert_to(repeat('e', 64), 'UTF8')), 'hex'), (select v from t where k = 'id')::uuid, now() + interval '1 hour');
set local role anon;

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; tok text := (select v from t where k = 'tok'); r jsonb;
begin
  r := public.site_candidate_data(g, tok, repeat('e', 64), repeat('4', 64));
  assert r = '{"stage":"review"}'::jsonb, 'stage 2 hidden before shortlisting: ' || r::text;
  perform pg_temp.expect(format($q$select public.site_candidate_save_references(%L, %L, %L, %L, '{}', null)$q$,
    g, tok, repeat('e', 64), repeat('4', 64)), 'not_available');
  perform pg_temp.expect(format('select public.site_candidate_data(%L, %L, %L, %L)', g, tok, repeat('a', 64), repeat('4', 64)), 'no_session');
end $$;

reset role;
update site.job_applications set status = 'shortlisted' where id = (select v from t where k = 'id')::uuid;
set local role anon;

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; tok text := (select v from t where k = 'tok'); s text; r jsonb;
begin
  perform pg_temp.expect(format('select public.site_candidate_login(%L, %L, %L, %L)', g, tok, 'someone.else@example.com', repeat('4', 64)), 'no_match');
  s := public.site_candidate_login(g, tok, 'Stage.Test@Example.com', repeat('4', 64));
  assert s ~ '^[0-9a-f]{64}$', 'session issued';
  insert into t values ('sess', s);

  -- Stage 2 is open; stage 3 and documents are not (shortlisted < offer_accepted).
  r := public.site_candidate_data(g, tok, s, repeat('4', 64));
  assert r->>'stage' = 'shortlisted' and r ? 'references' and not r ? 'verification' and not r ? 'documents', 'stage 3 hidden: ' || r::text;
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '1234', pg_temp.c(1), null, null, null, true)$q$,
    g, tok, s, repeat('4', 64)), 'not_available');
  perform pg_temp.expect(format($q$select public.site_candidate_document_slot(%L, %L, %L, %L, 'photo', 'jpg', 1000)$q$,
    g, tok, s, repeat('4', 64)), 'not_available');
  perform pg_temp.expect(format('select public.site_candidate_accept_offer(%L, %L, %L, %L)', g, tok, s, repeat('4', 64)), 'not_available');

  -- Stage 2: plaintext UAN is refused; ciphertext accepted.
  perform pg_temp.expect(format($q$select public.site_candidate_save_references(%L, %L, %L, %L, '{"employment":{"fresher":"no"}}', '100000000001')$q$,
    g, tok, s, repeat('4', 64)), 'invalid_input');
  perform public.site_candidate_save_references(g, tok, s, repeat('4', 64), '{"employment":{"fresher":"no"},"references":[]}', pg_temp.c(2));
  r := public.site_candidate_data(g, tok, s, repeat('4', 64));
  assert (r->'references'->>'hasUan')::boolean and r::text !~ 'v1\.', 'ciphertext never returned: ' || r::text;

  -- The session is bound to its own application: another candidate's token is refused.
  perform pg_temp.expect(format('select public.site_candidate_data(%L, %L, %L, %L)', g, (select v from t where k = 'tok2'), s, repeat('4', 64)), 'no_session');
end $$;

-- ---------------------------------------------------------------- offer -> stage 3

reset role;
update site.job_applications set status = 'offered' where id = (select v from t where k = 'id')::uuid;
-- Screening "shortlisted" review must not downgrade an offer.
select screening.sync_application_status(site.norm_email('stage.test@example.com'), 'shortlisted');
do $$ begin
  assert (select status from site.job_applications where id = (select v from t where k = 'id')::uuid) = 'offered', 'offer not downgraded';
end $$;
set local role anon;

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; tok text := (select v from t where k = 'tok');
  s text := (select v from t where k = 'sess'); ip text := repeat('4', 64); r jsonb; slot jsonb;
begin
  r := public.site_candidate_data(g, tok, s, ip);
  assert r->>'stage' = 'offered' and not r ? 'verification', 'stage 3 hidden until offer accepted';
  perform public.site_candidate_accept_offer(g, tok, s, ip);
  r := public.site_candidate_data(g, tok, s, ip);
  assert r->>'stage' = 'offer_accepted' and r ? 'verification' and r ? 'documents', 'stage 3 open: ' || r::text;

  -- Aadhaar: last 4 digits only. A 12-digit number (or anything else) is rejected.
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '123456789012', pg_temp.c(1), null, null, null, true)$q$,
    g, tok, s, ip), 'aadhaar_last4');
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '1234 5678 9012', pg_temp.c(1), null, null, null, true)$q$,
    g, tok, s, ip), 'aadhaar_last4');
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '12a4', pg_temp.c(1), null, null, null, true)$q$,
    g, tok, s, ip), 'aadhaar_last4');
  -- Plaintext PAN refused; PAN required; consent required.
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '1234', 'ABCDE1234F', null, null, null, true)$q$,
    g, tok, s, ip), 'invalid_input');
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '1234', null, null, null, null, true)$q$,
    g, tok, s, ip), 'pan_required');
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '1234', pg_temp.c(1), null, null, null, false)$q$,
    g, tok, s, ip), 'invalid_input');
  perform public.site_candidate_save_verification(g, tok, s, ip, '{"personal":{"legalName":"Test Person"}}', '1234', pg_temp.c(1), pg_temp.c(3), null, null, true);
  -- Blank sensitive value on a later save keeps what is on file.
  perform public.site_candidate_save_verification(g, tok, s, ip, '{"personal":{"legalName":"Test Person"}}', '4321', null, null, null, null, true);

  r := public.site_candidate_data(g, tok, s, ip);
  assert r->'verification'->>'aadhaarLast4' = '4321' and (r->'verification'->'has'->>'pan')::boolean
     and (r->'verification'->'has'->>'passport')::boolean and not (r->'verification'->'has'->>'dl')::boolean, 'flags: ' || r::text;
  assert r::text !~ 'v1\.', 'no ciphertext to candidate';

  -- Documents: valid slot gets a random name; bad extension / oversize rejected.
  slot := public.site_candidate_document_slot(g, tok, s, ip, 'photo', 'jpg', 1000);
  assert slot->>'path' ~ '^[0-9a-f]{32}\.jpg$', 'random object name: ' || slot::text;
  insert into t values ('doc_path', slot->>'path'), ('doc_id', slot->>'id');
  perform pg_temp.expect(format($q$select public.site_candidate_document_slot(%L, %L, %L, %L, 'photo', 'exe', 1000)$q$, g, tok, s, ip), 'invalid_input');
  perform pg_temp.expect(format($q$select public.site_candidate_document_slot(%L, %L, %L, %L, 'photo', 'pdf', 5000000)$q$, g, tok, s, ip), 'invalid_input');
  assert public.site_document_slot_open(slot->>'path'), 'fresh slot open for upload';
  assert not public.site_document_slot_open(repeat('0', 32) || '.jpg'), 'unknown path not uploadable';
end $$;

-- ---------------------------------------------------------------- privileges on sensitive data

-- anon: no table access, no admin RPCs.
do $$ begin
  perform pg_temp.expect('select 1 from site.application_verification', '42501');
  perform pg_temp.expect('select 1 from site.application_references', '42501');
  perform pg_temp.expect('select 1 from site.application_documents', '42501');
  perform pg_temp.expect(format('select public.site_admin_sensitive_cipher(%L, %L)', (select v from t where k = 'id'), 'pan'), '42501');
  perform pg_temp.expect(format('select public.site_admin_application_detail(%L)', (select v from t where k = 'id')), '42501');
end $$;

reset role;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'someone.test@example.com', now()),
  ('00000000-0000-4000-8000-0000000000a2', 'admin.test@example.com', now());
insert into site.admins (email) values ('admin.test@example.com');

-- Signed-in non-admin: no table access; admin RPCs refuse.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
do $$ begin
  perform pg_temp.expect('select pan_enc from site.application_verification', '42501');
  perform pg_temp.expect('select uan_enc from site.application_references', '42501');
  perform pg_temp.expect(format('select public.site_admin_sensitive_cipher(%L, %L)', (select v from t where k = 'id'), 'pan'), 'not_admin');
  perform pg_temp.expect(format('select public.site_admin_application_detail(%L)', (select v from t where k = 'id')), 'not_admin');
  perform pg_temp.expect('select public.site_admin_data()', 'not_admin');
  perform pg_temp.expect(format('select public.site_admin_lock_stage(%L, 3, true)', (select v from t where k = 'id')), 'not_admin');
end $$;

-- Admin: detail has flags but no ciphertext; cipher RPC logs access; lock blocks candidate edits.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
do $$
declare d jsonb := public.site_admin_application_detail((select v from t where k = 'id')::uuid); c jsonb;
begin
  assert d->'verification'->>'aadhaarLast4' = '4321' and d::text !~ 'v1\.', 'admin detail without ciphertext';
  c := public.site_admin_sensitive_cipher((select v from t where k = 'id')::uuid, 'pan');
  assert c->>'cipher' like 'v1.%' and c->>'binding' ~ '^[0-9a-f]{64}$', 'cipher + binding for the server';
  perform public.site_admin_lock_stage((select v from t where k = 'id')::uuid, 3, true);
  perform public.site_admin_lock_stage((select v from t where k = 'id')::uuid, 2, true);
  assert (select jsonb_array_length(public.site_admin_data()->'applications')) >= 2, 'admin data';
end $$;
reset role;
do $$ begin
  assert (select count(*) from site.sensitive_access_log where field = 'pan'
           and admin_email = 'admin.test@example.com') = 1, 'reveal logged';
end $$;
set local role anon;

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; tok text := (select v from t where k = 'tok');
  s text := (select v from t where k = 'sess'); ip text := repeat('4', 64);
begin
  perform pg_temp.expect(format($q$select public.site_candidate_save_verification(%L, %L, %L, %L, '{}', '1234', null, null, null, null, true)$q$,
    g, tok, s, ip), 'locked');
  perform pg_temp.expect(format($q$select public.site_candidate_save_references(%L, %L, %L, %L, '{}', null)$q$, g, tok, s, ip), 'locked');
  perform pg_temp.expect(format($q$select public.site_candidate_document_slot(%L, %L, %L, %L, 'pan', 'pdf', 1000)$q$, g, tok, s, ip), 'locked');
end $$;

-- ---------------------------------------------------------------- erase + retention cover stage 2/3 and files

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
select public.site_admin_delete_application((select v from t where k = 'id')::uuid);
reset role;

do $$
declare app uuid := (select v from t where k = 'id')::uuid;
begin
  assert not exists (select 1 from site.job_applications where id = app), 'application erased';
  assert not exists (select 1 from site.application_references where application_id = app), 'stage 2 erased';
  assert not exists (select 1 from site.application_verification where application_id = app), 'stage 3 erased';
  assert not exists (select 1 from site.application_documents where application_id = app), 'document rows erased';
  assert not exists (select 1 from site.candidate_sessions where application_id = app), 'sessions erased';
  assert exists (select 1 from site.resume_purge_queue where bucket = 'candidate-documents' and path = (select v from t where k = 'doc_path')),
    'document file queued for Storage deletion';
  assert public.site_file_purge_pending('candidate-documents', (select v from t where k = 'doc_path')), 'purge policy allows it';
  assert not public.site_file_purge_pending('candidate-documents', repeat('0', 32) || '.jpg'), 'purge policy refuses others';
end $$;

-- Anon sees a queued file only while Storage runs a delete (never to list or download it).
insert into storage.objects (bucket_id, name) values ('candidate-documents', (select v from t where k = 'doc_path'));
set local role anon;
select set_config('storage.operation', 'storage.object.list', true);
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'candidate-documents') = 0, 'anon cannot list queued files';
end $$;
select set_config('storage.operation', 'storage.object.get_authenticated', true);
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'candidate-documents') = 0, 'anon cannot download queued files';
end $$;
select set_config('storage.operation', 'storage.object.delete_many', true);
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'candidate-documents') = 1, 'Storage delete can see the queued file';
end $$;
select set_config('storage.operation', '', true);
reset role;

-- Retention: an expired application with stage data is purged the same way.
insert into site.application_references (application_id, details) values ((select v from t where k = 'id2')::uuid, '{}');
insert into site.application_documents (application_id, kind, path, size_bytes, confirmed_at)
  values ((select v from t where k = 'id2')::uuid, 'pan', repeat('b', 32) || '.pdf', 10, now());
update site.job_applications set created_at = now() - interval '13 months' where id = (select v from t where k = 'id2')::uuid;
select site.purge_expired();
do $$ begin
  assert not exists (select 1 from site.job_applications where id = (select v from t where k = 'id2')::uuid), 'expired app purged';
  assert not exists (select 1 from site.application_references where application_id = (select v from t where k = 'id2')::uuid), 'expired stage 2 purged';
  assert exists (select 1 from site.resume_purge_queue where path = repeat('b', 32) || '.pdf' and bucket = 'candidate-documents'),
    'expired document queued';
end $$;

-- Purge bookkeeping only forgets paths whose object is really gone.
set local role anon;
select public.site_purge_files_done('test-gate-secret-0123456789abcdef0123', array[repeat('b', 32) || '.pdf']);
reset role;
do $$ begin
  assert not exists (select 1 from site.resume_purge_queue where path = repeat('b', 32) || '.pdf'), 'forgotten (no object existed)';
end $$;

-- ---------------------------------------------------------------- BGV retention split (20261112200000)

update site.config set max_applications_per_ip_hour = 1000;
set local role anon;
do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; r jsonb; k text;
begin
  foreach k in array array['rej91', 'rej89', 'emp', 'left', 'dec'] loop
    r := public.site_submit_application(g, 'data-engineering-intern', 'Retention Test', 'ret.' || k || '@example.com',
      '+91 90000 00002', null, 'https://example.com/cv.pdf', null, null, true, repeat('5', 64), 'test', 'linux',
      pg_temp.profile(), true);
    insert into t values (k, r->>'id'), (k || '_tok', r->>'trackingToken');
  end loop;
end $$;
reset role;

create function pg_temp.app(k text) returns uuid language sql as $$ select v::uuid from t where k = $1 $$;
-- Stage 2 + 3 + one confirmed document per application.
create function pg_temp.fill(k text) returns void language sql as $$
  insert into site.application_references (application_id, details) values (pg_temp.app(k), '{}');
  insert into site.application_verification (application_id, details, aadhaar_last4, pan_enc, consent_at)
    values (pg_temp.app(k), '{}', '1234', pg_temp.c(4), now());
  insert into site.application_documents (application_id, kind, path, size_bytes, confirmed_at)
    values (pg_temp.app(k), 'pan', md5(k) || '.pdf', 10, now());
$$;
create function pg_temp.has_bgv(k text) returns boolean language sql as $$
  select exists (select 1 from site.application_references where application_id = pg_temp.app(k))
     and exists (select 1 from site.application_verification where application_id = pg_temp.app(k))
     and exists (select 1 from site.application_documents where application_id = pg_temp.app(k))
$$;
select pg_temp.fill(k) from unnest(array['rej91', 'rej89', 'emp', 'left']) k;

-- Status changes stamp status_changed_at; a later edit that keeps the status does not.
update site.job_applications set status = 'rejected', created_at = now() - interval '4 months'
 where id in (pg_temp.app('rej91'), pg_temp.app('rej89'));
do $$ begin
  assert (select status_changed_at > now() - interval '1 minute' from site.job_applications where id = pg_temp.app('rej91')),
    'status change stamped';
end $$;
update site.job_applications set status_changed_at = now() - interval '91 days' where id = pg_temp.app('rej91');
update site.job_applications set status_changed_at = now() - interval '89 days' where id = pg_temp.app('rej89');
update site.job_applications set admin_notes = 'note' where id = pg_temp.app('rej91');
do $$ begin
  assert (select status_changed_at < now() - interval '90 days' from site.job_applications where id = pg_temp.app('rej91')),
    'non-status edit keeps the decision date';
end $$;

-- Joined, still employed, applied 14 months ago (with a screening attempt that old).
update site.job_applications set status = 'joined', created_at = now() - interval '14 months' where id = pg_temp.app('emp');
insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin, consent_at, started_at,
    deadline_at, status, application_id)
  values (repeat('6', 64), 'Retention Test', 'ret.emp@example.com', site.norm_email('ret.emp@example.com'), '+91 90000 00002',
    '919000000002', 'https://www.linkedin.com/in/example', now() - interval '14 months', now() - interval '14 months',
    now() - interval '14 months' + interval '1 hour', 'submitted', pg_temp.app('emp'));
-- Joined, left 13 months ago (applied 20 months ago).
update site.job_applications set status = 'joined', created_at = now() - interval '20 months' where id = pg_temp.app('left');
update site.job_applications set employment_ended_at = current_date - interval '13 months' where id = pg_temp.app('left');

-- A screening review never changes a joined candidate's status.
select screening.sync_application_status(site.norm_email('ret.emp@example.com'), 'rejected');

-- Admin: employment end date only for joined candidates; computed BGV deletion dates.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
do $$
declare apps jsonb := public.site_admin_data()->'applications';
  del text := (select x->>'bgvDeleteOn' from jsonb_array_elements(apps) x where x->>'id' = pg_temp.app('rej91')::text);
begin
  perform pg_temp.expect(format('select public.site_admin_set_employment_end(%L, current_date)', pg_temp.app('rej89')), 'invalid_input');
  assert del = (current_date - 1)::text, 'rejected: 90 days after the decision: ' || coalesce(del, 'null');
  assert (select x->'bgvDeleteOn' from jsonb_array_elements(apps) x where x->>'id' = pg_temp.app('emp')::text) = 'null'::jsonb,
    'employed: no deletion date';
  perform public.site_admin_set_application(pg_temp.app('dec'), 'offered', null);
end $$;
reset role;
do $$ begin
  assert (select status from site.job_applications where id = pg_temp.app('emp')) = 'joined', 'screening review cannot unjoin';
end $$;

-- Candidate declines the offer: status offer_declined, sessions ended, decision stamped.
insert into site.candidate_sessions (hash, application_id, expires_at)
  values (encode(sha256(convert_to(repeat('d', 64), 'UTF8')), 'hex'), pg_temp.app('dec'), now() + interval '1 hour');
set local role anon;
do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; tok text := (select v from t where k = 'dec_tok');
begin
  perform public.site_candidate_decline_offer(g, tok, repeat('d', 64), repeat('4', 64));
  assert public.site_application_status(g, tok, repeat('3', 64))->>'stage' = 'declined', 'declined stage';
  perform pg_temp.expect(format('select public.site_candidate_data(%L, %L, %L, %L)', g, tok, repeat('d', 64), repeat('4', 64)), 'no_session');
  assert public.site_application_status(g, (select v from t where k = 'emp_tok'), repeat('3', 64))->>'stage' = 'joined', 'joined stage';
end $$;
reset role;
do $$ begin
  assert (select status = 'offer_declined' and status_changed_at > now() - interval '1 minute'
            from site.job_applications where id = pg_temp.app('dec')), 'offer_declined stamped';
end $$;

select site.purge_expired();

do $$ begin
  -- Rejected 91 days ago: stage 2/3 + documents gone (files queued); stage 1 application kept.
  assert exists (select 1 from site.job_applications where id = pg_temp.app('rej91')), 'rej91: application kept';
  assert not exists (select 1 from site.application_references where application_id = pg_temp.app('rej91'))
     and not exists (select 1 from site.application_verification where application_id = pg_temp.app('rej91'))
     and not exists (select 1 from site.application_documents where application_id = pg_temp.app('rej91')), 'rej91: BGV deleted';
  assert exists (select 1 from site.resume_purge_queue where bucket = 'candidate-documents' and path = md5('rej91') || '.pdf'),
    'rej91: document file queued';
  -- Rejected 89 days ago: everything kept.
  assert pg_temp.has_bgv('rej89'), 'rej89: BGV kept';
  assert not exists (select 1 from site.resume_purge_queue where path = md5('rej89') || '.pdf'), 'rej89: file not queued';
  -- Joined, still employed, applied 14 months ago: nothing deleted.
  assert exists (select 1 from site.job_applications where id = pg_temp.app('emp')) and pg_temp.has_bgv('emp'), 'emp: kept';
  assert exists (select 1 from screening.attempts where application_id = pg_temp.app('emp')), 'emp: screening attempt kept';
  assert not exists (select 1 from site.resume_purge_queue where path = md5('emp') || '.pdf'), 'emp: file not queued';
  -- Joined, left 13 months ago: everything deleted.
  assert not exists (select 1 from site.job_applications where id = pg_temp.app('left')), 'left: application deleted';
  assert not exists (select 1 from site.application_references where application_id = pg_temp.app('left'))
     and not exists (select 1 from site.application_verification where application_id = pg_temp.app('left')), 'left: BGV deleted';
  assert exists (select 1 from site.resume_purge_queue where bucket = 'candidate-documents' and path = md5('left') || '.pdf'),
    'left: document file queued';
end $$;

-- Once the employee leaves, the 12 months run from the end date.
update site.job_applications set employment_ended_at = current_date - interval '11 months' where id = pg_temp.app('emp');
select site.purge_expired();
do $$ begin
  assert exists (select 1 from site.job_applications where id = pg_temp.app('emp')), 'emp left 11 months ago: kept';
end $$;
update site.job_applications set status = 'rejected' where id = pg_temp.app('emp');
do $$ begin
  assert (select employment_ended_at is null from site.job_applications where id = pg_temp.app('emp')), 'end date only while joined';
end $$;

select 'candidate_stages tests passed' as result;
rollback;
