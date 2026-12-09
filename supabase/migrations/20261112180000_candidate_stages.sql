-- 2026-11-12 Staged candidate information flow.
-- Stage 1 (everyone, at apply time, admin-only): highest qualification, current city, earliest joining
--   date, New Delhi office availability, household income RANGE, family members (relationship +
--   occupation only) and a truthfulness declaration. Never returned to the candidate progress page.
-- Stage 2 (shortlisted or later): two professional references + last employment (or "fresher").
-- Stage 3 (offer_accepted): background & police verification details + documents.
-- Statuses: 'offered' (set by admin) -> 'offer_accepted' (candidate on their page, or admin).
-- Candidates reach stage 2/3 data only through a 2-hour session issued for tracking token + the email
--   they applied with (stored as a SHA-256 hash, like the token).
-- PAN, passport, voter ID, driving licence and EPFO UAN arrive already encrypted by the Next.js server
--   (AES-256-GCM, key only in the server environment). The database stores and returns ciphertext
--   only, and rejects values that are not ciphertext-shaped. Aadhaar: last 4 digits only.
-- Documents: private bucket candidate-documents, random object names, upload only into a freshly issued
--   slot. Deleting a document row (candidate removal, erasure, retention) queues the file in
--   site.resume_purge_queue (now with a bucket column); /api/cron/purge-files and the /admin dashboard
--   delete queued files through the Storage API.
-- Retention: stage 2/3 rows and documents follow the application (same site.config.retention_months).

-- ---------------------------------------------------------------- statuses + stage 1 columns

alter table site.job_applications drop constraint if exists job_applications_status_check;
alter table site.job_applications add constraint job_applications_status_check
  check (status in ('new', 'contacted', 'shortlisted', 'offered', 'offer_accepted', 'rejected'));

alter table site.job_applications
  add column if not exists offered_at timestamptz,
  add column if not exists offer_accepted_at timestamptz,
  add column if not exists qual_degree text check (length(qual_degree) <= 160),
  add column if not exists qual_university text check (length(qual_university) <= 160),
  add column if not exists qual_college text check (length(qual_college) <= 160),
  add column if not exists qual_year smallint check (qual_year between 1950 and 2100),
  add column if not exists qual_score_type text check (qual_score_type in ('percent', 'cgpa')),
  add column if not exists qual_score numeric(5, 2),
  add column if not exists current_city text check (length(current_city) <= 80),
  add column if not exists earliest_join_date date,
  add column if not exists delhi_office_ok boolean,
  add column if not exists household_income text
    check (household_income in ('below_5l', '5l_10l', '10l_25l', 'above_25l')),
  add column if not exists family_members jsonb
    check (family_members is null or (jsonb_typeof(family_members) = 'array' and length(family_members::text) <= 4000)),
  add column if not exists declared_at timestamptz;

alter table site.job_applications drop constraint if exists job_applications_qual_score_check;
alter table site.job_applications add constraint job_applications_qual_score_check check (
  qual_score is null or (qual_score >= 0 and qual_score <= case qual_score_type when 'cgpa' then 10 else 100 end));

alter table site.config add column if not exists max_candidate_actions_per_ip_hour int not null default 200;
alter table site.config add column if not exists max_candidate_logins_per_ip_hour int not null default 10;

-- ---------------------------------------------------------------- stage 2 / 3 tables

-- "v1.<12-byte IV, base64url>.<ciphertext + GCM tag, base64url>" (src/lib/candidate-crypto.ts).
create or replace function site.is_cipher(p text) returns boolean
language sql immutable set search_path = '' as $$
  select length(p) <= 420 and p ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$'
$$;

create table if not exists site.application_references (
  application_id uuid primary key references site.job_applications(id) on delete cascade,
  details jsonb not null check (jsonb_typeof(details) = 'object' and length(details::text) <= 20000),
  uan_enc text check (uan_enc is null or site.is_cipher(uan_enc)),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  locked_at timestamptz
);

create table if not exists site.application_verification (
  application_id uuid primary key references site.job_applications(id) on delete cascade,
  details jsonb not null check (jsonb_typeof(details) = 'object' and length(details::text) <= 40000),
  aadhaar_last4 text not null check (aadhaar_last4 ~ '^[0-9]{4}$'),
  pan_enc text not null check (site.is_cipher(pan_enc)),
  passport_enc text check (passport_enc is null or site.is_cipher(passport_enc)),
  voter_id_enc text check (voter_id_enc is null or site.is_cipher(voter_id_enc)),
  dl_enc text check (dl_enc is null or site.is_cipher(dl_enc)),
  consent_at timestamptz not null,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  locked_at timestamptz
);

create table if not exists site.application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references site.job_applications(id) on delete cascade,
  kind text not null check (kind in ('photo', 'address_current', 'aadhaar_masked', 'address_permanent', 'pan',
    'education', 'passport', 'employment')),
  path text not null unique check (path ~ '^[0-9a-f]{32}\.(pdf|jpg|png)$'),
  size_bytes int not null check (size_bytes between 1 and 4194304),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index if not exists application_documents_app_idx on site.application_documents (application_id);

