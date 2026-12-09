-- Candidate emails: an application confirmation (sent by /api/apply right after the row is created) and one
-- reminder ~30 days before each deletion the retention job will perform (daily Vercel Cron
-- /api/cron/retention-reminders). Opt-out and reminder stamps live on the application row, so erase and
-- retention remove them with it. Deletion itself is unchanged and happens on schedule whether or not the
-- candidate opted out or was reminded.

alter table site.job_applications
  add column if not exists email_opt_out_at timestamptz,
  add column if not exists reminded_application_at timestamptz,
  add column if not exists reminded_bgv_at timestamptz,
  add column if not exists reminded_joined_at timestamptz;

-- A new decision or employment end date is a new deletion date, so its reminder may go out again.
create or replace function site.track_status_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.status_changed_at := now();
    new.reminded_bgv_at := null;
  end if;
  if new.status <> 'joined' then new.employment_ended_at := null; end if;
  if new.employment_ended_at is distinct from old.employment_ended_at then new.reminded_joined_at := null; end if;
  return new;
end $$;

-- ---------------------------------------------------------------- deletion dates (one formula for admin + emails)

-- Date from which the daily job deletes the whole application (stage 1/2/3, screening, files); null while employed.
create or replace function site.app_delete_on(a site.job_applications) returns date
language sql stable set search_path = '' as $$
  select case
    when a.status = 'joined' then
      (a.employment_ended_at + make_interval(months => (select retention_months from site.config)))::date
    else (a.created_at + make_interval(months => (select retention_months from site.config)))::date
  end
$$;

-- Date from which the daily job removes this candidate's stage 2/3 data and documents ("BGV data deleted on").
create or replace function site.bgv_delete_on(a site.job_applications) returns date
language sql stable set search_path = '' as $$
  select case
    when a.status in ('rejected', 'offer_declined') then
      least((a.status_changed_at + interval '90 days')::date, site.app_delete_on(a))
    else site.app_delete_on(a)
  end
$$;

-- ---------------------------------------------------------------- opt-out + reminder selection

-- Opting out covers every application made with the same address.
create or replace function site.email_opted_out(p_email text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from site.job_applications
                  where email_opt_out_at is not null and site.norm_email(email) = site.norm_email(p_email))
$$;

-- Reminders due: deletion 27-30 days away (normally sent 30 days before; a failed send is retried on the next
-- three daily runs), not yet sent for that kind, address not opted out.
--   application: whole application, applied + retention_months (not joined)
--   joined:      whole application, employment ended + retention_months (joined with an end date only)
--   bgv:         stage 2/3 + documents, decision + 90 days (not hired, has such data, earlier than the above)
create or replace function site.email_reminders_due(p_limit int)
returns table (id uuid, kind text, delete_on date)
language sql stable set search_path = '' as $$
  select a.id, d.kind, d.delete_on
    from site.job_applications a
    cross join lateral (values
      ('application', case when a.status <> 'joined' and a.reminded_application_at is null
                           then site.app_delete_on(a) end),
      ('joined', case when a.status = 'joined' and a.reminded_joined_at is null then site.app_delete_on(a) end),
      ('bgv', case when a.status in ('rejected', 'offer_declined') and a.reminded_bgv_at is null
                    and site.bgv_delete_on(a) < site.app_delete_on(a)
                    and (exists (select 1 from site.application_references r where r.application_id = a.id)
                         or exists (select 1 from site.application_verification v where v.application_id = a.id)
                         or exists (select 1 from site.application_documents x where x.application_id = a.id))
                   then site.bgv_delete_on(a) end)
    ) d(kind, delete_on)
   where d.delete_on between current_date + 27 and current_date + 30
     and not site.email_opted_out(a.email)
   order by d.delete_on, a.id
   limit greatest(1, least(coalesce(p_limit, 50), 100))
$$;

-- ---------------------------------------------------------------- server RPCs (gate secret = Vercel server only)

-- Recipient for the application confirmation: the stored address, only right after the application was created.
create or replace function public.site_email_welcome_target(p_gate text, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  return (select jsonb_build_object('name', a.name, 'email', a.email, 'jobTitle', j.title)
            from site.job_applications a join site.job_postings j on j.id = a.job_id
           where a.id = p_id and a.created_at > now() - interval '15 minutes' and not site.email_opted_out(a.email));
end $$;

create or replace function public.site_email_reminders_due(p_gate text, p_limit int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', d.kind, 'deleteOn', d.delete_on,
                     'name', a.name, 'email', a.email, 'jobTitle', j.title) order by d.delete_on, a.id)
                     from site.email_reminders_due(p_limit) d
                     join site.job_applications a on a.id = d.id
                     join site.job_postings j on j.id = a.job_id), '[]');
end $$;

create or replace function public.site_email_reminder_sent(p_gate text, p_id uuid, p_kind text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  if p_kind not in ('application', 'bgv', 'joined') then raise exception 'invalid_input' using errcode = '22023'; end if;
  update site.job_applications
     set reminded_application_at = case when p_kind = 'application' then now() else reminded_application_at end,
         reminded_bgv_at = case when p_kind = 'bgv' then now() else reminded_bgv_at end,
         reminded_joined_at = case when p_kind = 'joined' then now() else reminded_joined_at end
   where id = p_id;
end $$;

-- Called only after the server verified the HMAC unsubscribe token. False when the application no longer exists.
create or replace function public.site_email_opt_out(p_gate text, p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  update site.job_applications set email_opt_out_at = coalesce(email_opt_out_at, now()) where id = p_id;
  return found;
end $$;

-- ---------------------------------------------------------------- admin view (+ emailOptOutAt)

create or replace function public.site_admin_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare enq jsonb; apps jsonb; jobs jsonb; scr jsonb; scr_ok boolean := false; purge jsonb; docs jsonb;
begin
  perform site.require_admin();

  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'createdAt', e.created_at, 'name', e.name,
      'email', e.email, 'company', e.company, 'message', e.message, 'enquiryType', e.enquiry_type,
      'status', coalesce(r.status, 'new'), 'adminNotes', r.admin_notes) order by e.created_at desc), '[]')
    into enq from public.enquiries e left join site.enquiry_reviews r on r.enquiry_id = e.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
      'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email, 'emailNorm', site.norm_email(a.email),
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
revoke all on function public.site_email_welcome_target(text, uuid) from public, anon, authenticated;
revoke all on function public.site_email_reminders_due(text, int) from public, anon, authenticated;
revoke all on function public.site_email_reminder_sent(text, uuid, text) from public, anon, authenticated;
revoke all on function public.site_email_opt_out(text, uuid) from public, anon, authenticated;
grant execute on function public.site_email_welcome_target(text, uuid) to anon;
grant execute on function public.site_email_reminders_due(text, int) to anon;
grant execute on function public.site_email_reminder_sent(text, uuid, text) to anon;
grant execute on function public.site_email_opt_out(text, uuid) to anon;
