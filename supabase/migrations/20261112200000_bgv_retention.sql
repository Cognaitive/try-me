-- 2026-11-12 Background-verification retention split (confirmed by the owner on 12 Nov 2026).
-- Not hired (status 'rejected' or 'offer_declined'): stage 2/3 rows and documents are deleted 90 days after the
--   decision (status_changed_at). Stage 1 keeps the general rule (site.config.retention_months after applying).
-- Hired (status 'joined', admin-set): nothing is deleted while employment_ended_at is null; everything
--   (stage 1/2/3, documents, screening attempts) is deleted retention_months after employment_ended_at.
-- New statuses: 'offer_declined' (candidate "Decline" on their page, or admin for withdrawn / never joined) and
--   'joined'. A joined candidate keeps stage 2/3 access like offer_accepted.

alter table site.job_applications drop constraint if exists job_applications_status_check;
alter table site.job_applications add constraint job_applications_status_check
  check (status in ('new', 'contacted', 'shortlisted', 'offered', 'offer_accepted', 'offer_declined', 'joined', 'rejected'));

alter table site.job_applications
  add column if not exists status_changed_at timestamptz not null default now(),
  add column if not exists employment_ended_at date;

-- Best available estimate for existing rows.
update site.job_applications set status_changed_at = updated_at;

create or replace function site.track_status_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then new.status_changed_at := now(); end if;
  if new.status <> 'joined' then new.employment_ended_at := null; end if;
  return new;
end $$;
drop trigger if exists job_applications_status_change on site.job_applications;
create trigger job_applications_status_change before update on site.job_applications
  for each row execute function site.track_status_change();

-- Date from which the daily job removes this candidate's stage 2/3 data and documents; null while employed.
create or replace function site.bgv_delete_on(a site.job_applications) returns date
language sql stable set search_path = '' as $$
  select case
    when a.status = 'joined' then
      (a.employment_ended_at + make_interval(months => (select retention_months from site.config)))::date
    when a.status in ('rejected', 'offer_declined') then
      least(a.status_changed_at + interval '90 days',
            a.created_at + make_interval(months => (select retention_months from site.config)))::date
    else (a.created_at + make_interval(months => (select retention_months from site.config)))::date
  end
$$;

-- ---------------------------------------------------------------- stages

create or replace function site.effective_stage(a site.job_applications) returns text
language plpgsql stable set search_path = '' as $$
declare rev text;
begin
  if a.status = 'rejected' then return 'closed'; end if;
  if a.status = 'offer_declined' then return 'declined'; end if;
  -- Gates treat a joined candidate like offer_accepted; site_application_status reports 'joined'.
  if a.status = 'joined' then return 'offer_accepted'; end if;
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
    'stage', case when a.status = 'joined' then 'joined' else site.effective_stage(a) end,
    'screening', coalesce(scr, jsonb_build_object('state',
      case when j.screening_url is not null then 'not_started' else 'not_required' end)),
    'screeningUrl', test_url);
end $$;

