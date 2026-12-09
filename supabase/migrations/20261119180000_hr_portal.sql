-- HR portal: stipend + offer letter on applications, payslips, portal invite, workspace email fields.
-- Admin RPCs require site.require_admin(); employee RPCs bind auth.uid() to job_applications.auth_user_id.

-- ---------------------------------------------------------------- columns
alter table site.job_applications
  add column if not exists stipend_inr integer
    check (stipend_inr is null or (stipend_inr >= 0 and stipend_inr <= 10000000)),
  add column if not exists offer_html text,
  add column if not exists offer_updated_at timestamptz,
  add column if not exists workspace_email text,
  add column if not exists workspace_status text
    check (workspace_status is null or workspace_status in ('suggested', 'pending', 'provisioned', 'failed')),
  add column if not exists workspace_notes text,
  add column if not exists auth_user_id uuid unique,
  add column if not exists portal_invite_hash text,
  add column if not exists portal_invite_expires_at timestamptz,
  add column if not exists portal_invite_sent_at timestamptz;

create index if not exists job_applications_auth_user_idx
  on site.job_applications (auth_user_id)
  where auth_user_id is not null;

-- ---------------------------------------------------------------- payslips
create table if not exists site.payslips (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references site.job_applications (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  gross_inr integer not null check (gross_inr >= 0 and gross_inr <= 10000000),
  deductions_inr integer not null default 0 check (deductions_inr >= 0 and deductions_inr <= 10000000),
  net_inr integer not null check (net_inr >= 0 and net_inr <= 10000000),
  status text not null default 'draft'
    check (status in ('draft', 'issued', 'paid')),
  notes text,
  issued_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, month)
);

alter table site.payslips enable row level security;

create or replace function site.touch_payslip() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists payslips_touch on site.payslips;
create trigger payslips_touch before update on site.payslips
  for each row execute function site.touch_payslip();

-- ---------------------------------------------------------------- helpers
create or replace function site.suggest_workspace_email(p_name text, p_email text)
returns text
language plpgsql immutable set search_path = '' as $$
declare
  local text;
  base text;
begin
  base := lower(coalesce(nullif(btrim(p_name), ''), split_part(coalesce(p_email, 'user'), '@', 1)));
  local := regexp_replace(base, '[^a-z0-9.]+', '.', 'g');
  local := regexp_replace(local, '^\.+|\.+$', '', 'g');
  local := left(local, 40);
  if local = '' or local is null then local := 'team'; end if;
  return local || '@cognaitive.in';
end $$;

create or replace function site.app_hr_json(a site.job_applications, j site.job_postings)
returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
    'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email,
    'emailNorm', site.norm_email(a.email),
    'phone', a.phone, 'linkedin', a.linkedin, 'resumeUrl', a.resume_url, 'resumePath', a.resume_path,
    'osPreference', a.os_preference, 'profile', site.profile_json(a),
    'offeredAt', a.offered_at, 'offerAcceptedAt', a.offer_accepted_at,
    'statusChangedAt', a.status_changed_at, 'employmentEndedAt', a.employment_ended_at,
    'bgvDeleteOn', site.bgv_delete_on(a), 'emailOptOutAt', a.email_opt_out_at,
    'note', a.note, 'status', a.status, 'adminNotes', a.admin_notes,
    'stipendInr', a.stipend_inr,
    'offerHtml', a.offer_html,
    'offerUpdatedAt', a.offer_updated_at,
    'workspaceEmail', a.workspace_email,
    'workspaceStatus', a.workspace_status,
    'workspaceNotes', a.workspace_notes,
    'authUserId', a.auth_user_id,
    'portalInviteSentAt', a.portal_invite_sent_at,
    'portalInviteExpiresAt', a.portal_invite_expires_at,
    'hasPortalInvite', a.portal_invite_hash is not null,
    'references', (select jsonb_build_object('submittedAt', r.submitted_at, 'locked', r.locked_at is not null)
                     from site.application_references r where r.application_id = a.id),
    'verification', (select jsonb_build_object('submittedAt', v.submitted_at, 'locked', v.locked_at is not null)
                       from site.application_verification v where v.application_id = a.id),
    'documentCount', (select count(*) from site.application_documents d
                       where d.application_id = a.id and d.confirmed_at is not null)
  )
$$;