create table if not exists site.candidate_sessions (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  application_id uuid not null references site.job_applications(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists candidate_sessions_app_idx on site.candidate_sessions (application_id);

-- Who decrypted which sensitive field, when. No candidate data in here.
create table if not exists site.sensitive_access_log (
  id bigint generated always as identity primary key,
  admin_email text not null,
  application_id uuid references site.job_applications(id) on delete set null,
  field text not null,
  created_at timestamptz not null default now()
);

alter table site.resume_purge_queue add column if not exists bucket text not null default 'job-resumes'
  check (bucket in ('job-resumes', 'candidate-documents'));

do $$
declare t text;
begin
  foreach t in array array['application_references', 'application_verification', 'application_documents',
                           'candidate_sessions', 'sensitive_access_log'] loop
    execute format('alter table site.%I enable row level security', t);
    execute format('revoke all on site.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- Any deleted document row (candidate removal, erasure, retention, cascade) queues its file.
create or replace function site.queue_document_file() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into site.resume_purge_queue (path, bucket) values (old.path, 'candidate-documents') on conflict do nothing;
  return old;
end $$;
drop trigger if exists application_documents_queue_file on site.application_documents;
create trigger application_documents_queue_file after delete on site.application_documents
  for each row execute function site.queue_document_file();

-- ---------------------------------------------------------------- helpers

-- Hiring stage as the candidate sees it. Either table can carry a decision (screening review syncs).
create or replace function site.effective_stage(a site.job_applications) returns text
language plpgsql stable set search_path = '' as $$
declare rev text;
begin
  if a.status = 'rejected' then return 'closed'; end if;
  if a.status in ('offered', 'offer_accepted') then return a.status; end if;
  if to_regclass('screening.attempts') is not null then
    begin
      execute 'select review_status from screening.attempts where email_norm = $1 order by started_at desc limit 1'
        into rev using site.norm_email(a.email);
    exception when others then rev := null;
    end;
  end if;
  if rev = 'rejected' then return 'closed'; end if;
  if a.status = 'shortlisted' or rev = 'shortlisted' then return 'shortlisted'; end if;
  return 'review';
end $$;

-- Stage 1 fields for admin views and CSV.
create or replace function site.profile_json(a site.job_applications) returns jsonb
language sql stable set search_path = '' as $$
  select case when a.declared_at is null then null else jsonb_build_object(
    'degree', a.qual_degree, 'university', a.qual_university, 'college', a.qual_college, 'year', a.qual_year,
    'scoreType', a.qual_score_type, 'score', a.qual_score, 'city', a.current_city,
    'joinDate', a.earliest_join_date, 'delhiOffice', a.delhi_office_ok, 'income', a.household_income,
    'family', a.family_members, 'declaredAt', a.declared_at) end
$$;

-- Validates and normalises the stage 1 profile sent by /api/apply. Raises invalid_input.
create or replace function site.clean_profile(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  yr int; sc numeric; jd date; m jsonb; fam jsonb := '[]';
  deg text; uni text; col text; city text; st text; inc text; rel text; occ text;
begin
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p->'family') is distinct from 'array'
     or jsonb_typeof(p->'delhiOffice') is distinct from 'boolean' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  begin
    yr := (p->>'year')::int; sc := (p->>'score')::numeric; jd := (p->>'joinDate')::date;
  exception when others then
    raise exception 'invalid_input' using errcode = '22023';
  end;
  deg := btrim(coalesce(p->>'degree', '')); uni := btrim(coalesce(p->>'university', ''));
  col := btrim(coalesce(p->>'college', '')); city := btrim(coalesce(p->>'city', ''));
  st := p->>'scoreType'; inc := p->>'income';
  if length(deg) not between 2 and 160 or length(uni) not between 2 and 160 or length(col) not between 2 and 160
     or length(city) not between 2 and 80
     or yr is null or yr not between 1950 and extract(year from current_date)::int + 6
     or st is null or st not in ('percent', 'cgpa')
     or sc is null or sc < 0 or sc > (case st when 'cgpa' then 10 else 100 end)
     or jd is null or jd < current_date - 1 or jd > current_date + 730
     or inc is null or inc not in ('below_5l', '5l_10l', '10l_25l', 'above_25l')
     or jsonb_array_length(p->'family') not between 1 and 12 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  for m in select * from jsonb_array_elements(p->'family') loop
    rel := m->>'relationship'; occ := btrim(coalesce(m->>'occupation', ''));
    if jsonb_typeof(m) <> 'object' or rel is null
       or rel not in ('father', 'mother', 'spouse', 'brother', 'sister', 'son', 'daughter', 'guardian', 'grandparent', 'other')
       or length(occ) not between 2 and 100 then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
    fam := fam || jsonb_build_array(jsonb_build_object('relationship', rel, 'occupation', occ));
  end loop;
  return jsonb_build_object('degree', deg, 'university', uni, 'college', col, 'year', yr, 'scoreType', st,
    'score', round(sc, 2), 'city', city, 'joinDate', jd, 'delhiOffice', (p->'delhiOffice')::boolean,
    'income', inc, 'family', fam);
end $$;

-- Gate + rate limit + token + live session. Returns the candidate's own application only.
create or replace function site.candidate_app(p_gate text, p_token text, p_session text, p_ip_hash text)
returns site.job_applications
language plpgsql volatile set search_path = '' as $$
declare a site.job_applications;
begin
  perform site.check_gate(p_gate);
  perform site.hit_rate('candidate', p_ip_hash, (select max_candidate_actions_per_ip_hour from site.config));
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' or p_session is null or p_session !~ '^[0-9a-f]{64}$' then
    raise exception 'no_session' using errcode = '42501';
  end if;
  select * into a from site.job_applications where tracking_hash = site.sha256_hex(p_token);
  if not found or not exists (select 1 from site.candidate_sessions s
                               where s.hash = site.sha256_hex(p_session) and s.application_id = a.id
                                 and s.expires_at > now()) then
    raise exception 'no_session' using errcode = '42501';
  end if;
  return a;
end $$;

-- ---------------------------------------------------------------- stage 1: application submit

drop function if exists public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text, text);

create or replace function public.site_submit_application(p_gate text, p_job_slug text, p_name text,
  p_email text, p_phone text, p_linkedin text, p_resume_url text, p_resume_ext text, p_note text,
  p_consent boolean, p_ip_hash text, p_user_agent text, p_os text, p_profile jsonb, p_declared boolean)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare j site.job_postings; app_id uuid := gen_random_uuid(); path text;
  tok text := encode(extensions.gen_random_bytes(32), 'hex');
  test_url text; prof jsonb;
begin
  perform site.check_gate(p_gate);
  select * into j from site.job_postings where slug = p_job_slug and published;
  if j.id is null then raise exception 'job_not_found' using errcode = 'P0002'; end if;

  p_name := btrim(coalesce(p_name, '')); p_email := lower(btrim(coalesce(p_email, '')));
  p_phone := btrim(coalesce(p_phone, '')); p_linkedin := nullif(btrim(coalesce(p_linkedin, '')), '');
  p_resume_url := nullif(btrim(coalesce(p_resume_url, '')), ''); p_note := nullif(btrim(coalesce(p_note, '')), '');
  p_os := nullif(btrim(coalesce(p_os, '')), '');
  if length(p_name) not between 2 and 120 or not site.valid_email(p_email)
     or p_phone !~ '^\+?[0-9 ()-]{8,20}$' or length(regexp_replace(p_phone, '\D', '', 'g')) not between 8 and 15
     or (p_linkedin is not null and (length(p_linkedin) > 300 or p_linkedin !~ '^https://([a-z]{2,3}\.)?linkedin\.com/[^\s]+$'))
     or (p_resume_url is not null and (length(p_resume_url) > 500 or p_resume_url !~ '^https://[^\s]+$'))
     or (p_resume_ext is not null and p_resume_ext not in ('pdf', 'doc', 'docx'))
     or (p_resume_url is null and p_resume_ext is null)
     or p_os is null or p_os not in ('windows', 'macos', 'linux', 'no_preference')
     or length(coalesce(p_note, '')) > 2000 or p_consent is not true or p_declared is not true then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  prof := site.clean_profile(p_profile);
  if exists (select 1 from site.job_applications where job_id = j.id and lower(email) = p_email) then
    raise exception 'already_applied' using errcode = 'P0001';
  end if;
  perform site.hit_rate('application', p_ip_hash, (select max_applications_per_ip_hour from site.config));

  if p_resume_ext is not null then path := j.slug || '/' || app_id || '.' || p_resume_ext; end if;
  insert into site.job_applications (id, job_id, name, email, phone, linkedin, resume_url, resume_path,
      note, consent_at, ip_hash, user_agent, tracking_hash, os_preference,
      qual_degree, qual_university, qual_college, qual_year, qual_score_type, qual_score, current_city,
      earliest_join_date, delhi_office_ok, household_income, family_members, declared_at)
    values (app_id, j.id, p_name, p_email, p_phone, p_linkedin, p_resume_url, path, p_note, now(),
      p_ip_hash, left(p_user_agent, 300), site.sha256_hex(tok), p_os,
      prof->>'degree', prof->>'university', prof->>'college', (prof->>'year')::smallint, prof->>'scoreType',
      (prof->>'score')::numeric, prof->>'city', (prof->>'joinDate')::date, (prof->>'delhiOffice')::boolean,
      prof->>'income', prof->'family', now());
  if j.screening_url is not null then
    test_url := rtrim(j.screening_url, '/') || '/#app=' || tok;
  end if;
  return jsonb_build_object('id', app_id, 'resumePath', path, 'screeningUrl', test_url,
    'trackingToken', tok);
end $$;

-- ---------------------------------------------------------------- candidate progress page

create or replace function public.site_application_status(p_gate text, p_token text, p_ip_hash text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; j site.job_postings; scr jsonb; test_url text;
begin
  perform site.check_gate(p_gate);
  perform site.hit_rate('status', p_ip_hash, (select max_status_lookups_per_ip_hour from site.config));
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into a from site.job_applications where tracking_hash = site.sha256_hex(p_token);
  if not found then return null; end if;
  select * into j from site.job_postings where id = a.job_id;

  if to_regclass('screening.attempts') is not null then
    begin
      execute $q$
        select jsonb_build_object(
            'state', case when status = 'in_progress' and now() <= deadline_at then 'in_progress' else 'completed' end,
            'completedAt', case when status = 'in_progress' and now() <= deadline_at then null
                                else coalesce(finished_at, deadline_at) end)
          from screening.attempts where email_norm = $1
      $q$ into scr using site.norm_email(a.email);
    exception when others then
      scr := null;
    end;
  end if;

  if j.screening_url is not null and (scr is null or scr->>'state' <> 'completed') then
    test_url := rtrim(j.screening_url, '/') || '/#app=' || p_token;
  end if;

  return jsonb_build_object(
    'jobTitle', j.title,
    'appliedAt', a.created_at,
    'stage', site.effective_stage(a),
    'screening', coalesce(scr, jsonb_build_object('state',
      case when j.screening_url is not null then 'not_started' else 'not_required' end)),
    'screeningUrl', test_url);
end $$;

-- Second factor for stage 2/3: the email the candidate applied with. Returns a 2-hour session token
-- (only its hash is stored). Only offered once the candidate is shortlisted or later.
create or replace function public.site_candidate_login(p_gate text, p_token text, p_email text, p_ip_hash text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; sess text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  perform site.check_gate(p_gate);
  perform site.hit_rate('candidate_login', p_ip_hash, (select max_candidate_logins_per_ip_hour from site.config));
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'no_match' using errcode = 'P0001'; end if;
  select * into a from site.job_applications where tracking_hash = site.sha256_hex(p_token);
  if not found or site.norm_email(a.email) is distinct from site.norm_email(p_email) then
    raise exception 'no_match' using errcode = 'P0001';
  end if;
  if site.effective_stage(a) not in ('shortlisted', 'offered', 'offer_accepted') then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  delete from site.candidate_sessions where expires_at < now();
  insert into site.candidate_sessions (hash, application_id, expires_at)
    values (site.sha256_hex(sess), a.id, now() + interval '2 hours');
  return sess;
end $$;

create or replace function public.site_candidate_logout(p_gate text, p_session text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  delete from site.candidate_sessions where hash = site.sha256_hex(p_session);
end $$;

-- The candidate's own stage 2/3 data. Ciphertext is never returned; only whether a value is on file.
create or replace function public.site_candidate_data(p_gate text, p_token text, p_session text, p_ip_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; st text; r site.application_references; v site.application_verification; out jsonb;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  st := site.effective_stage(a);
  out := jsonb_build_object('stage', st);
  if st in ('shortlisted', 'offered', 'offer_accepted') then
    select * into r from site.application_references where application_id = a.id;
    out := out || jsonb_build_object('references', case when r.application_id is null then null else
      jsonb_build_object('details', r.details, 'hasUan', r.uan_enc is not null, 'submittedAt', r.submitted_at,
        'locked', r.locked_at is not null) end);
  end if;
  if st = 'offer_accepted' then
    select * into v from site.application_verification where application_id = a.id;
    out := out || jsonb_build_object(
      'verification', case when v.application_id is null then null else jsonb_build_object(
        'details', v.details, 'aadhaarLast4', v.aadhaar_last4,
        'has', jsonb_build_object('pan', v.pan_enc is not null, 'passport', v.passport_enc is not null,
          'voterId', v.voter_id_enc is not null, 'dl', v.dl_enc is not null),
        'submittedAt', v.submitted_at, 'locked', v.locked_at is not null) end,
      'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind,
          'ext', split_part(d.path, '.', 2), 'sizeBytes', d.size_bytes, 'uploadedAt', d.created_at) order by d.created_at)
        from site.application_documents d where d.application_id = a.id and d.confirmed_at is not null), '[]'));
  end if;
  return out;
end $$;

create or replace function public.site_candidate_accept_offer(p_gate text, p_token text, p_session text, p_ip_hash text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  if a.status <> 'offered' then raise exception 'not_available' using errcode = 'P0001'; end if;
  update site.job_applications set status = 'offer_accepted', offer_accepted_at = now(), updated_at = now()
   where id = a.id;
end $$;

create or replace function public.site_candidate_save_references(p_gate text, p_token text, p_session text,
  p_ip_hash text, p_details jsonb, p_uan_enc text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  if site.effective_stage(a) not in ('shortlisted', 'offered', 'offer_accepted') then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  if exists (select 1 from site.application_references where application_id = a.id and locked_at is not null) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object' or (p_uan_enc is not null and not site.is_cipher(p_uan_enc)) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  insert into site.application_references as r (application_id, details, uan_enc)
    values (a.id, p_details, case when p_details->'employment'->>'fresher' = 'yes' then null else p_uan_enc end)
  on conflict (application_id) do update set details = excluded.details,
    uan_enc = case when p_details->'employment'->>'fresher' = 'yes' then null else coalesce(p_uan_enc, r.uan_enc) end,
    updated_at = now();
end $$;

create or replace function public.site_candidate_save_verification(p_gate text, p_token text, p_session text,
  p_ip_hash text, p_details jsonb, p_aadhaar_last4 text, p_pan_enc text, p_passport_enc text, p_voter_id_enc text,
  p_dl_enc text, p_consent boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; v site.application_verification;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  if site.effective_stage(a) <> 'offer_accepted' then raise exception 'not_available' using errcode = 'P0001'; end if;
  select * into v from site.application_verification where application_id = a.id;
  if v.locked_at is not null then raise exception 'locked' using errcode = 'P0001'; end if;
  if p_aadhaar_last4 is null or p_aadhaar_last4 !~ '^[0-9]{4}$' then
    raise exception 'aadhaar_last4' using errcode = '22023';
  end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object' or p_consent is not true
     or (p_pan_enc is not null and not site.is_cipher(p_pan_enc))
     or (p_passport_enc is not null and not site.is_cipher(p_passport_enc))
     or (p_voter_id_enc is not null and not site.is_cipher(p_voter_id_enc))
     or (p_dl_enc is not null and not site.is_cipher(p_dl_enc)) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if coalesce(p_pan_enc, v.pan_enc) is null then raise exception 'pan_required' using errcode = '22023'; end if;
  insert into site.application_verification (application_id, details, aadhaar_last4, pan_enc, passport_enc,
      voter_id_enc, dl_enc, consent_at)
    values (a.id, p_details, p_aadhaar_last4, coalesce(p_pan_enc, v.pan_enc), coalesce(p_passport_enc, v.passport_enc),
      coalesce(p_voter_id_enc, v.voter_id_enc), coalesce(p_dl_enc, v.dl_enc), now())
  on conflict (application_id) do update set details = excluded.details, aadhaar_last4 = excluded.aadhaar_last4,
    pan_enc = excluded.pan_enc, passport_enc = excluded.passport_enc, voter_id_enc = excluded.voter_id_enc,
    dl_enc = excluded.dl_enc, consent_at = now(), updated_at = now();
end $$;

-- Issues a unique, random object name; /api/applications/documents uploads into it within 10 minutes
-- and then confirms it.
create or replace function public.site_candidate_document_slot(p_gate text, p_token text, p_session text,
  p_ip_hash text, p_kind text, p_ext text, p_size int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; did uuid; p text := encode(extensions.gen_random_bytes(16), 'hex') || '.' || p_ext;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  if site.effective_stage(a) <> 'offer_accepted' then raise exception 'not_available' using errcode = 'P0001'; end if;
  if exists (select 1 from site.application_verification where application_id = a.id and locked_at is not null) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  if p_ext is null or p_ext not in ('pdf', 'jpg', 'png') or p_size is null or p_size not between 1 and 4194304 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if (select count(*) from site.application_documents where application_id = a.id and kind = p_kind) >= 5
     or (select count(*) from site.application_documents where application_id = a.id) >= 30 then
    raise exception 'too_many_files' using errcode = 'P0001';
  end if;
  insert into site.application_documents (application_id, kind, path, size_bytes)
    values (a.id, p_kind, p, p_size) returning id into did;
  return jsonb_build_object('id', did, 'path', p);
end $$;

create or replace function public.site_candidate_document_confirm(p_gate text, p_token text, p_session text,
  p_ip_hash text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  update site.application_documents d set confirmed_at = now()
   where d.id = p_id and d.application_id = a.id and d.confirmed_at is null
     and exists (select 1 from storage.objects o where o.bucket_id = 'candidate-documents' and o.name = d.path);
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

create or replace function public.site_candidate_document_delete(p_gate text, p_token text, p_session text,
  p_ip_hash text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  if exists (select 1 from site.application_verification where application_id = a.id and locked_at is not null) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  delete from site.application_documents where id = p_id and application_id = a.id;
end $$;

-- Storage policy helpers.
create or replace function public.site_document_slot_open(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from site.application_documents
                  where path = p_name and confirmed_at is null and created_at > now() - interval '10 minutes')
$$;

create or replace function public.site_file_purge_pending(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from site.resume_purge_queue where bucket = p_bucket and path = p_name)
$$;

-- ---------------------------------------------------------------- file purge (cron + dashboard)

create or replace function public.site_purge_files_list(p_gate text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  return coalesce((select jsonb_agg(jsonb_build_object('bucket', bucket, 'path', path))
                     from (select bucket, path from site.resume_purge_queue order by queued_at limit 500) q), '[]');
end $$;

-- Only forgets paths whose object is really gone from Storage.
create or replace function site.forget_purged(p_paths text[]) returns void
language sql volatile set search_path = '' as $$
  delete from site.resume_purge_queue q
   where q.path = any(p_paths)
     and not exists (select 1 from storage.objects o where o.bucket_id = q.bucket and o.name = q.path)
$$;

create or replace function public.site_purge_files_done(p_gate text, p_paths text[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  perform site.forget_purged(p_paths);
end $$;

create or replace function public.site_admin_resume_purge_done(p_paths text[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  perform site.forget_purged(p_paths);
end $$;

-- ---------------------------------------------------------------- retention

create or replace function site.purge_expired() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare cutoff timestamptz; ids uuid[]; n_att int; n_app int;
begin
  cutoff := now() - make_interval(months => (select retention_months from site.config));
  select coalesce(array_agg(id), '{}') into ids from site.job_applications where created_at < cutoff;
  insert into site.resume_purge_queue (path)
    select resume_path from site.job_applications where id = any(ids) and resume_path is not null
    on conflict do nothing;
  delete from screening.attempts where started_at < cutoff or application_id = any(ids);
  get diagnostics n_att = row_count;
  -- Cascades to stage 2/3 rows, sessions and document rows (whose files are queued by trigger).
  delete from site.job_applications where id = any(ids);
  get diagnostics n_app = row_count;
  delete from site.application_documents where confirmed_at is null and created_at < now() - interval '1 day';
  delete from site.candidate_sessions where expires_at < now();
  delete from site.sensitive_access_log where created_at < cutoff;
  delete from site.rate_events where created_at < now() - interval '2 days';
  return jsonb_build_object('cutoff', cutoff, 'applications', n_app, 'attempts', n_att);
end $$;

-- ---------------------------------------------------------------- status sync with the screening dashboard

-- Screening review (new/shortlisted/rejected) never downgrades an offer; only a rejection overrides it.
create or replace function screening.sync_application_status(p_email_norm text, p_review text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare mapped text;
begin
  mapped := case p_review
    when 'shortlisted' then 'shortlisted'
    when 'rejected' then 'rejected'
    when 'new' then 'contacted'
    else null end;
  if mapped is null or p_email_norm is null then return; end if;
  update site.job_applications
     set status = mapped, updated_at = now()
   where site.norm_email(email) = p_email_norm
     and not (mapped <> 'rejected' and status in ('offered', 'offer_accepted'));
end $$;

create or replace function screening.sync_review_from_application(p_email text, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare mapped text;
begin
  mapped := case p_status
    when 'shortlisted' then 'shortlisted'
    when 'offered' then 'shortlisted'
    when 'offer_accepted' then 'shortlisted'
    when 'rejected' then 'rejected'
    when 'new' then 'new'
    when 'contacted' then 'new'
    else null end;
  if mapped is null then return; end if;
  update screening.attempts
     set review_status = mapped, reviewed_at = now()
   where email_norm = screening.norm_email(p_email);
end $$;

-- ---------------------------------------------------------------- admin RPCs

create or replace function public.site_admin_set_application(p_id uuid, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare em text;
begin
  perform site.require_admin();
  if p_status not in ('new', 'contacted', 'shortlisted', 'offered', 'offer_accepted', 'rejected')
     or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update site.job_applications
     set offered_at = case when p_status in ('offered', 'offer_accepted') and status not in ('offered', 'offer_accepted')
                           then now() else offered_at end,
         offer_accepted_at = case when p_status = 'offer_accepted' and status <> 'offer_accepted'
                                  then now() else offer_accepted_at end,
         status = p_status, admin_notes = nullif(btrim(p_notes), ''), updated_at = now()
   where id = p_id
   returning email into em;
  perform screening.sync_review_from_application(em, p_status);
end $$;

create or replace function public.site_admin_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare enq jsonb; apps jsonb; jobs jsonb; scr jsonb; scr_ok boolean := false; purge jsonb; docs jsonb;
begin
  perform site.require_admin();

  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'createdAt', e.created_at, 'name', e.name,
      'email', e.email, 'company', e.company, 'message', e.message,
      'status', coalesce(r.status, 'new'), 'adminNotes', r.admin_notes) order by e.created_at desc), '[]')
    into enq from public.enquiries e left join site.enquiry_reviews r on r.enquiry_id = e.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
      'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email, 'emailNorm', site.norm_email(a.email),
      'phone', a.phone, 'linkedin', a.linkedin, 'resumeUrl', a.resume_url, 'resumePath', a.resume_path,
      'osPreference', a.os_preference, 'profile', site.profile_json(a),
      'offeredAt', a.offered_at, 'offerAcceptedAt', a.offer_accepted_at,
      'references', (select jsonb_build_object('submittedAt', r.submitted_at, 'locked', r.locked_at is not null)
                       from site.application_references r where r.application_id = a.id),
      'verification', (select jsonb_build_object('submittedAt', v.submitted_at, 'locked', v.locked_at is not null)
                         from site.application_verification v where v.application_id = a.id),
      'documentCount', (select count(*) from site.application_documents d
                         where d.application_id = a.id and d.confirmed_at is not null),
      'note', a.note, 'status', a.status, 'adminNotes', a.admin_notes) order by a.created_at desc), '[]')
    into apps from site.job_applications a join site.job_postings j on j.id = a.job_id;

  select coalesce(jsonb_agg(site.job_json(j) order by j.sort_order, j.created_at desc), '[]')
    into jobs from site.job_postings j;

  if to_regclass('screening.attempts') is not null and to_regclass('screening.config') is not null then
    begin
      execute $q$
        select coalesce(jsonb_object_agg(a.email_norm, jsonb_build_object('status', a.status, 'pct', a.pct,
            'passed', a.status not in ('in_progress', 'voided') and a.pct >= c.pass_pct, 'finishedAt', a.finished_at)), '{}')
          from screening.attempts a cross join screening.config c
      $q$ into scr;
      scr_ok := true;
    exception when others then
      scr := '{}'; scr_ok := false;
    end;
  end if;

  select coalesce(jsonb_agg(path), '[]') into purge from site.resume_purge_queue where bucket = 'job-resumes';
  select coalesce(jsonb_agg(path), '[]') into docs from site.resume_purge_queue where bucket = 'candidate-documents';

  return jsonb_build_object('enquiries', enq, 'applications', apps, 'jobs', jobs,
    'screening', jsonb_build_object('available', scr_ok, 'byEmail', coalesce(scr, '{}')),
    'resumePurge', purge, 'documentPurge', docs, 'retentionMonths', (select retention_months from site.config));
end $$;

-- Stage 2/3 for one application (admin detail view). Sensitive identifiers are reported as on file /
-- not on file only; the plaintext comes from /api/admin/reveal.
create or replace function public.site_admin_application_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r site.application_references; v site.application_verification;
begin
  perform site.require_admin();
  select * into r from site.application_references where application_id = p_id;
  select * into v from site.application_verification where application_id = p_id;
  return jsonb_build_object(
    'references', case when r.application_id is null then null else jsonb_build_object(
      'details', r.details, 'hasUan', r.uan_enc is not null, 'submittedAt', r.submitted_at,
      'updatedAt', r.updated_at, 'lockedAt', r.locked_at) end,
    'verification', case when v.application_id is null then null else jsonb_build_object(
      'details', v.details, 'aadhaarLast4', v.aadhaar_last4,
      'has', jsonb_build_object('pan', v.pan_enc is not null, 'passport', v.passport_enc is not null,
        'voterId', v.voter_id_enc is not null, 'dl', v.dl_enc is not null),
      'consentAt', v.consent_at, 'submittedAt', v.submitted_at, 'updatedAt', v.updated_at, 'lockedAt', v.locked_at) end,
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'path', d.path,
        'sizeBytes', d.size_bytes, 'uploadedAt', d.created_at) order by d.kind, d.created_at)
      from site.application_documents d where d.application_id = p_id and d.confirmed_at is not null), '[]'));
end $$;

-- Lock (mark reviewed) or unlock stage 2 or 3; a locked stage cannot be edited by the candidate.
create or replace function public.site_admin_lock_stage(p_id uuid, p_stage int, p_locked boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  if p_stage = 2 then
    update site.application_references set locked_at = case when p_locked then now() end where application_id = p_id;
  elsif p_stage = 3 then
    update site.application_verification set locked_at = case when p_locked then now() end where application_id = p_id;
  else
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- Ciphertext for one sensitive field, for /api/admin/reveal (which holds the key). Every call is logged.
-- `binding` is the application's tracking hash, used as AES-GCM associated data.
drop function if exists public.site_admin_sensitive_cipher(uuid, text);
create or replace function public.site_admin_sensitive_cipher(p_id uuid, p_field text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare c text;
begin
  perform site.require_admin();
  if p_field = 'uan' then
    select uan_enc into c from site.application_references where application_id = p_id;
  elsif p_field in ('pan', 'passport', 'voterId', 'dl') then
    select case p_field when 'pan' then pan_enc when 'passport' then passport_enc
                        when 'voterId' then voter_id_enc else dl_enc end
      into c from site.application_verification where application_id = p_id;
  else
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if c is null then return null; end if;
  insert into site.sensitive_access_log (admin_email, application_id, field)
    values ((select lower(email) from auth.users where id = auth.uid()), p_id, p_field);
  return jsonb_build_object('cipher', c, 'binding', (select tracking_hash from site.job_applications where id = p_id));
end $$;

-- Screening dashboard: same as 20261112100000 plus the stage 1 profile and hiring status.
create or replace function public.js_admin_list(p_include_all boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r screening.attempts; cfg screening.config; out jsonb;
begin
  perform screening.require_admin();
  select * into cfg from screening.config;
  for r in select * from screening.attempts
            where status = 'in_progress' and now() > deadline_at + make_interval(secs => cfg.grace_seconds) for update loop
    perform screening.current_section(r);
  end loop;

  select coalesce(jsonb_agg(row order by (row->>'pct')::numeric desc nulls last), '[]') into out from (
    select jsonb_build_object(
      'id', a.id, 'name', a.name, 'email', a.email, 'phone', a.phone, 'linkedin', a.linkedin,
      'osPreference', (l.ja).os_preference, 'profile', site.profile_json(l.ja), 'applicationStatus', (l.ja).status,
      'status', a.status, 'startedAt', a.started_at, 'finishedAt', a.finished_at,
      'voidReason', a.void_reason, 'voidedAt', a.voided_at,
      'timeTakenS', extract(epoch from (coalesce(a.finished_at, now()) - a.started_at))::int,
      'score', a.score, 'maxScore', a.max_score, 'pct', a.pct,
      'passed', a.status not in ('in_progress', 'voided') and a.pct >= cfg.pass_pct,
      'telemetry', a.telemetry, 'reviewStatus', a.review_status, 'reviewNotes', a.review_notes,
      'sections', (select jsonb_agg(jsonb_build_object(
          'code', s.section_code, 'title', sec.title, 'autoScored', sec.auto_scored, 'late', s.late,
          'timeUsedS', extract(epoch from (s.submitted_at - s.started_at))::int,
          'score', (select sum(points) from screening.attempt_items i where i.attempt_id = a.id and i.section_code = s.section_code),
          'maxScore', (select sum(max_points) from screening.attempt_items i where i.attempt_id = a.id and i.section_code = s.section_code)
        ) order by s.ord)
        from screening.attempt_sections s join screening.sections sec on sec.code = s.section_code where s.attempt_id = a.id),
      'written', (select jsonb_agg(jsonb_build_object('prompt', i.display->>'prompt', 'answer', i.response #>> '{}') order by i.pos)
        from screening.attempt_items i where i.attempt_id = a.id and i.kind = 'free')
    ) as row
    from screening.attempts a
    left join lateral (select x as ja from site.job_applications x
                        where x.id = a.application_id or (a.application_id is null and site.norm_email(x.email) = a.email_norm)
                        order by x.created_at desc limit 1) l on true
    where p_include_all or (a.status not in ('in_progress', 'voided') and a.pct >= cfg.pass_pct)
  ) x;
  return jsonb_build_object('passPct', cfg.pass_pct, 'candidates', out);
end $$;

-- ---------------------------------------------------------------- storage (private documents)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('candidate-documents', 'candidate-documents', false, 4194304, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists site_docs_insert_slot on storage.objects;
drop policy if exists site_docs_admin_read on storage.objects;
drop policy if exists site_docs_admin_delete on storage.objects;
drop policy if exists site_files_purge_delete on storage.objects;
drop policy if exists site_files_purge_select on storage.objects;
create policy site_docs_insert_slot on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'candidate-documents' and public.site_document_slot_open(name));
create policy site_docs_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'candidate-documents' and public.site_is_admin());
create policy site_docs_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'candidate-documents' and public.site_is_admin());
-- Lets the server's file purge (publishable key) delete files already queued for deletion, and nothing else.
-- The Storage API deletes with RETURNING, which also needs a select policy; it applies only while
-- Storage runs a delete, so queued files can't be listed or downloaded with the publishable key.
create policy site_files_purge_delete on storage.objects for delete to anon
  using (bucket_id in ('job-resumes', 'candidate-documents') and public.site_file_purge_pending(bucket_id, name));
create policy site_files_purge_select on storage.objects for select to anon
  using (bucket_id in ('job-resumes', 'candidate-documents')
         and storage.operation() in ('storage.object.delete', 'storage.object.delete_many')
         and public.site_file_purge_pending(bucket_id, name));

-- ---------------------------------------------------------------- privileges

revoke all on all functions in schema site from public, anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text, text, jsonb, boolean)',
    'public.site_application_status(text, text, text)',
    'public.site_candidate_login(text, text, text, text)',
    'public.site_candidate_logout(text, text)',
    'public.site_candidate_data(text, text, text, text)',
    'public.site_candidate_accept_offer(text, text, text, text)',
    'public.site_candidate_save_references(text, text, text, text, jsonb, text)',
    'public.site_candidate_save_verification(text, text, text, text, jsonb, text, text, text, text, text, boolean)',
    'public.site_candidate_document_slot(text, text, text, text, text, text, int)',
    'public.site_candidate_document_confirm(text, text, text, text, uuid)',
    'public.site_candidate_document_delete(text, text, text, text, uuid)',
    'public.site_document_slot_open(text)',
    'public.site_file_purge_pending(text, text)',
    'public.site_purge_files_list(text)',
    'public.site_purge_files_done(text, text[])',
    'public.site_admin_resume_purge_done(text[])',
    'public.site_admin_set_application(uuid, text, text)',
    'public.site_admin_data()',
    'public.site_admin_application_detail(uuid)',
    'public.site_admin_lock_stage(uuid, int, boolean)',
    'public.site_admin_sensitive_cipher(uuid, text)',
    'public.js_admin_list(boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

grant execute on function public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text, text, jsonb, boolean) to anon;
grant execute on function public.site_application_status(text, text, text) to anon;
grant execute on function public.site_candidate_login(text, text, text, text) to anon;
grant execute on function public.site_candidate_logout(text, text) to anon;
grant execute on function public.site_candidate_data(text, text, text, text) to anon;
grant execute on function public.site_candidate_accept_offer(text, text, text, text) to anon;
grant execute on function public.site_candidate_save_references(text, text, text, text, jsonb, text) to anon;
grant execute on function public.site_candidate_save_verification(text, text, text, text, jsonb, text, text, text, text, text, boolean) to anon;
grant execute on function public.site_candidate_document_slot(text, text, text, text, text, text, int) to anon;
grant execute on function public.site_candidate_document_confirm(text, text, text, text, uuid) to anon;
grant execute on function public.site_candidate_document_delete(text, text, text, text, uuid) to anon;
grant execute on function public.site_document_slot_open(text) to anon, authenticated;
grant execute on function public.site_file_purge_pending(text, text) to anon;
grant execute on function public.site_purge_files_list(text) to anon;
grant execute on function public.site_purge_files_done(text, text[]) to anon;
grant execute on function public.site_admin_resume_purge_done(text[]) to authenticated;
grant execute on function public.site_admin_set_application(uuid, text, text) to authenticated;
grant execute on function public.site_admin_data() to authenticated;
grant execute on function public.site_admin_application_detail(uuid) to authenticated;
grant execute on function public.site_admin_lock_stage(uuid, int, boolean) to authenticated;
grant execute on function public.site_admin_sensitive_cipher(uuid, text) to authenticated;
grant execute on function public.js_admin_list(boolean) to authenticated;