create or replace function public.site_candidate_decline_offer(p_gate text, p_token text, p_session text, p_ip_hash text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  if a.status <> 'offered' then raise exception 'not_available' using errcode = 'P0001'; end if;
  update site.job_applications set status = 'offer_declined', updated_at = now() where id = a.id;
  delete from site.candidate_sessions where application_id = a.id;
end $$;

-- ---------------------------------------------------------------- status sync with the screening dashboard

-- Screening review never touches a decided offer (declined / joined) and never downgrades an open one.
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
     and status not in ('offer_declined', 'joined')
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
    when 'joined' then 'shortlisted'
    when 'rejected' then 'rejected'
    when 'new' then 'new'
    when 'contacted' then 'new'
    else null end;
  if mapped is null then return; end if;
  update screening.attempts
     set review_status = mapped, reviewed_at = now()
   where email_norm = screening.norm_email(p_email);
end $$;

-- ---------------------------------------------------------------- retention

create or replace function site.purge_expired() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare rm int := (select retention_months from site.config); cutoff timestamptz; ids uuid[]; nh uuid[];
  n_att int; n_app int; n_bgv int;
begin
  cutoff := now() - make_interval(months => rm);
  -- Joined: kept while employed, then retention_months after employment ended. Everyone else: after applying.
  select coalesce(array_agg(id), '{}') into ids from site.job_applications
   where case when status = 'joined'
              then employment_ended_at is not null and employment_ended_at + make_interval(months => rm) <= now()
              else created_at < cutoff end;
  insert into site.resume_purge_queue (path)
    select resume_path from site.job_applications where id = any(ids) and resume_path is not null
    on conflict do nothing;
  delete from screening.attempts s
   where s.application_id = any(ids)
      or (s.started_at < cutoff and not exists (
            select 1 from site.job_applications x
             where x.status = 'joined' and not x.id = any(ids)
               and (x.id = s.application_id or site.norm_email(x.email) = s.email_norm)));
  get diagnostics n_att = row_count;
  -- Cascades to stage 2/3 rows, sessions and document rows (whose files are queued by trigger).
  delete from site.job_applications where id = any(ids);
  get diagnostics n_app = row_count;

  -- Not hired: stage 2/3 and documents 90 days after the decision; the application itself stays (rule above).
  select coalesce(array_agg(a.id), '{}') into nh from site.job_applications a
   where a.status in ('rejected', 'offer_declined') and a.status_changed_at < now() - interval '90 days'
     and (exists (select 1 from site.application_references r where r.application_id = a.id)
          or exists (select 1 from site.application_verification v where v.application_id = a.id)
          or exists (select 1 from site.application_documents d where d.application_id = a.id));
  delete from site.application_references where application_id = any(nh);
  delete from site.application_verification where application_id = any(nh);
  delete from site.application_documents where application_id = any(nh);
  delete from site.candidate_sessions where application_id = any(nh);
  n_bgv := cardinality(nh);

  delete from site.application_documents where confirmed_at is null and created_at < now() - interval '1 day';
  delete from site.candidate_sessions where expires_at < now();
  delete from site.sensitive_access_log where created_at < cutoff;
  delete from site.rate_events where created_at < now() - interval '2 days';
  return jsonb_build_object('cutoff', cutoff, 'applications', n_app, 'attempts', n_att, 'bgvNotHired', n_bgv);
end $$;

-- ---------------------------------------------------------------- admin RPCs

create or replace function public.site_admin_set_application(p_id uuid, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare em text;
begin
  perform site.require_admin();
  if p_status not in ('new', 'contacted', 'shortlisted', 'offered', 'offer_accepted', 'offer_declined', 'joined', 'rejected')
     or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update site.job_applications
     set offered_at = case when p_status in ('offered', 'offer_accepted', 'joined')
                                and status not in ('offered', 'offer_accepted', 'joined')
                           then now() else offered_at end,
         offer_accepted_at = case when p_status in ('offer_accepted', 'joined') and status not in ('offer_accepted', 'joined')
                                  then now() else offer_accepted_at end,
         status = p_status, admin_notes = nullif(btrim(p_notes), ''), updated_at = now()
   where id = p_id
   returning email into em;
  perform screening.sync_review_from_application(em, p_status);
end $$;

-- Last day of employment for a joined candidate (null clears it: still employed).
create or replace function public.site_admin_set_employment_end(p_id uuid, p_date date) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  update site.job_applications set employment_ended_at = p_date, updated_at = now()
   where id = p_id and status = 'joined' and (p_date is null or p_date >= created_at::date);
  if not found then raise exception 'invalid_input' using errcode = '22023'; end if;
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
      'statusChangedAt', a.status_changed_at, 'employmentEndedAt', a.employment_ended_at,
      'bgvDeleteOn', site.bgv_delete_on(a),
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

-- ---------------------------------------------------------------- privileges

revoke all on all functions in schema site from public, anon, authenticated;
revoke all on function public.site_candidate_decline_offer(text, text, text, text) from public, anon, authenticated;
revoke all on function public.site_admin_set_employment_end(uuid, date) from public, anon, authenticated;
grant execute on function public.site_candidate_decline_offer(text, text, text, text) to anon;
grant execute on function public.site_admin_set_employment_end(uuid, date) to authenticated;
