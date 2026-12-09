-- 1) Candidate test login is bound to a site.job_applications tracking token (hashed).
-- 2) Screening admin review_status and site.job_applications.status stay in sync so
--    /applications/<token> updates when the screening dashboard sets shortlisted/rejected.

alter table screening.attempts
  add column if not exists application_id uuid;

-- Existing shortlisted/rejected screening reviews that never touched job_applications.
update site.job_applications a
   set status = att.review_status, updated_at = now()
  from screening.attempts att
 where site.norm_email(a.email) = att.email_norm
   and att.review_status in ('shortlisted', 'rejected')
   and a.status is distinct from att.review_status;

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
   where site.norm_email(email) = p_email_norm;
end $$;

create or replace function screening.sync_review_from_application(p_email text, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare mapped text;
begin
  mapped := case p_status
    when 'shortlisted' then 'shortlisted'
    when 'rejected' then 'rejected'
    when 'new' then 'new'
    when 'contacted' then 'new'
    else null end;
  if mapped is null then return; end if;
  update screening.attempts
     set review_status = mapped, reviewed_at = now()
   where email_norm = screening.norm_email(p_email);
end $$;

create or replace function public.js_admin_review(p_attempt uuid, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare em text;
begin
  perform screening.require_admin();
  if p_status not in ('new', 'shortlisted', 'rejected') or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update screening.attempts
     set review_status = p_status, review_notes = nullif(btrim(p_notes), ''), reviewed_at = now()
   where id = p_attempt
   returning email_norm into em;
  perform screening.sync_application_status(em, p_status);
end $$;

create or replace function public.site_admin_set_application(p_id uuid, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare em text;
begin
  perform site.require_admin();
  if p_status not in ('new', 'contacted', 'shortlisted', 'rejected') or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update site.job_applications
     set status = p_status, admin_notes = nullif(btrim(p_notes), ''), updated_at = now()
   where id = p_id
   returning email into em;
  perform screening.sync_review_from_application(em, p_status);
end $$;

create or replace function public.site_submit_application(p_gate text, p_job_slug text, p_name text,
  p_email text, p_phone text, p_linkedin text, p_resume_url text, p_resume_ext text, p_note text,
  p_consent boolean, p_ip_hash text, p_user_agent text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare j site.job_postings; app_id uuid := gen_random_uuid(); path text;
  tok text := encode(extensions.gen_random_bytes(32), 'hex');
  test_url text;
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
  if j.screening_url is not null then
    test_url := rtrim(j.screening_url, '/') || '?app=' || tok;
  end if;
  return jsonb_build_object('id', app_id, 'resumePath', path, 'screeningUrl', test_url,
    'trackingToken', tok);
end $$;

create or replace function public.site_application_status(p_gate text, p_token text, p_ip_hash text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; j site.job_postings; scr jsonb; rev text; test_url text; stage text;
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
                                else coalesce(finished_at, deadline_at) end),
               review_status
          from screening.attempts where email_norm = $1
      $q$ into scr, rev using site.norm_email(a.email);
    exception when others then
      scr := null; rev := null;
    end;
  end if;

  -- Either table can carry a hiring decision (mapped enums only: new/contacted/shortlisted/rejected).
  stage := case
    when a.status = 'rejected' or rev = 'rejected' then 'closed'
    when a.status = 'shortlisted' or rev = 'shortlisted' then 'shortlisted'
    else 'review' end;

  if j.screening_url is not null and (scr is null or scr->>'state' <> 'completed') then
    test_url := rtrim(j.screening_url, '/') || '?app=' || p_token;
  end if;

  return jsonb_build_object(
    'jobTitle', j.title,
    'appliedAt', a.created_at,
    'stage', stage,
    'screening', coalesce(scr, jsonb_build_object('state',
      case when j.screening_url is not null then 'not_started' else 'not_required' end)),
    'screeningUrl', test_url);
end $$;

drop function if exists public.js_start(text, text, text, text, text, boolean, text, text);

create or replace function public.js_start(
  p_gate text, p_name text, p_email text, p_phone text, p_linkedin text,
  p_consent boolean, p_ip_hash text, p_user_agent text, p_app_token text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  cfg screening.config;
  token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  total_s int;
  aid uuid;
  app site.job_applications;
  app_id uuid := null;
  existing screening.attempts;
  li_ok boolean;
begin
  perform screening.check_gate(p_gate);
  select * into cfg from screening.config;
  if not cfg.is_open then raise exception 'test_closed' using errcode = 'P0001'; end if;

  p_email := lower(btrim(coalesce(p_email, '')));
  p_app_token := nullif(lower(btrim(coalesce(p_app_token, ''))), '');
  if p_app_token is not null then
    if p_app_token !~ '^[0-9a-f]{64}$' then raise exception 'no_application' using errcode = 'P0001'; end if;
    select * into app from site.job_applications where tracking_hash = site.sha256_hex(p_app_token);
    if not found then raise exception 'no_application' using errcode = 'P0001'; end if;
    if site.norm_email(app.email) is distinct from screening.norm_email(p_email) then
      raise exception 'no_application' using errcode = 'P0001';
    end if;
    app_id := app.id;
    p_name := app.name;
    p_email := lower(btrim(app.email));
    p_phone := app.phone;
    p_linkedin := coalesce(nullif(btrim(coalesce(app.linkedin, '')), ''), p_linkedin);
  end if;

  p_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  p_linkedin := btrim(coalesce(p_linkedin, ''));
  li_ok := p_linkedin ~ '^https://([a-z]{2,3}\.)?linkedin\.com/in/[A-Za-z0-9_%-]{2,100}/?$'
        or (app_id is not null and p_linkedin ~ '^https://([a-z]{2,3}\.)?linkedin\.com/' and length(p_linkedin) <= 200);
  if length(p_name) not between 2 and 100
     or length(p_email) > 254 or p_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
     or length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) not between 10 and 15 or length(p_phone) > 25
     or not li_ok
     or p_consent is not true
     or length(coalesce(p_ip_hash, '')) > 128 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  if p_ip_hash is not null and (select count(*) from screening.attempts
       where ip_hash = p_ip_hash and started_at > now() - interval '1 day') >= cfg.max_starts_per_ip_day then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select * into existing from screening.attempts
   where email_norm = screening.norm_email(p_email) or phone_norm = screening.norm_phone(p_phone)
   order by started_at desc limit 1;
  if found then
    if existing.status = 'in_progress' and app_id is not null
       and screening.norm_email(existing.email) = screening.norm_email(p_email)
       and (existing.application_id is null or existing.application_id = app_id) then
      update screening.attempts
         set token_hash = screening.sha256_hex(token),
             application_id = coalesce(application_id, app_id),
             user_agent = left(p_user_agent, 300)
       where id = existing.id;
      return jsonb_build_object('token', token, 'resumed', true);
    end if;
    raise exception 'already_attempted' using errcode = 'P0001';
  end if;

  select sum(time_limit_s) into total_s from screening.sections;
  begin
    insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin,
                                    consent_at, ip_hash, user_agent, deadline_at, application_id)
    values (screening.sha256_hex(token), p_name, p_email, screening.norm_email(p_email), p_phone,
            screening.norm_phone(p_phone), p_linkedin, now(), p_ip_hash, left(p_user_agent, 300),
            now() + make_interval(secs => total_s + 180), app_id)
    returning id into aid;
  exception when unique_violation then
    raise exception 'already_attempted' using errcode = 'P0001';
  end;
  perform screening.issue_items(aid);

  return jsonb_build_object('token', token, 'resumed', false);
end $$;

revoke all on function public.js_start(text, text, text, text, text, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.js_start(text, text, text, text, text, boolean, text, text, text) to anon;
grant execute on function public.js_admin_review(uuid, text, text) to authenticated;
grant execute on function public.site_admin_set_application(uuid, text, text) to authenticated;
grant execute on function public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text) to anon;
grant execute on function public.site_application_status(text, text, text) to anon;
