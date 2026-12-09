-- Rejection email: one polite "not moving forward" message per application when a screening attempt
-- finishes below the pass mark, or when an admin sets status to rejected. Voided attempts do not
-- trigger the auto-send. Stamp rejected_email_sent_at after a successful send (same pattern as
-- retention reminders). See docs/email-sending.md.

alter table site.job_applications
  add column if not exists rejected_email_sent_at timestamptz;

-- Eligible: not opted out, not yet stamped, and either status = rejected, or a linked non-voided
-- finished attempt scored below pass_pct while the application is not already progressing.
create or replace function site.email_rejection_eligible(a site.job_applications) returns boolean
language sql stable set search_path = '' as $$
  select a.rejected_email_sent_at is null
     and a.email is not null and length(btrim(a.email)) > 0
     and not site.email_opted_out(a.email)
     and (
       a.status = 'rejected'
       or (
         a.status not in ('shortlisted', 'offered', 'offer_accepted', 'joined')
         and to_regclass('screening.attempts') is not null
         and to_regclass('screening.config') is not null
         and exists (
           select 1
             from screening.attempts att
             cross join screening.config c
            where (att.application_id = a.id or att.email_norm = site.norm_email(a.email))
              and att.status in ('submitted', 'expired')
              and att.pct is not null
              and att.pct < c.pass_pct
         )
       )
     )
$$;

create or replace function site.email_rejections_due(p_limit int)
returns table (id uuid)
language sql stable set search_path = '' as $$
  select a.id
    from site.job_applications a
   where site.email_rejection_eligible(a)
   order by a.updated_at nulls last, a.created_at
   limit greatest(1, least(coalesce(p_limit, 50), 100))
$$;

create or replace function public.site_email_rejection_target(p_gate text, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  return (select jsonb_build_object('name', a.name, 'email', a.email, 'jobTitle', j.title)
            from site.job_applications a
            join site.job_postings j on j.id = a.job_id
           where a.id = p_id and site.email_rejection_eligible(a));
end $$;

create or replace function public.site_email_rejections_due(p_gate text, p_limit int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id) order by d.id)
                     from site.email_rejections_due(p_limit) d), '[]');
end $$;

create or replace function public.site_email_rejection_sent(p_gate text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.check_gate(p_gate);
  update site.job_applications
     set rejected_email_sent_at = coalesce(rejected_email_sent_at, now())
   where id = p_id;
end $$;

-- Lightweight admin check for the www rejection-email API (session JWT).
create or replace function public.site_is_admin() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform site.require_admin();
  return true;
exception when others then
  return false;
end $$;

-- When the last section is submitted (or time expires the attempt), tell the Worker whether a
-- rejection email should be requested for the linked application. Never for voided attempts.
create or replace function public.js_submit(p_gate text, p_token text, p_section text, p_answers jsonb, p_telemetry jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  a screening.attempts; s screening.attempt_sections; it screening.attempt_items;
  k text; tel jsonb; tot jsonb; nxt screening.attempt_sections;
  pass numeric; reject_id uuid;
begin
  perform screening.check_gate(p_gate);
  a := screening.attempt_for_token(p_token);
  if a.status = 'voided' then raise exception 'attempt_voided' using errcode = 'P0001'; end if;
  if a.status <> 'in_progress' then raise exception 'attempt_closed' using errcode = 'P0001'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 60000 then
    raise exception 'invalid_answer' using errcode = '22023';
  end if;

  s := screening.current_section(a);
  if s.section_code is null then
    select * into a from screening.attempts where id = a.id;
    select pass_pct into pass from screening.config;
    if a.status in ('submitted', 'expired') and a.application_id is not null
       and a.pct is not null and a.pct < pass then
      return jsonb_build_object('accepted', false, 'reason', 'time_up', 'done', true,
        'rejectionApplicationId', a.application_id);
    end if;
    return jsonb_build_object('accepted', false, 'reason', 'time_up', 'done', true);
  end if;
  if s.section_code <> p_section or s.started_at is null then
    return jsonb_build_object('accepted', false, 'reason', 'late', 'done', false);
  end if;

  for k in select jsonb_object_keys(p_answers) loop
    if k !~ '^\d{1,3}$' or not exists (select 1 from screening.attempt_items
         where attempt_id = a.id and section_code = s.section_code and pos = k::int) then
      raise exception 'invalid_answer' using errcode = '22023';
    end if;
  end loop;

  for it in select * from screening.attempt_items where attempt_id = a.id and section_code = s.section_code loop
    update screening.attempt_items
       set response = p_answers->(it.pos::text),
           points = case when it.auto_scored then least(screening.grade_item(it, p_answers->(it.pos::text)), it.max_points) else null end
     where attempt_id = it.attempt_id and section_code = it.section_code and pos = it.pos;
  end loop;

  tel := screening.clean_telemetry(p_telemetry);
  update screening.attempt_sections set submitted_at = now(), telemetry = tel
   where attempt_id = a.id and section_code = s.section_code;
  select coalesce(jsonb_object_agg(key, coalesce((a.telemetry->>key)::int, 0) + value::int), '{}') into tot from jsonb_each_text(tel);
  update screening.attempts set telemetry = a.telemetry || tot where id = a.id;

  select * into a from screening.attempts where id = a.id;
  nxt := screening.current_section(a);
  if nxt.section_code is null then
    select * into a from screening.attempts where id = a.id;
    select pass_pct into pass from screening.config;
    if a.status in ('submitted', 'expired') and a.application_id is not null
       and a.pct is not null and a.pct < pass then
      reject_id := a.application_id;
      return jsonb_build_object('accepted', true, 'done', true, 'rejectionApplicationId', reject_id);
    end if;
    return jsonb_build_object('accepted', true, 'done', true);
  end if;
  return jsonb_build_object('accepted', true, 'done', false);
end $$;

revoke all on function public.site_email_rejection_target(text, uuid) from public, anon, authenticated;
revoke all on function public.site_email_rejections_due(text, int) from public, anon, authenticated;
revoke all on function public.site_email_rejection_sent(text, uuid) from public, anon, authenticated;
revoke all on function public.site_is_admin() from public, anon, authenticated;
revoke all on function public.js_submit(text, text, text, jsonb, jsonb) from public, anon, authenticated;

grant execute on function public.site_email_rejection_target(text, uuid) to anon;
grant execute on function public.site_email_rejections_due(text, int) to anon;
grant execute on function public.site_email_rejection_sent(text, uuid) to anon;
grant execute on function public.site_is_admin() to authenticated;
grant execute on function public.js_submit(text, text, text, jsonb, jsonb) to anon;
