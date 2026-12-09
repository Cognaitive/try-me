-- Employee leave requests and goals (portal self-service + admin review).

create table if not exists site.leave_requests (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references site.job_applications(id) on delete cascade,
  kind text not null check (kind in ('leave', 'wfh', 'half_day')),
  start_date date not null,
  end_date date not null,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reviewer_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leave_requests_dates check (end_date >= start_date)
);

create index if not exists leave_requests_app_idx on site.leave_requests (application_id, start_date desc);
create index if not exists leave_requests_status_idx on site.leave_requests (status) where status = 'pending';

create table if not exists site.employee_goals (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references site.job_applications(id) on delete cascade,
  title text not null,
  detail text,
  target_date date,
  status text not null default 'active' check (status in ('draft', 'active', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists employee_goals_app_idx on site.employee_goals (application_id, created_at desc);

alter table site.leave_requests enable row level security;
alter table site.employee_goals enable row level security;

create or replace function site.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists leave_requests_touch on site.leave_requests;
create trigger leave_requests_touch before update on site.leave_requests
  for each row execute function site.touch_updated_at();

drop trigger if exists employee_goals_touch on site.employee_goals;
create trigger employee_goals_touch before update on site.employee_goals
  for each row execute function site.touch_updated_at();

create or replace function site.portal_bound_application_id()
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  aid uuid;
begin
  if auth.uid() is null then raise exception 'no_session' using errcode = '42501'; end if;
  select id into aid from site.job_applications where auth_user_id = auth.uid();
  if aid is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return aid;
end $$;

-- Employee: list + create leave
create or replace function public.site_portal_list_leaves()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
  rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'kind', r.kind, 'startDate', r.start_date, 'endDate', r.end_date,
           'reason', r.reason, 'status', r.status, 'reviewerNote', r.reviewer_note,
           'createdAt', r.created_at
         ) order by r.start_date desc, r.created_at desc), '[]')
    into rows
    from site.leave_requests r
   where r.application_id = aid;
  return rows;
end $$;

create or replace function public.site_portal_create_leave(
  p_kind text,
  p_start date,
  p_end date,
  p_reason text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
  rid uuid;
begin
  if p_kind is null or p_kind not in ('leave', 'wfh', 'half_day') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  insert into site.leave_requests (application_id, kind, start_date, end_date, reason)
  values (aid, p_kind, p_start, p_end, nullif(btrim(coalesce(p_reason, '')), ''))
  returning id into rid;
  return rid;
end $$;

create or replace function public.site_portal_cancel_leave(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
begin
  update site.leave_requests
     set status = 'cancelled'
   where id = p_id
     and application_id = aid
     and status = 'pending';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- Employee: goals
create or replace function public.site_portal_list_goals()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
  rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'title', g.title, 'detail', g.detail,
           'targetDate', g.target_date, 'status', g.status, 'createdAt', g.created_at
         ) order by g.created_at desc), '[]')
    into rows
    from site.employee_goals g
   where g.application_id = aid;
  return rows;
end $$;

create or replace function public.site_portal_upsert_goal(
  p_id uuid default null,
  p_title text default null,
  p_detail text default null,
  p_target date default null,
  p_status text default 'active'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  aid uuid := site.portal_bound_application_id();
  gid uuid;
  title text := nullif(btrim(coalesce(p_title, '')), '');
begin
  if p_status is null or p_status not in ('draft', 'active', 'done', 'cancelled') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_id is null then
    if title is null or length(title) < 2 then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
    insert into site.employee_goals (application_id, title, detail, target_date, status)
    values (aid, left(title, 200), nullif(btrim(coalesce(p_detail, '')), ''), p_target, p_status)
    returning id into gid;
    return gid;
  end if;

  update site.employee_goals g
     set title = coalesce(left(title, 200), g.title),
         detail = case when p_detail is null then g.detail else nullif(btrim(p_detail), '') end,
         target_date = coalesce(p_target, g.target_date),
         status = p_status
   where g.id = p_id
     and g.application_id = aid
  returning g.id into gid;
  if gid is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return gid;
end $$;

-- Admin review
create or replace function public.site_admin_list_leaves(p_status text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  rows jsonb;
begin
  perform site.require_admin();
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'applicationId', r.application_id, 'name', a.name, 'email', a.email,
           'jobTitle', j.title, 'kind', r.kind, 'startDate', r.start_date, 'endDate', r.end_date,
           'reason', r.reason, 'status', r.status, 'reviewerNote', r.reviewer_note,
           'createdAt', r.created_at
         ) order by r.created_at desc), '[]')
    into rows
    from site.leave_requests r
    join site.job_applications a on a.id = r.application_id
    left join site.job_postings j on j.id = a.job_id
   where p_status is null or r.status = p_status;
  return rows;
end $$;

create or replace function public.site_admin_set_leave_status(
  p_id uuid,
  p_status text,
  p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform site.require_admin();
  if p_status is null or p_status not in ('approved', 'rejected', 'pending') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update site.leave_requests
     set status = p_status,
         reviewer_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

create or replace function public.site_admin_list_goals()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  rows jsonb;
begin
  perform site.require_admin();
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'applicationId', g.application_id, 'name', a.name, 'email', a.email,
           'jobTitle', j.title, 'title', g.title, 'detail', g.detail,
           'targetDate', g.target_date, 'status', g.status, 'createdAt', g.created_at
         ) order by g.created_at desc), '[]')
    into rows
    from site.employee_goals g
    join site.job_applications a on a.id = g.application_id
    left join site.job_postings j on j.id = a.job_id;
  return rows;
end $$;

revoke all on function site.portal_bound_application_id() from public, anon, authenticated;
revoke all on function public.site_portal_list_leaves() from public, anon, authenticated;
revoke all on function public.site_portal_create_leave(text, date, date, text) from public, anon, authenticated;
revoke all on function public.site_portal_cancel_leave(uuid) from public, anon, authenticated;
revoke all on function public.site_portal_list_goals() from public, anon, authenticated;
revoke all on function public.site_portal_upsert_goal(uuid, text, text, date, text) from public, anon, authenticated;
revoke all on function public.site_admin_list_leaves(text) from public, anon, authenticated;
revoke all on function public.site_admin_set_leave_status(uuid, text, text) from public, anon, authenticated;
revoke all on function public.site_admin_list_goals() from public, anon, authenticated;

grant execute on function public.site_portal_list_leaves() to authenticated;
grant execute on function public.site_portal_create_leave(text, date, date, text) to authenticated;
grant execute on function public.site_portal_cancel_leave(uuid) to authenticated;
grant execute on function public.site_portal_list_goals() to authenticated;
grant execute on function public.site_portal_upsert_goal(uuid, text, text, date, text) to authenticated;
grant execute on function public.site_admin_list_leaves(text) to authenticated;
grant execute on function public.site_admin_set_leave_status(uuid, text, text) to authenticated;
grant execute on function public.site_admin_list_goals() to authenticated;
