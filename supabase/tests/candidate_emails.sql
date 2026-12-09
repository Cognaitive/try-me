-- Candidate emails (20261113120000): welcome recipient, opt-out, retention reminder selection. Rolled back:
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/candidate_emails.sql
-- Needs a published job (seed: data-engineering-intern). All data below is fake.
begin;

update site.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  gate_hash_prev = null, max_applications_per_ip_hour = 1000;
-- Only this test's rows may be due.
update site.job_applications set reminded_application_at = now(), reminded_bgv_at = now(), reminded_joined_at = now();

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

create function pg_temp.expect(q text, err text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FAIL: expected % from %', err, q;
exception when others then
  if sqlerrm <> err and sqlstate <> err then raise exception 'FAIL: expected %, got % (%) from %', err, sqlerrm, sqlstate, q; end if;
end $$;
grant execute on function pg_temp.expect(text, text) to anon;

set local role anon;
do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; r jsonb; k text;
begin
  foreach k in array array['due', 'optout', 'emp', 'left', 'rej', 'rejnobgv', 'far', 'near', 'fresh'] loop
    r := public.site_submit_application(g, 'data-engineering-intern', 'Email <Test>', 'mail.' || k || '@example.com',
      '+91 90000 00003', null, 'https://example.com/cv.pdf', null, null, true, repeat('7', 64), 'test', 'linux',
      '{"degree":"B.Tech","university":"Example University","college":"Example College","year":2025,"scoreType":"cgpa",
        "score":8,"city":"Testpur","delhiOffice":true,"income":"5l_10l","family":[{"relationship":"father","occupation":"Teacher"}]}'::jsonb
        || jsonb_build_object('joinDate', current_date + 30), true);
    insert into t values (k, r->>'id');
  end loop;
end $$;
reset role;

create function pg_temp.app(k text) returns uuid language sql as $$ select v::uuid from t where k = $1 $$;
create function pg_temp.due() returns jsonb language sql as $$
  select public.site_email_reminders_due('test-gate-secret-0123456789abcdef0123', 100)
$$;
grant execute on function pg_temp.app(text) to anon, authenticated;
grant execute on function pg_temp.due() to anon;
create function pg_temp.due_kinds(k text) returns text[] language sql as $$
  select coalesce(array_agg(x->>'kind' order by x->>'kind'), '{}') from jsonb_array_elements(pg_temp.due()) x
   where x->>'id' = pg_temp.app(k)::text
$$;
grant execute on function pg_temp.due_kinds(text) to anon;

-- Applied 12 months minus 30 days ago: whole application deleted in 30 days.
update site.job_applications set created_at = now() - interval '12 months' + interval '30 days'
 where id in (pg_temp.app('due'), pg_temp.app('optout'), pg_temp.app('emp'));
update site.job_applications set created_at = now() - interval '12 months' + interval '40 days' where id = pg_temp.app('far');
update site.job_applications set created_at = now() - interval '12 months' + interval '20 days' where id = pg_temp.app('near');
-- Joined and still employed (no end date): nothing is deleted, so no reminder.
update site.job_applications set status = 'joined' where id = pg_temp.app('emp');
-- Joined, employment ended 12 months minus 30 days ago.
update site.job_applications set status = 'joined', created_at = now() - interval '20 months' where id = pg_temp.app('left');
update site.job_applications set employment_ended_at = current_date - interval '12 months' + interval '30 days'
 where id = pg_temp.app('left');
-- Not hired 60 days ago: BGV data deleted in 30 days (only if there is BGV data).
update site.job_applications set status = 'rejected', created_at = now() - interval '3 months'
 where id in (pg_temp.app('rej'), pg_temp.app('rejnobgv'));
update site.job_applications set status_changed_at = now() - interval '60 days'
 where id in (pg_temp.app('rej'), pg_temp.app('rejnobgv'));
insert into site.application_references (application_id, details) values (pg_temp.app('rej'), '{}');

