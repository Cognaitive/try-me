-- Contact-form enquiries come from clients as well as job seekers: a sales pipeline instead of the
-- hiring statuses copied from applications, and a required "what is this about?" type on new enquiries.
-- Application statuses (site.job_applications) are untouched.

alter table site.enquiry_reviews drop constraint if exists enquiry_reviews_status_check;
update site.enquiry_reviews
   set status = case status when 'shortlisted' then 'in_discussion' when 'rejected' then 'lost' end
 where status in ('shortlisted', 'rejected');
alter table site.enquiry_reviews add constraint enquiry_reviews_status_check
  check (status in ('new', 'contacted', 'in_discussion', 'proposal_sent', 'won', 'lost', 'spam'));

-- Null for enquiries sent before the field existed ("Not specified" in the dashboard).
alter table public.enquiries add column if not exists enquiry_type text
  constraint enquiries_enquiry_type_check check (enquiry_type in ('project', 'partnership', 'careers', 'other'));

-- The old 6-argument overload stays until the new site is live (dropped in the next migration).
create or replace function public.site_submit_enquiry(p_gate text, p_name text, p_email text,
  p_company text, p_message text, p_enquiry_type text, p_ip_hash text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  p_name := btrim(coalesce(p_name, '')); p_email := lower(btrim(coalesce(p_email, '')));
  p_company := nullif(btrim(coalesce(p_company, '')), ''); p_message := btrim(coalesce(p_message, ''));
  if length(p_name) not between 1 and 200 or not site.valid_email(p_email)
     or length(coalesce(p_company, '')) > 200 or length(p_message) not between 1 and 5000
     or p_enquiry_type is null or p_enquiry_type not in ('project', 'partnership', 'careers', 'other') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  perform site.hit_rate('enquiry', p_ip_hash, (select max_enquiries_per_ip_hour from site.config));
  insert into public.enquiries (name, email, company, message, enquiry_type)
    values (p_name, p_email, p_company, p_message, p_enquiry_type);
end $$;

create or replace function public.site_admin_set_enquiry(p_id bigint, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  if p_status not in ('new', 'contacted', 'in_discussion', 'proposal_sent', 'won', 'lost', 'spam')
     or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if not exists (select 1 from public.enquiries where id = p_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into site.enquiry_reviews (enquiry_id, status, admin_notes, updated_at)
    values (p_id, p_status, nullif(btrim(p_notes), ''), now())
    on conflict (enquiry_id) do update set status = excluded.status, admin_notes = excluded.admin_notes, updated_at = now();
end $$;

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

revoke all on function public.site_submit_enquiry(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.site_submit_enquiry(text, text, text, text, text, text, text) to anon;
