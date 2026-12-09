-- Employee daily check-in / check-out (Asia/Kolkata calendar day).

create table if not exists site.attendance_days (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references site.job_applications(id) on delete cascade,
  work_date date not null,
  check_in_at timestamptz,
  check_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attendance_days_app_date unique (application_id, work_date),
  constraint attendance_days_out_after_in check (
    check_out_at is null or check_in_at is null or check_out_at >= check_in_at
  )
);

create index if not exists attendance_days_date_idx on site.attendance_days (work_date desc);
create index if not exists attendance_days_app_idx on site.attendance_days (application_id, work_date desc);

alter table site.attendance_days enable row level security;

drop trigger if exists attendance_days_touch on site.attendance_days;
create trigger attendance_days_touch before update on site.attendance_days
  for each row execute function site.touch_updated_at();

create or replace function site.ist_today()
returns date
language sql stable set search_path = '' as $$
  select (timezone('Asia/Kolkata', now()))::date;
$$;

create or replace function public.site_portal_attendance_me(p_limit integer default 14)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
  today date := site.ist_today();
  today_row jsonb;
  history jsonb;
  lim integer := greatest(1, least(coalesce(p_limit, 14), 60));
begin
  select jsonb_build_object(
           'id', d.id,
           'workDate', d.work_date,
           'checkInAt', d.check_in_at,
           'checkOutAt', d.check_out_at
         )
    into today_row
    from site.attendance_days d
   where d.application_id = aid
     and d.work_date = today;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', d.id,
           'workDate', d.work_date,
           'checkInAt', d.check_in_at,
           'checkOutAt', d.check_out_at
         ) order by d.work_date desc), '[]')
    into history
    from (
      select * from site.attendance_days
       where application_id = aid
       order by work_date desc
       limit lim
    ) d;

  return jsonb_build_object(
    'today', today,
    'todayRecord', today_row,
    'history', history
  );
end $$;

create or replace function public.site_portal_check_in()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
  today date := site.ist_today();
  d site.attendance_days;
begin
  select * into d
    from site.attendance_days
   where application_id = aid
     and work_date = today
   for update;

  if d.id is not null and d.check_in_at is not null then
    raise exception 'already_checked_in' using errcode = 'P0001';
  end if;

  if d.id is null then
    insert into site.attendance_days (application_id, work_date, check_in_at)
    values (aid, today, now())
    returning * into d;
  else
    update site.attendance_days
       set check_in_at = now(),
           check_out_at = null
     where id = d.id
    returning * into d;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'workDate', d.work_date,
    'checkInAt', d.check_in_at,
    'checkOutAt', d.check_out_at
  );
end $$;

create or replace function public.site_portal_check_out()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
  today date := site.ist_today();
  d site.attendance_days;
begin
  select * into d
    from site.attendance_days
   where application_id = aid
     and work_date = today
   for update;

  if d.id is null or d.check_in_at is null then
    raise exception 'not_checked_in' using errcode = 'P0001';
  end if;
  if d.check_out_at is not null then
    raise exception 'already_checked_out' using errcode = 'P0001';
  end if;

  update site.attendance_days
     set check_out_at = now()
   where id = d.id
  returning * into d;

  return jsonb_build_object(
    'id', d.id,
    'workDate', d.work_date,
    'checkInAt', d.check_in_at,
    'checkOutAt', d.check_out_at
  );
end $$;

create or replace function public.site_admin_list_attendance(p_date date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  day date := coalesce(p_date, site.ist_today());
  rows jsonb;
begin
  perform site.require_admin();
  select coalesce(jsonb_agg(jsonb_build_object(
           'applicationId', a.id,
           'name', a.name,
           'email', a.email,
           'jobTitle', j.title,
           'status', a.status,
           'workDate', day,
           'checkInAt', d.check_in_at,
           'checkOutAt', d.check_out_at,
           'attendanceId', d.id
         ) order by a.name), '[]')
    into rows
    from site.job_applications a
    left join site.job_postings j on j.id = a.job_id
    left join site.attendance_days d
      on d.application_id = a.id and d.work_date = day
   where a.status in ('joined', 'offer_accepted')
     and a.employment_ended_at is null;
  return jsonb_build_object('workDate', day, 'rows', rows);
end $$;

revoke all on function site.ist_today() from public, anon, authenticated;
revoke all on function public.site_portal_attendance_me(integer) from public, anon, authenticated;
revoke all on function public.site_portal_check_in() from public, anon, authenticated;
revoke all on function public.site_portal_check_out() from public, anon, authenticated;
revoke all on function public.site_admin_list_attendance(date) from public, anon, authenticated;

grant execute on function public.site_portal_attendance_me(integer) to authenticated;
grant execute on function public.site_portal_check_in() to authenticated;
grant execute on function public.site_portal_check_out() to authenticated;
grant execute on function public.site_admin_list_attendance(date) to authenticated;
