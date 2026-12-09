-- Website jobs board, job applications, enquiry review and the /admin dashboard.
-- Everything lives in the private `site` schema (not exposed by the Data API). The only entry
-- points are the public.site_* SECURITY DEFINER functions below:
--   * public read functions (anon) return published job postings only;
--   * submit functions (anon) require the Next.js server's gate secret, so the publishable key
--     alone cannot bypass Turnstile / validation / rate limits;
--   * admin functions (authenticated) require a confirmed email on site.admins.
-- Independent of the screening schema (20261028100000_*): this migration does not reference it
-- directly, so it can be pushed on its own. The admin dashboard reads screening results only
-- through a guarded dynamic query when that schema exists.

create schema if not exists site;
revoke all on schema site from public;
revoke all on schema site from anon, authenticated;

-- ---------------------------------------------------------------- tables

create table site.config (
  id boolean primary key default true check (id),
  gate_hash text not null,
  max_enquiries_per_ip_hour int not null default 5,
  max_applications_per_ip_hour int not null default 5
);

create table site.admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create table site.job_postings (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  title text not null check (length(title) between 3 and 140),
  location text not null default '' check (length(location) <= 140),
  employment_type text not null default '' check (length(employment_type) <= 80),
  summary text not null default '' check (length(summary) <= 600),
  -- Plain text: "## " starts a heading, "- " a bullet; rendered as text (never as HTML).
  body text not null default '' check (length(body) <= 20000),
  screening_url text check (screening_url is null or screening_url ~ '^https://[^\s]+$'),
  published boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table site.job_applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references site.job_postings(id) on delete restrict,
  name text not null,
  email text not null,
  phone text not null,
  linkedin text,
  resume_url text,
  resume_path text unique,
  note text,
  consent_at timestamptz not null,
  ip_hash text,
  user_agent text,
  status text not null default 'new' check (status in ('new', 'contacted', 'shortlisted', 'rejected')),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index job_applications_job_email_idx on site.job_applications (job_id, lower(email));

create table site.enquiry_reviews (
  enquiry_id bigint primary key references public.enquiries(id) on delete cascade,
  status text not null default 'new' check (status in ('new', 'contacted', 'shortlisted', 'rejected')),
  admin_notes text,
  updated_at timestamptz not null default now()
);

create table site.rate_events (
  kind text not null,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index rate_events_lookup_idx on site.rate_events (kind, ip_hash, created_at);

do $$
declare t text;
begin
  foreach t in array array['config', 'admins', 'job_postings', 'job_applications', 'enquiry_reviews', 'rate_events'] loop
    execute format('alter table site.%I enable row level security', t);
    execute format('revoke all on site.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- Rotate by updating site.config.gate_hash = sha256 hex of the new SITE_GATE_SECRET.
insert into site.config (id, gate_hash) values (true, '7af4861a821efc8567908995405cd73a2185ff6f74c44ef0ca64bf6c7a5d5cbd')
  on conflict (id) do update set gate_hash = excluded.gate_hash;
insert into site.admins (email) values ('parthsagar@cognaitive.in') on conflict do nothing;

-- Enquiries were only ever written by the server; nobody but admins (via RPC) may read them.
revoke all on table public.enquiries from anon, authenticated;
do $$
begin
  if to_regclass('public.enquiries_id_seq') is not null then
    revoke all on sequence public.enquiries_id_seq from anon, authenticated;
  end if;
end $$;

-- ---------------------------------------------------------------- helpers

create or replace function site.check_gate(p_gate text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_gate is null or length(p_gate) < 32
     or encode(sha256(convert_to(p_gate, 'UTF8')), 'hex') is distinct from (select gate_hash from site.config) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function site.hit_rate(p_kind text, p_ip_hash text, p_max int) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if (select count(*) from site.rate_events
       where kind = p_kind and ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= p_max then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into site.rate_events (kind, ip_hash) values (p_kind, p_ip_hash);
  delete from site.rate_events where created_at < now() - interval '2 days';
end $$;

create or replace function site.valid_email(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and length(p) <= 320 and p ~ '^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$'
$$;

-- Same normalisation as the screening test, so applicants can be matched to their attempt.
create or replace function site.norm_email(p text) returns text
language sql immutable set search_path = '' as $$
  select case when split_part(l, '@', 2) in ('gmail.com', 'googlemail.com')
           then replace(split_part(split_part(l, '@', 1), '+', 1), '.', '') || '@gmail.com'
           else split_part(split_part(l, '@', 1), '+', 1) || '@' || split_part(l, '@', 2) end
  from (select lower(btrim(p)) as l) s
$$;

create or replace function public.site_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join site.admins a on a.email = lower(u.email)
     where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;

create or replace function site.require_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not public.site_is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
end $$;

create or replace function site.job_json(j site.job_postings) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', j.id, 'slug', j.slug, 'title', j.title, 'location', j.location,
    'employmentType', j.employment_type, 'summary', j.summary, 'body', j.body,
    'screeningUrl', j.screening_url, 'published', j.published, 'sortOrder', j.sort_order,
    'createdAt', j.created_at, 'updatedAt', j.updated_at)
$$;

-- ---------------------------------------------------------------- public reads

create or replace function public.site_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'title', title, 'location', location,
      'employmentType', employment_type, 'summary', summary) order by sort_order, created_at desc), '[]')
    from site.job_postings where published
$$;

create or replace function public.site_job(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select site.job_json(j) - 'id' - 'published' - 'sortOrder'
    from site.job_postings j where j.slug = p_slug and j.published
$$;

-- ---------------------------------------------------------------- submissions (via Next.js server)

create or replace function public.site_submit_enquiry(p_gate text, p_name text, p_email text,
  p_company text, p_message text, p_ip_hash text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  p_name := btrim(coalesce(p_name, '')); p_email := lower(btrim(coalesce(p_email, '')));
  p_company := nullif(btrim(coalesce(p_company, '')), ''); p_message := btrim(coalesce(p_message, ''));
  if length(p_name) not between 1 and 200 or not site.valid_email(p_email)
     or length(coalesce(p_company, '')) > 200 or length(p_message) not between 1 and 5000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  perform site.hit_rate('enquiry', p_ip_hash, (select max_enquiries_per_ip_hour from site.config));
  insert into public.enquiries (name, email, company, message) values (p_name, p_email, p_company, p_message);
end $$;

-- Returns {id, resumePath, screeningUrl}. resumePath is set only when p_resume_ext is given; the
-- server then uploads the file to that exact path within 15 minutes (see storage policy below).
create or replace function public.site_submit_application(p_gate text, p_job_slug text, p_name text,
  p_email text, p_phone text, p_linkedin text, p_resume_url text, p_resume_ext text, p_note text,
  p_consent boolean, p_ip_hash text, p_user_agent text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare j site.job_postings; app_id uuid := gen_random_uuid(); path text;
begin
  perform site.check_gate(p_gate);
  select * into j from site.job_postings where slug = p_job_slug and published;
  if j.id is null then raise exception 'job_not_found' using errcode = 'P0002'; end if;

  p_name := btrim(coalesce(p_name, '')); p_email := lower(btrim(coalesce(p_email, '')));
  p_phone := btrim(coalesce(p_phone, '')); p_linkedin := nullif(btrim(coalesce(p_linkedin, '')), '');
  p_resume_url := nullif(btrim(coalesce(p_resume_url, '')), ''); p_note := nullif(btrim(coalesce(p_note, '')), '');
  if length(p_name) not between 2 and 120 or not site.valid_email(p_email)
     or p_phone !~ '^\+?[0-9 ()-]{8,20}$' or length(regexp_replace(p_phone, '\D', '', 'g')) not between 8 and 15
     or (p_linkedin is not null and (length(p_linkedin) > 300 or p_linkedin !~ '^https://([a-z]{2,3}\.)?linkedin\.com/[^\s]+$'))
     or (p_resume_url is not null and (length(p_resume_url) > 500 or p_resume_url !~ '^https://[^\s]+$'))
     or (p_resume_ext is not null and p_resume_ext not in ('pdf', 'doc', 'docx'))
     or (p_resume_url is null and p_resume_ext is null)
     or length(coalesce(p_note, '')) > 2000 or p_consent is not true then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if exists (select 1 from site.job_applications where job_id = j.id and lower(email) = p_email) then
    raise exception 'already_applied' using errcode = 'P0001';
  end if;
  perform site.hit_rate('application', p_ip_hash, (select max_applications_per_ip_hour from site.config));

  if p_resume_ext is not null then path := j.slug || '/' || app_id || '.' || p_resume_ext; end if;
  insert into site.job_applications (id, job_id, name, email, phone, linkedin, resume_url, resume_path,
      note, consent_at, ip_hash, user_agent)
    values (app_id, j.id, p_name, p_email, p_phone, p_linkedin, p_resume_url, path, p_note, now(),
      p_ip_hash, left(p_user_agent, 300));
  return jsonb_build_object('id', app_id, 'resumePath', path, 'screeningUrl', j.screening_url);
end $$;

-- Storage policy helper: an upload is allowed only to a freshly issued, unique application path.
create or replace function public.site_resume_slot_open(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from site.job_applications
                  where resume_path = p_name and created_at > now() - interval '15 minutes')
$$;

-- ---------------------------------------------------------------- admin RPCs (dashboard)

create or replace function public.site_admin_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('isAdmin', public.site_is_admin())
$$;

create or replace function public.site_admin_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare enq jsonb; apps jsonb; jobs jsonb; scr jsonb; scr_ok boolean := false;
begin
  perform site.require_admin();

  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'createdAt', e.created_at, 'name', e.name,
      'email', e.email, 'company', e.company, 'message', e.message,
      'status', coalesce(r.status, 'new'), 'adminNotes', r.admin_notes) order by e.created_at desc), '[]')
    into enq from public.enquiries e left join site.enquiry_reviews r on r.enquiry_id = e.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
      'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email, 'emailNorm', site.norm_email(a.email),
      'phone', a.phone, 'linkedin', a.linkedin, 'resumeUrl', a.resume_url, 'resumePath', a.resume_path,
      'note', a.note, 'status', a.status, 'adminNotes', a.admin_notes) order by a.created_at desc), '[]')
    into apps from site.job_applications a join site.job_postings j on j.id = a.job_id;

  select coalesce(jsonb_agg(site.job_json(j) order by j.sort_order, j.created_at desc), '[]')
    into jobs from site.job_postings j;

  -- Screening results (separate project, read-only): keyed by normalised email.
  if to_regclass('screening.attempts') is not null and to_regclass('screening.config') is not null then
    begin
      execute $q$
        select coalesce(jsonb_object_agg(a.email_norm, jsonb_build_object('status', a.status, 'pct', a.pct,
            'passed', a.status <> 'in_progress' and a.pct >= c.pass_pct, 'finishedAt', a.finished_at)), '{}')
          from screening.attempts a cross join screening.config c
      $q$ into scr;
      scr_ok := true;
    exception when others then
      scr := '{}'; scr_ok := false;
    end;
  end if;

  return jsonb_build_object('enquiries', enq, 'applications', apps, 'jobs', jobs,
    'screening', jsonb_build_object('available', scr_ok, 'byEmail', coalesce(scr, '{}')));
