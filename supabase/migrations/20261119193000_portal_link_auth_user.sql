-- Link Auth users to job applications when invite bind was skipped
-- (e.g. Google-only user recreated as email/password).

create or replace function public.site_admin_link_portal_user(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a site.job_applications;
  uid uuid;
  uemail text;
begin
  perform site.require_admin();
  select * into a from site.job_applications where id = p_id;
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if a.status not in ('offered', 'offer_accepted', 'joined') then
    raise exception 'not_available' using errcode = 'P0001';
  end if;

  select u.id, lower(u.email) into uid, uemail
    from auth.users u
   where lower(u.email) = site.norm_email(a.email)
   order by u.created_at desc
   limit 1;

  if uid is null then
    raise exception 'no_auth_user' using errcode = 'P0002';
  end if;

  -- Free this auth user from any other application row.
  update site.job_applications
     set auth_user_id = null, updated_at = now()
   where auth_user_id = uid
     and id <> a.id;

  update site.job_applications
     set auth_user_id = uid,
         portal_invite_hash = null,
         portal_invite_expires_at = null,
         updated_at = now()
   where id = a.id;

  return jsonb_build_object(
    'applicationId', a.id,
    'authUserId', uid,
    'email', uemail
  );
end $$;

-- Signed-in employee: claim the offered/joined application that matches their Auth email.
create or replace function public.site_portal_claim()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  uemail text;
  a site.job_applications;
begin
  if uid is null then raise exception 'no_session' using errcode = '42501'; end if;

  select lower(email) into uemail from auth.users where id = uid;
  if uemail is null or length(uemail) = 0 then
    raise exception 'no_match' using errcode = 'P0001';
  end if;

  select * into a
    from site.job_applications
   where site.norm_email(email) = uemail
     and status in ('offered', 'offer_accepted', 'joined')
     and (auth_user_id is null or auth_user_id = uid)
   order by updated_at desc
   limit 1
   for update;

  if a.id is null then
    -- Already linked to a different Auth user (old Google account, etc.).
    if exists (
      select 1 from site.job_applications
       where site.norm_email(email) = uemail
         and status in ('offered', 'offer_accepted', 'joined')
         and auth_user_id is not null
         and auth_user_id <> uid
    ) then
      raise exception 'linked_elsewhere' using errcode = 'P0001';
    end if;
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  update site.job_applications
     set auth_user_id = uid,
         portal_invite_hash = null,
         portal_invite_expires_at = null,
         updated_at = now()
   where id = a.id;

  return jsonb_build_object('applicationId', a.id, 'status', a.status);
end $$;

revoke all on function public.site_admin_link_portal_user(uuid) from public, anon, authenticated;
revoke all on function public.site_portal_claim() from public, anon, authenticated;
grant execute on function public.site_admin_link_portal_user(uuid) to authenticated;
grant execute on function public.site_portal_claim() to authenticated;
