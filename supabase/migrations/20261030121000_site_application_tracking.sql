-- Candidate progress page (/applications/<token>).
-- site_submit_application now also issues a random 32-byte tracking token; only its SHA-256 is stored.
-- public.site_application_status (gate + per-IP rate limit, called by the Next.js server only)
-- returns candidate-safe fields for a token: role, applied date, coarse stage and whether the
-- screening test was taken. Never scores, pass/fail, telemetry, notes or contact details.
-- Applications submitted before this migration have no token (none existed in production).

create extension if not exists pgcrypto with schema extensions;

alter table site.job_applications add column tracking_hash text unique
  check (tracking_hash is null or tracking_hash ~ '^[0-9a-f]{64}$');
alter table site.config add column max_status_lookups_per_ip_hour int not null default 60;

create or replace function site.sha256_hex(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex')
$$;

-- Same as 20261028120000 plus the tracking token (returned once as trackingToken).
create or replace function public.site_submit_application(p_gate text, p_job_slug text, p_name text,
  p_email text, p_phone text, p_linkedin text, p_resume_url text, p_resume_ext text, p_note text,
  p_consent boolean, p_ip_hash text, p_user_agent text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare j site.job_postings; app_id uuid := gen_random_uuid(); path text;
  tok text := encode(extensions.gen_random_bytes(32), 'hex');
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
      note, consent_at, ip_hash, user_agent, tracking_hash)
    values (app_id, j.id, p_name, p_email, p_phone, p_linkedin, p_resume_url, path, p_note, now(),
      p_ip_hash, left(p_user_agent, 300), site.sha256_hex(tok));
  return jsonb_build_object('id', app_id, 'resumePath', path, 'screeningUrl', j.screening_url,
    'trackingToken', tok);
end $$;

-- Returns null for unknown/malformed tokens (the page shows a generic 404). Every call counts
-- against the per-IP limit, valid or not, so tokens cannot be guessed at speed.
create or replace function public.site_application_status(p_gate text, p_token text, p_ip_hash text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; j site.job_postings; scr jsonb;
begin
  perform site.check_gate(p_gate);
  perform site.hit_rate('status', p_ip_hash, (select max_status_lookups_per_ip_hour from site.config));
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into a from site.job_applications where tracking_hash = site.sha256_hex(p_token);
  if not found then return null; end if;
  select * into j from site.job_postings where id = a.job_id;

  -- Screening attempts are keyed by normalised email. Only "taken or not" and a date are exposed;
  -- an abandoned attempt counts as completed once its deadline has passed.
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

  return jsonb_build_object(
    'jobTitle', j.title,
    'appliedAt', a.created_at,
    'stage', case a.status when 'shortlisted' then 'shortlisted' when 'rejected' then 'closed' else 'review' end,
    'screening', coalesce(scr, jsonb_build_object('state',
      case when j.screening_url is not null then 'not_started' else 'not_required' end)),
    'screeningUrl', case when scr is null then j.screening_url end);
end $$;

revoke all on function site.sha256_hex(text) from public, anon, authenticated;
revoke all on function public.site_application_status(text, text, text) from public, anon, authenticated;
grant execute on function public.site_application_status(text, text, text) to anon;