-- ---------------------------------------------------------------- admin: save offer / stipend
create or replace function public.site_admin_save_offer(
  p_id uuid,
  p_stipend_inr integer,
  p_offer_html text,
  p_status text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform site.require_admin();
  if p_stipend_inr is not null and (p_stipend_inr < 0 or p_stipend_inr > 10000000) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_offer_html is not null and octet_length(p_offer_html) > 200000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in (
    'new', 'contacted', 'shortlisted', 'offered', 'offer_accepted', 'offer_declined', 'joined', 'rejected'
  ) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  update site.job_applications
     set stipend_inr = coalesce(p_stipend_inr, stipend_inr),
         offer_html = coalesce(p_offer_html, offer_html),
         offer_updated_at = case when p_offer_html is not null then now() else offer_updated_at end,
         offered_at = case
           when coalesce(p_status, status) in ('offered', 'offer_accepted', 'joined')
                and status not in ('offered', 'offer_accepted', 'joined')
             then now() else offered_at end,
         status = coalesce(p_status, status),
         status_changed_at = case when p_status is not null and p_status is distinct from status
                                  then now() else status_changed_at end,
         updated_at = now()
   where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if p_status is not null then
    perform screening.sync_review_from_application(
      (select email from site.job_applications where id = p_id), p_status);
  end if;
end $$;

-- ---------------------------------------------------------------- admin: workspace fields
create or replace function public.site_admin_set_workspace(
  p_id uuid,
  p_email text,
  p_status text,
  p_notes text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  em text;
begin
  perform site.require_admin();
  em := nullif(lower(btrim(coalesce(p_email, ''))), '');
  if em is not null and em !~ '^[^@\s]+@cognaitive\.in$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('suggested', 'pending', 'provisioned', 'failed') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update site.job_applications
     set workspace_email = coalesce(em, workspace_email, site.suggest_workspace_email(name, email)),
         workspace_status = p_status,
         workspace_notes = nullif(btrim(coalesce(p_notes, '')), ''),
         updated_at = now()
   where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------- admin: create portal invite (returns raw token once)
create or replace function public.site_admin_create_portal_invite(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a site.job_applications;
  tok text;
  digest text;
begin
  perform site.require_admin();
  select * into a from site.job_applications where id = p_id;
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if a.status not in ('offered', 'offer_accepted', 'joined') then
    raise exception 'not_available' using errcode = 'P0001';
  end if;

  tok := encode(extensions.gen_random_bytes(32), 'hex');
  digest := site.sha256_hex(tok);

  update site.job_applications
     set portal_invite_hash = digest,
         portal_invite_expires_at = now() + interval '7 days',
         portal_invite_sent_at = now(),
         workspace_email = coalesce(workspace_email, site.suggest_workspace_email(name, email)),
         workspace_status = coalesce(workspace_status, 'suggested'),
         updated_at = now()
   where id = p_id;

  return jsonb_build_object(
    'token', tok,
    'expiresAt', (now() + interval '7 days'),
    'email', a.email,
    'name', a.name,
    'applicationId', a.id
  );
end $$;

-- Peek invite (anon): email + name for set-password page; no sensitive fields.
create or replace function public.site_portal_invite_peek(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a site.job_applications;
  digest text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  digest := site.sha256_hex(p_token);
  select * into a from site.job_applications
   where portal_invite_hash = digest
     and portal_invite_expires_at is not null
     and portal_invite_expires_at > now();
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'applicationId', a.id,
    'email', a.email,
    'name', a.name,
    'jobTitle', (select title from site.job_postings where id = a.job_id),
    'expiresAt', a.portal_invite_expires_at,
    'hasAuthUser', a.auth_user_id is not null
  );
end $$;

-- Bind auth user after password set (authenticated). Clears invite hash.
create or replace function public.site_portal_bind_invite(p_token text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a site.job_applications;
  digest text;
  uid uuid := auth.uid();
  uemail text;
begin
  if uid is null then raise exception 'no_session' using errcode = '42501'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  digest := site.sha256_hex(p_token);
  select * into a from site.job_applications
   where portal_invite_hash = digest
     and portal_invite_expires_at > now()
   for update;
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;

  select lower(email) into uemail from auth.users where id = uid;
  if uemail is null or uemail <> site.norm_email(a.email) then
    raise exception 'no_match' using errcode = 'P0001';
  end if;
  if a.auth_user_id is not null and a.auth_user_id <> uid then
    raise exception 'not_available' using errcode = 'P0001';
  end if;

  update site.job_applications
     set auth_user_id = uid,
         portal_invite_hash = null,
         portal_invite_expires_at = null,
         updated_at = now()
   where id = a.id;

  return jsonb_build_object('applicationId', a.id, 'status', a.status);
end $$;

-- Employee self view (authenticated, bound user).
create or replace function public.site_portal_me()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a site.job_applications;
  j site.job_postings;
  slips jsonb;
  docs int;
begin
  if auth.uid() is null then raise exception 'no_session' using errcode = '42501'; end if;
  select * into a from site.job_applications where auth_user_id = auth.uid();
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into j from site.job_postings where id = a.job_id;
  select count(*) into docs from site.application_documents d
   where d.application_id = a.id and d.confirmed_at is not null;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'month', p.month, 'grossInr', p.gross_inr, 'deductionsInr', p.deductions_inr,
           'netInr', p.net_inr, 'status', p.status, 'issuedAt', p.issued_at, 'paidAt', p.paid_at,
           'notes', p.notes
         ) order by p.month desc), '[]')
    into slips
    from site.payslips p
   where p.application_id = a.id
     and p.status in ('issued', 'paid');

  return jsonb_build_object(
    'applicationId', a.id,
    'name', a.name,
    'email', a.email,
    'jobTitle', j.title,
    'status', a.status,
    'stipendInr', a.stipend_inr,
    'workspaceEmail', a.workspace_email,
    'workspaceStatus', a.workspace_status,
    'offerAcceptedAt', a.offer_accepted_at,
    'documentCount', docs,
    'verificationSubmitted', exists (
      select 1 from site.application_verification v where v.application_id = a.id and v.submitted_at is not null
    ),
    'trackingHint', 'Use the private application link from your offer email for document uploads.',
    'payslips', slips
  );
end $$;

-- ---------------------------------------------------------------- admin payslips
create or replace function public.site_admin_upsert_payslip(
  p_application_id uuid,
  p_month text,
  p_gross_inr integer,
  p_deductions_inr integer,
  p_status text,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  net integer;
  sid uuid;
  a site.job_applications;
begin
  perform site.require_admin();
  if p_month is null or p_month !~ '^\d{4}-\d{2}$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_gross_inr is null or p_gross_inr < 0 or p_gross_inr > 10000000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  p_deductions_inr := coalesce(p_deductions_inr, 0);
  if p_deductions_inr < 0 or p_deductions_inr > p_gross_inr then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('draft', 'issued', 'paid') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select * into a from site.job_applications where id = p_application_id;
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if a.status not in ('joined', 'offer_accepted') then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  net := p_gross_inr - p_deductions_inr;

  insert into site.payslips as p (application_id, month, gross_inr, deductions_inr, net_inr, status, notes,
                                  issued_at, paid_at)
  values (p_application_id, p_month, p_gross_inr, p_deductions_inr, net, p_status,
          nullif(btrim(coalesce(p_notes, '')), ''),
          case when p_status in ('issued', 'paid') then now() else null end,
          case when p_status = 'paid' then now() else null end)
  on conflict (application_id, month) do update
    set gross_inr = excluded.gross_inr,
        deductions_inr = excluded.deductions_inr,
        net_inr = excluded.net_inr,
        status = excluded.status,
        notes = excluded.notes,
        issued_at = case
          when excluded.status in ('issued', 'paid') and p.issued_at is null then now()
          when excluded.status = 'draft' then null
          else p.issued_at end,
        paid_at = case
          when excluded.status = 'paid' then coalesce(p.paid_at, now())
          else null end
  returning id into sid;
  return sid;
end $$;

create or replace function public.site_admin_list_payslips(p_application_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform site.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id,
             'applicationId', p.application_id,
             'name', a.name,
             'email', a.email,
             'jobTitle', j.title,
             'month', p.month,
             'grossInr', p.gross_inr,
             'deductionsInr', p.deductions_inr,
             'netInr', p.net_inr,
             'status', p.status,
             'notes', p.notes,
             'issuedAt', p.issued_at,
             'paidAt', p.paid_at,
             'stipendInr', a.stipend_inr
           ) order by p.month desc, a.name)
      from site.payslips p
      join site.job_applications a on a.id = p.application_id
      join site.job_postings j on j.id = a.job_id
     where p_application_id is null or p.application_id = p_application_id
  ), '[]'::jsonb);
