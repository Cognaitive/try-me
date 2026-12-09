-- Screening / application-link expiry (created_at + 5 days) and a one-shot test reminder
-- ~3 days after apply when the candidate has not started the screening test.
-- Encrypted recoverable copy of the tracking token (AES-GCM ciphertext from the www server) so
-- reminder emails can include deep links; plaintext is never stored. See docs/email-sending.md.

alter table site.job_applications
  add column if not exists tracking_token_encrypted text,
  add column if not exists test_reminder_sent_at timestamptz;

comment on column site.job_applications.tracking_token_encrypted is
  'AES-GCM ciphertext of the tracking token (v1.iv.ct), set once at apply by www; erased with the row.';
comment on column site.job_applications.test_reminder_sent_at is
  'When the 3-day screening reminder was sent; null until then.';

-- Exact expiry instant: five full days after registration (created_at + interval '5 days').
create or replace function site.application_expires_at(a site.job_applications) returns timestamptz
language sql immutable set search_path = '' as $$
  select a.created_at + interval '5 days'
$$;

-- True once now() is past created_at + 5 days.
create or replace function site.application_link_expired(a site.job_applications) returns boolean
language sql stable set search_path = '' as $$
  select now() > site.application_expires_at(a)
$$;

-- Page wall: past expiry, still early-stage (new/contacted), and no screening attempt yet.
-- If they already started/submitted (or moved past review), they keep viewing the candidate page.
create or replace function site.application_page_expired(a site.job_applications) returns boolean
language sql stable set search_path = '' as $$
  select site.application_link_expired(a)
     and a.status in ('new', 'contacted')
     and (
       to_regclass('screening.attempts') is null
       or not exists (
         select 1 from screening.attempts att
          where att.email_norm = site.norm_email(a.email)
             or att.application_id = a.id
       )
     )
$$;

-- ---------------------------------------------------------------- store encrypted token (www only, once)