set local role anon;

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; d jsonb; w jsonb;
begin
  -- Gate required.
  perform pg_temp.expect('select public.site_email_reminders_due(''wrong-gate-0123456789abcdef0123456789'', 10)', 'forbidden');
  perform pg_temp.expect(format('select public.site_email_opt_out(%L, %L)', 'wrong-gate-0123456789abcdef0123456789', pg_temp.app('due')), 'forbidden');
  perform pg_temp.expect(format('select public.site_email_reminder_sent(%L, %L, %L)', g, pg_temp.app('due'), 'other'), 'invalid_input');

  -- Welcome: stored address of a just-created application; opted out or older than 15 minutes -> nothing.
  w := public.site_email_welcome_target(g, pg_temp.app('fresh'));
  assert w->>'email' = 'mail.fresh@example.com' and w->>'name' = 'Email <Test>' and w->>'jobTitle' is not null, 'welcome: ' || coalesce(w::text, 'null');
  assert public.site_email_welcome_target(g, pg_temp.app('due')) is null, 'welcome only right after applying';
  assert public.site_email_welcome_target(g, gen_random_uuid()) is null, 'unknown id';

  -- Opt-out is recorded once; unknown id reports false.
  assert public.site_email_opt_out(g, pg_temp.app('optout')), 'opted out';
  assert public.site_email_opt_out(g, pg_temp.app('optout')), 'opt-out is idempotent';
  assert not public.site_email_opt_out(g, gen_random_uuid()), 'unknown application';

  assert pg_temp.due_kinds('due') = array['application'], '30 days out selected: ' || pg_temp.due()::text;
  d := (select x from jsonb_array_elements(pg_temp.due()) x where x->>'id' = pg_temp.app('due')::text);
  assert d->>'email' = 'mail.due@example.com' and d->>'name' = 'Email <Test>' and (d->>'deleteOn')::date = current_date + 30, 'row: ' || d::text;
  assert pg_temp.due_kinds('optout') = '{}', 'opted out: skipped';
  assert pg_temp.due_kinds('emp') = '{}', 'joined without end date: skipped';
  assert pg_temp.due_kinds('left') = array['joined'], 'joined, left: ' || pg_temp.due()::text;
  assert pg_temp.due_kinds('rej') = array['bgv'], 'not hired with BGV data: ' || pg_temp.due()::text;
  assert pg_temp.due_kinds('rejnobgv') = '{}', 'not hired without BGV data: skipped';
  assert pg_temp.due_kinds('far') = '{}' and pg_temp.due_kinds('near') = '{}', 'outside the 27-30 day window';
  assert pg_temp.due_kinds('fresh') = '{}', 'new application: nothing due';
  assert jsonb_array_length(public.site_email_reminders_due(g, 1)) = 1, 'batch limit';

  -- Sent once per kind.
  perform public.site_email_reminder_sent(g, pg_temp.app('due'), 'application');
  perform public.site_email_reminder_sent(g, pg_temp.app('rej'), 'bgv');
  perform public.site_email_reminder_sent(g, pg_temp.app('left'), 'joined');
  assert pg_temp.due_kinds('due') = '{}' and pg_temp.due_kinds('rej') = '{}' and pg_temp.due_kinds('left') = '{}',
    'already reminded: skipped: ' || pg_temp.due()::text;
  assert jsonb_array_length(pg_temp.due()) = 0, 'nothing else due: ' || pg_temp.due()::text;
end $$;
reset role;

do $$ begin
  -- The reminder date is the admin "BGV data deleted on" date.
  assert site.bgv_delete_on(a) = current_date + 30 from site.job_applications a where id = pg_temp.app('rej');
  -- The opt-out covers other applications from the same address.
  assert site.email_opted_out('Mail.OptOut@Example.com'), 'opt-out by address';
end $$;

-- A new decision is a new deletion date: its reminder may go out again; a non-status edit keeps the stamp.
update site.job_applications set admin_notes = 'note' where id = pg_temp.app('rej');
do $$ begin
  assert (select reminded_bgv_at is not null from site.job_applications where id = pg_temp.app('rej')), 'edit keeps stamp';
end $$;
update site.job_applications set status = 'offer_declined' where id = pg_temp.app('rej');
do $$ begin
  assert (select reminded_bgv_at is null from site.job_applications where id = pg_temp.app('rej')), 'new decision resets stamp';
end $$;

-- Admin dashboard shows the opt-out.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000b2', 'admin.mail@example.com', now());
insert into site.admins (email) values ('admin.mail@example.com');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
do $$
declare apps jsonb := public.site_admin_data()->'applications';
begin
  assert (select x->>'emailOptOutAt' from jsonb_array_elements(apps) x where x->>'id' = pg_temp.app('optout')::text) is not null, 'badge data';
  assert (select x->'emailOptOutAt' from jsonb_array_elements(apps) x where x->>'id' = pg_temp.app('due')::text) = 'null'::jsonb, 'not opted out';
  perform public.site_admin_delete_application(pg_temp.app('optout'));
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from site.job_applications where id = pg_temp.app('optout')), 'erase removes the row and its email flags';
end $$;

select 'candidate_emails tests passed' as result;
rollback;