end $$;

-- Patch site_admin_data application rows to include HR fields (rebuild via site.app_hr_json).
-- Keep ranking logic; only enrich the jsonb_build_object fields by wrapping.
create or replace function public.site_admin_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  enq jsonb;
  apps jsonb;
  jobs jsonb;
  purge jsonb;
  docs jsonb;
  scr jsonb := '{}'::jsonb;
  scr_ok boolean := false;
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
      scr := '{}'::jsonb; scr_ok := false; pass := 70;
    end;
  end if;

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
             site.app_hr_json(a, j) as row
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
             site.app_hr_json(a, j) as row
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

revoke all on function public.site_admin_save_offer(uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.site_admin_set_workspace(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.site_admin_create_portal_invite(uuid) from public, anon, authenticated;
revoke all on function public.site_portal_invite_peek(text) from public, anon, authenticated;
revoke all on function public.site_portal_bind_invite(text) from public, anon, authenticated;
revoke all on function public.site_portal_me() from public, anon, authenticated;
revoke all on function public.site_admin_upsert_payslip(uuid, text, integer, integer, text, text) from public, anon, authenticated;
revoke all on function public.site_admin_list_payslips(uuid) from public, anon, authenticated;
revoke all on function public.site_admin_data() from public, anon, authenticated;

grant execute on function public.site_admin_save_offer(uuid, integer, text, text) to authenticated;
grant execute on function public.site_admin_set_workspace(uuid, text, text, text) to authenticated;
grant execute on function public.site_admin_create_portal_invite(uuid) to authenticated;
grant execute on function public.site_portal_invite_peek(text) to anon, authenticated;
grant execute on function public.site_portal_bind_invite(text) to authenticated;
grant execute on function public.site_portal_me() to authenticated;
grant execute on function public.site_admin_upsert_payslip(uuid, text, integer, integer, text, text) to authenticated;
grant execute on function public.site_admin_list_payslips(uuid) to authenticated;
grant execute on function public.site_admin_data() to authenticated;