create or replace function public.site_store_tracking_token_encrypted(
  p_gate text, p_id uuid, p_cipher text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  if p_cipher is null or length(p_cipher) < 20 or length(p_cipher) > 800
     or p_cipher !~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update site.job_applications
     set tracking_token_encrypted = p_cipher
   where id = p_id
     and tracking_token_encrypted is null
     and created_at > now() - interval '15 minutes';
end $$;

-- ---------------------------------------------------------------- status: expiry fields + hide screening URL after day 5 for new starts

create or replace function public.site_application_status(p_gate text, p_token text, p_ip_hash text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  a site.job_applications;
  j site.job_postings;
  scr jsonb;
  test_url text;
  expires_at timestamptz;
  page_expired boolean;
  link_expired boolean;
begin
  perform site.check_gate(p_gate);
  perform site.hit_rate('status', p_ip_hash, (select max_status_lookups_per_ip_hour from site.config));
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into a from site.job_applications where tracking_hash = site.sha256_hex(p_token);
  if not found then return null; end if;
  select * into j from site.job_postings where id = a.job_id;

  expires_at := site.application_expires_at(a);
  page_expired := site.application_page_expired(a);
  link_expired := site.application_link_expired(a);

  if page_expired then
    return jsonb_build_object(
      'jobTitle', j.title,
      'appliedAt', a.created_at,
      'expiresAt', expires_at,
      'expired', true,
      'stage', 'review',
      'screening', jsonb_build_object('state',
        case when j.screening_url is not null then 'not_started' else 'not_required' end),
      'screeningUrl', null);
  end if;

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

  -- New starts only: after day 5 do not hand out a screening URL. Resume of in-progress still works via Worker.
  if j.screening_url is not null
     and (scr is null or scr->>'state' <> 'completed')
     and not link_expired then
    test_url := rtrim(j.screening_url, '/') || '/#app=' || p_token;
  elsif j.screening_url is not null
        and scr is not null
        and scr->>'state' = 'in_progress'
        and not page_expired then
    -- Already started before expiry: keep the resume link on the page even after day 5.
    test_url := rtrim(j.screening_url, '/') || '/#app=' || p_token;
  end if;

  return jsonb_build_object(
    'jobTitle', j.title,
    'appliedAt', a.created_at,
    'expiresAt', expires_at,
    'expired', false,
    'stage', case when a.status = 'joined' then 'joined' else site.effective_stage(a) end,
    'screening', coalesce(scr, jsonb_build_object('state',
      case when j.screening_url is not null then 'not_started' else 'not_required' end)),
    'screeningUrl', test_url);
end $$;

-- ---------------------------------------------------------------- js_start: block new starts after day 5; allow in-progress resume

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

  -- New start only: refuse after created_at + 5 days (even with a valid token + email).
  if app_id is not null and site.application_link_expired(app) then
    raise exception 'link_expired' using errcode = 'P0001';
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

-- ---------------------------------------------------------------- 3-day test reminder selection
-- Window: created_at in [now() - 84h, now() - 60h] (3 days +/- 12 hours). Daily cron; idempotent stamp.

create or replace function site.email_test_reminder_eligible(a site.job_applications) returns boolean
language sql stable set search_path = '' as $$
  select a.test_reminder_sent_at is null
     and a.email is not null and length(btrim(a.email)) > 0
     and not site.email_opted_out(a.email)
     and not site.application_link_expired(a)
     and a.status not in ('rejected', 'offer_declined', 'joined')
     and a.created_at between now() - interval '84 hours' and now() - interval '60 hours'
     and exists (
       select 1 from site.job_postings j
        where j.id = a.job_id and j.screening_url is not null and length(btrim(j.screening_url)) > 0
     )
     and (
       to_regclass('screening.attempts') is null
       or not exists (
         select 1 from screening.attempts att
          where (att.application_id = a.id or att.email_norm = site.norm_email(a.email))
            and att.status in ('in_progress', 'submitted', 'voided', 'expired')
       )
     )
$$;

create or replace function site.email_test_reminders_due(p_limit int)
returns table (
  id uuid,
  name text,
  email text,
  job_title text,
  screening_url text,
  tracking_hash text,
  tracking_token_encrypted text,
  expires_at timestamptz
)
language sql stable set search_path = '' as $$
  select a.id, a.name, a.email, j.title,
         rtrim(j.screening_url, '/'),
         a.tracking_hash,
         a.tracking_token_encrypted,
         site.application_expires_at(a)
    from site.job_applications a
    join site.job_postings j on j.id = a.job_id
   where site.email_test_reminder_eligible(a)
   order by a.created_at, a.id
   limit greatest(1, least(coalesce(p_limit, 50), 100))
$$;

create or replace function public.site_email_test_reminders_due(p_gate text, p_limit int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id,
      'name', d.name,
      'email', d.email,
      'jobTitle', d.job_title,
      'screeningUrl', d.screening_url,
      'trackingHash', d.tracking_hash,
      'trackingTokenEncrypted', d.tracking_token_encrypted,
      'expiresAt', d.expires_at
    ) order by d.id)
    from site.email_test_reminders_due(p_limit) d), '[]');
end $$;

create or replace function public.site_email_test_reminder_sent(p_gate text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  update site.job_applications
     set test_reminder_sent_at = coalesce(test_reminder_sent_at, now())
   where id = p_id;
end $$;

revoke all on function public.site_store_tracking_token_encrypted(text, uuid, text) from public, anon, authenticated;
revoke all on function public.site_application_status(text, text, text) from public, anon, authenticated;
revoke all on function public.js_start(text, text, text, text, text, boolean, text, text, text) from public, anon, authenticated;
revoke all on function public.site_email_test_reminders_due(text, int) from public, anon, authenticated;
revoke all on function public.site_email_test_reminder_sent(text, uuid) from public, anon, authenticated;

grant execute on function public.site_store_tracking_token_encrypted(text, uuid, text) to anon;
grant execute on function public.site_application_status(text, text, text) to anon;
grant execute on function public.js_start(text, text, text, text, text, boolean, text, text, text) to anon;
grant execute on function public.site_email_test_reminders_due(text, int) to anon;
grant execute on function public.site_email_test_reminder_sent(text, uuid) to anon;
