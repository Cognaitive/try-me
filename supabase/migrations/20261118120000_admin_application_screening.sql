-- Admin hiring cockpit: richer screening summaries on site_admin_data, ranked applications,
-- and a full screening payload on site_admin_application_detail for /admin/applications/[id].
-- Candidate-facing RPCs (site_application_status / site_candidate_data) stay score-free.
--
-- Ranking rule (documented in www /admin UI):
--   1. Non-voided attempts with a score (submitted/expired) — highest pct first
--   2. Not taken / in progress
--   3. Voided attempts (below all non-voided), then by pct among themselves
-- Pass mark comes from screening.config.pass_pct (default 70).

-- Compact attempt → JSON used by list + detail (admin only; never granted to anon).
create or replace function site.admin_attempt_json(a screening.attempts, p_pass numeric, p_detail boolean)
returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id,
    'status', a.status,
    'pct', a.pct,
    'score', a.score,
    'maxScore', a.max_score,
    'passed', a.status not in ('in_progress', 'voided') and a.pct is not null and a.pct >= p_pass,
    'startedAt', a.started_at,
    'finishedAt', a.finished_at,
    'voidReason', a.void_reason,
    'voidedAt', a.voided_at,
    'timeTakenS', extract(epoch from (coalesce(a.finished_at, now()) - a.started_at))::int,
    'telemetry', case when p_detail then a.telemetry else null end,
    'sections', (select coalesce(jsonb_agg(jsonb_build_object(
        'code', s.section_code,
        'title', sec.title,
        'autoScored', sec.auto_scored,
        'late', s.late,
        'timeUsedS', case when p_detail and s.started_at is not null and s.submitted_at is not null
          then extract(epoch from (s.submitted_at - s.started_at))::int else null end,
        'score', (select sum(points) from screening.attempt_items i
                   where i.attempt_id = a.id and i.section_code = s.section_code),
        'maxScore', (select sum(max_points) from screening.attempt_items i
                      where i.attempt_id = a.id and i.section_code = s.section_code)
      ) order by s.ord), '[]')
      from screening.attempt_sections s
      join screening.sections sec on sec.code = s.section_code
     where s.attempt_id = a.id),
    'written', case when p_detail then
      (select coalesce(jsonb_agg(jsonb_build_object(
          'prompt', i.display->>'prompt', 'answer', i.response #>> '{}') order by i.pos), '[]')
         from screening.attempt_items i where i.attempt_id = a.id and i.kind = 'free')
      else null end
  )
$$;

-- Rank band: 1 = scored non-voided, 2 = open/not taken, 3 = voided.
create or replace function site.screening_rank_band(p_status text) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_status = 'voided' then 3
    when p_status in ('submitted', 'expired') then 1
    when p_status = 'in_progress' then 2
    else 2
  end
$$;

create or replace function public.site_admin_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare enq jsonb; apps jsonb; jobs jsonb; scr jsonb; scr_ok boolean := false; purge jsonb; docs jsonb;
  pass numeric := 70;
begin
  perform site.require_admin();

  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'createdAt', e.created_at, 'name', e.name,
      'email', e.email, 'company', e.company, 'message', e.message, 'enquiryType', e.enquiry_type,
      'status', coalesce(r.status, 'new'), 'adminNotes', r.admin_notes) order by e.created_at desc), '[]')
    into enq from public.enquiries e left join site.enquiry_reviews r on r.enquiry_id = e.id;

  if to_regclass('screening.attempts') is not null and to_regclass('screening.config') is not null then
    begin
      select pass_pct into pass from screening.config;
      execute $q$
        select coalesce(jsonb_object_agg(a.email_norm, site.admin_attempt_json(a, c.pass_pct, false)), '{}')
          from screening.attempts a cross join screening.config c
      $q$ into scr;
      scr_ok := true;
    exception when others then
      scr := '{}'; scr_ok := false; pass := 70;
    end;
  end if;

  -- Applications ordered by screening rank (see header comment), then created_at.
  if scr_ok then
    select coalesce(jsonb_agg(row || jsonb_build_object('rank', rn) order by rn), '[]')
      into apps
    from (
      select row_number() over (
               order by case when att.id is null then 2 else site.screening_rank_band(att.status) end,
                        case when att.status = 'voided' then null
                             when att.status in ('submitted', 'expired') then att.pct end desc nulls last,
                        att.score desc nulls last,
                        a.created_at desc
             ) as rn,
             jsonb_build_object(
               'id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
               'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email,
               'emailNorm', site.norm_email(a.email),
               'phone', a.phone, 'linkedin', a.linkedin, 'resumeUrl', a.resume_url, 'resumePath', a.resume_path,
               'osPreference', a.os_preference, 'profile', site.profile_json(a),
               'offeredAt', a.offered_at, 'offerAcceptedAt', a.offer_accepted_at,
               'statusChangedAt', a.status_changed_at, 'employmentEndedAt', a.employment_ended_at,
               'bgvDeleteOn', site.bgv_delete_on(a), 'emailOptOutAt', a.email_opt_out_at,
               'references', (select jsonb_build_object('submittedAt', r.submitted_at, 'locked', r.locked_at is not null)
                                from site.application_references r where r.application_id = a.id),
               'verification', (select jsonb_build_object('submittedAt', v.submitted_at, 'locked', v.locked_at is not null)
                                  from site.application_verification v where v.application_id = a.id),
               'documentCount', (select count(*) from site.application_documents d
                                  where d.application_id = a.id and d.confirmed_at is not null),
               'note', a.note, 'status', a.status, 'adminNotes', a.admin_notes
             ) as row
        from site.job_applications a
        join site.job_postings j on j.id = a.job_id
        left join lateral (
          select x.* from screening.attempts x
           where x.application_id = a.id or x.email_norm = site.norm_email(a.email)
           order by x.started_at desc
           limit 1
        ) att on true
    ) ranked;
  else
    select coalesce(jsonb_agg(row || jsonb_build_object('rank', rn) order by rn), '[]')
      into apps
    from (
      select row_number() over (order by a.created_at desc) as rn,
             jsonb_build_object(
               'id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
               'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email,
               'emailNorm', site.norm_email(a.email),
               'phone', a.phone, 'linkedin', a.linkedin, 'resumeUrl', a.resume_url, 'resumePath', a.resume_path,
               'osPreference', a.os_preference, 'profile', site.profile_json(a),
               'offeredAt', a.offered_at, 'offerAcceptedAt', a.offer_accepted_at,
               'statusChangedAt', a.status_changed_at, 'employmentEndedAt', a.employment_ended_at,
               'bgvDeleteOn', site.bgv_delete_on(a), 'emailOptOutAt', a.email_opt_out_at,
               'references', (select jsonb_build_object('submittedAt', r.submitted_at, 'locked', r.locked_at is not null)
                                from site.application_references r where r.application_id = a.id),
               'verification', (select jsonb_build_object('submittedAt', v.submitted_at, 'locked', v.locked_at is not null)
                                  from site.application_verification v where v.application_id = a.id),
               'documentCount', (select count(*) from site.application_documents d
                                  where d.application_id = a.id and d.confirmed_at is not null),
               'note', a.note, 'status', a.status, 'adminNotes', a.admin_notes
             ) as row
        from site.job_applications a
        join site.job_postings j on j.id = a.job_id
    ) ranked;
  end if;

  select coalesce(jsonb_agg(site.job_json(j) order by j.sort_order, j.created_at desc), '[]')
    into jobs from site.job_postings j;

  select coalesce(jsonb_agg(path), '[]') into purge from site.resume_purge_queue where bucket = 'job-resumes';
  select coalesce(jsonb_agg(path), '[]') into docs from site.resume_purge_queue where bucket = 'candidate-documents';

  return jsonb_build_object(
    'enquiries', enq, 'applications', apps, 'jobs', jobs,
    'screening', jsonb_build_object(
      'available', scr_ok,
      'passPct', pass,
      'byEmail', coalesce(scr, '{}'),
      'rankRule', 'Ranked by screening score; voided attempts below others'
    ),
    'resumePurge', purge, 'documentPurge', docs,
    'retentionMonths', (select retention_months from site.config));