end $$;

create or replace function public.site_admin_set_enquiry(p_id bigint, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  if p_status not in ('new', 'contacted', 'shortlisted', 'rejected') or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if not exists (select 1 from public.enquiries where id = p_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into site.enquiry_reviews (enquiry_id, status, admin_notes, updated_at)
    values (p_id, p_status, nullif(btrim(p_notes), ''), now())
    on conflict (enquiry_id) do update set status = excluded.status, admin_notes = excluded.admin_notes, updated_at = now();
end $$;

create or replace function public.site_admin_delete_enquiry(p_id bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  delete from public.enquiries where id = p_id;
end $$;

create or replace function public.site_admin_set_application(p_id uuid, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  if p_status not in ('new', 'contacted', 'shortlisted', 'rejected') or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update site.job_applications set status = p_status, admin_notes = nullif(btrim(p_notes), ''), updated_at = now()
   where id = p_id;
end $$;

-- The dashboard removes the resume object from Storage first (admin delete policy), then calls this.
create or replace function public.site_admin_delete_application(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  delete from site.job_applications where id = p_id;
end $$;

create or replace function public.site_admin_save_job(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare jid uuid;
begin
  perform site.require_admin();
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_input' using errcode = '22023'; end if;
  if p ? 'id' and nullif(p->>'id', '') is not null then
    update site.job_postings set
        slug = p->>'slug', title = p->>'title', location = coalesce(p->>'location', ''),
        employment_type = coalesce(p->>'employmentType', ''), summary = coalesce(p->>'summary', ''),
        body = coalesce(p->>'body', ''), screening_url = nullif(btrim(coalesce(p->>'screeningUrl', '')), ''),
        published = coalesce((p->>'published')::boolean, false), sort_order = coalesce((p->>'sortOrder')::int, 0),
        updated_at = now()
      where id = (p->>'id')::uuid returning id into jid;
    if jid is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  else
    insert into site.job_postings (slug, title, location, employment_type, summary, body, screening_url, published, sort_order)
      values (p->>'slug', p->>'title', coalesce(p->>'location', ''), coalesce(p->>'employmentType', ''),
        coalesce(p->>'summary', ''), coalesce(p->>'body', ''), nullif(btrim(coalesce(p->>'screeningUrl', '')), ''),
        coalesce((p->>'published')::boolean, false), coalesce((p->>'sortOrder')::int, 0))
      returning id into jid;
  end if;
  return jid;
end $$;

create or replace function public.site_admin_delete_job(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  if exists (select 1 from site.job_applications where job_id = p_id) then
    raise exception 'job_has_applications' using errcode = 'P0001';
  end if;
  delete from site.job_postings where id = p_id;
end $$;

-- ---------------------------------------------------------------- storage (private resumes)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-resumes', 'job-resumes', false, 5242880, array[
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy site_resumes_insert_slot on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'job-resumes' and public.site_resume_slot_open(name));
create policy site_resumes_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'job-resumes' and public.site_is_admin());
create policy site_resumes_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'job-resumes' and public.site_is_admin());

-- ---------------------------------------------------------------- privileges

revoke all on all functions in schema site from public, anon, authenticated;

revoke all on function public.site_is_admin() from public, anon, authenticated;
revoke all on function public.site_jobs() from public, anon, authenticated;
revoke all on function public.site_job(text) from public, anon, authenticated;
revoke all on function public.site_submit_enquiry(text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.site_resume_slot_open(text) from public, anon, authenticated;
revoke all on function public.site_admin_me() from public, anon, authenticated;
revoke all on function public.site_admin_data() from public, anon, authenticated;
revoke all on function public.site_admin_set_enquiry(bigint, text, text) from public, anon, authenticated;
revoke all on function public.site_admin_delete_enquiry(bigint) from public, anon, authenticated;
revoke all on function public.site_admin_set_application(uuid, text, text) from public, anon, authenticated;
revoke all on function public.site_admin_delete_application(uuid) from public, anon, authenticated;
revoke all on function public.site_admin_save_job(jsonb) from public, anon, authenticated;
revoke all on function public.site_admin_delete_job(uuid) from public, anon, authenticated;

grant execute on function public.site_jobs() to anon, authenticated;
grant execute on function public.site_job(text) to anon, authenticated;
grant execute on function public.site_submit_enquiry(text, text, text, text, text, text) to anon;
grant execute on function public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text) to anon;
grant execute on function public.site_resume_slot_open(text) to anon, authenticated;
grant execute on function public.site_is_admin() to authenticated;
grant execute on function public.site_admin_me() to authenticated;
grant execute on function public.site_admin_data() to authenticated;
grant execute on function public.site_admin_set_enquiry(bigint, text, text) to authenticated;
grant execute on function public.site_admin_delete_enquiry(bigint) to authenticated;
grant execute on function public.site_admin_set_application(uuid, text, text) to authenticated;
grant execute on function public.site_admin_delete_application(uuid) to authenticated;
grant execute on function public.site_admin_save_job(jsonb) to authenticated;
grant execute on function public.site_admin_delete_job(uuid) to authenticated;