end $$;

-- Detail page payload: application + screening performance + stage 2/3 (admin only).
create or replace function public.site_admin_application_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r site.application_references;
  v site.application_verification;
  a site.job_applications;
  j site.job_postings;
  att screening.attempts;
  pass numeric := 70;
  scr jsonb := null;
  scr_ok boolean := false;
begin
  perform site.require_admin();

  select * into a from site.job_applications where id = p_id;
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into j from site.job_postings where id = a.job_id;
  select * into r from site.application_references where application_id = p_id;
  select * into v from site.application_verification where application_id = p_id;

  if to_regclass('screening.attempts') is not null and to_regclass('screening.config') is not null then
    begin
      select pass_pct into pass from screening.config;
      select x.* into att from screening.attempts x
       where x.application_id = a.id or x.email_norm = site.norm_email(a.email)
       order by x.started_at desc
       limit 1;
      if att.id is not null then
        scr := site.admin_attempt_json(att, pass, true);
      end if;
      scr_ok := true;
    exception when others then
      scr := null; scr_ok := false; pass := 70;
    end;
  end if;

  return jsonb_build_object(
    'application', jsonb_build_object(
      'id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
      'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email,
      'emailNorm', site.norm_email(a.email),
      'phone', a.phone, 'linkedin', a.linkedin, 'resumeUrl', a.resume_url, 'resumePath', a.resume_path,
      'osPreference', a.os_preference, 'profile', site.profile_json(a),
      'offeredAt', a.offered_at, 'offerAcceptedAt', a.offer_accepted_at,
      'statusChangedAt', a.status_changed_at, 'employmentEndedAt', a.employment_ended_at,
      'bgvDeleteOn', site.bgv_delete_on(a), 'emailOptOutAt', a.email_opt_out_at,
      'note', a.note, 'status', a.status, 'adminNotes', a.admin_notes,
      'references', case when r.application_id is null then null else
        jsonb_build_object('submittedAt', r.submitted_at, 'locked', r.locked_at is not null) end,
      'verification', case when v.application_id is null then null else
        jsonb_build_object('submittedAt', v.submitted_at, 'locked', v.locked_at is not null) end,
      'documentCount', (select count(*) from site.application_documents d
                         where d.application_id = a.id and d.confirmed_at is not null)
    ),
    'screening', scr,
    'screeningAvailable', scr_ok,
    'passPct', pass,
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
      from site.application_documents d where d.application_id = p_id and d.confirmed_at is not null), '[]')
  );
end $$;

revoke all on function site.admin_attempt_json(screening.attempts, numeric, boolean) from public, anon, authenticated;
revoke all on function site.screening_rank_band(text) from public, anon, authenticated;
revoke all on function public.site_admin_data() from public, anon, authenticated;
revoke all on function public.site_admin_application_detail(uuid) from public, anon, authenticated;
grant execute on function public.site_admin_data() to authenticated;
grant execute on function public.site_admin_application_detail(uuid) to authenticated;
