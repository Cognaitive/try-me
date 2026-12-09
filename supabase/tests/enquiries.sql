-- Enquiry pipeline (20261113100000, 20261113110000). Runs in a transaction that is rolled back:
--   docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/enquiries.sql
-- All data below is fake.
begin;

update site.config set gate_hash = encode(sha256('test-gate-secret-0123456789abcdef0123'::bytea), 'hex'),
  gate_hash_prev = null, max_enquiries_per_ip_hour = 1000;

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

create function pg_temp.expect(q text, err text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'FAIL: expected % from %', err, q;
exception when others then
  if sqlerrm <> err and sqlstate <> err then raise exception 'FAIL: expected %, got % (%) from %', err, sqlerrm, sqlstate, q; end if;
end $$;
grant execute on function pg_temp.expect(text, text) to anon, authenticated;

set local role anon;

do $$
declare g text := 'test-gate-secret-0123456789abcdef0123'; ip text := repeat('e', 64);
begin
  perform pg_temp.expect(format($q$select public.site_submit_enquiry('wrong', 'Test Client', 'client.test@example.com',
    null, 'Hello', 'project', %L)$q$, ip), '42501');
  -- Type is required and must be one of the four options.
  perform pg_temp.expect(format($q$select public.site_submit_enquiry(%L, 'Test Client', 'client.test@example.com',
    null, 'Hello', null, %L)$q$, g, ip), 'invalid_input');
  perform pg_temp.expect(format($q$select public.site_submit_enquiry(%L, 'Test Client', 'client.test@example.com',
    null, 'Hello', 'job', %L)$q$, g, ip), 'invalid_input');
  perform pg_temp.expect(format($q$select public.site_submit_enquiry(%L, 'Test Client', 'client.test@example.com',
    null, 'Hello', 'Project', %L)$q$, g, ip), 'invalid_input');
  perform public.site_submit_enquiry(g, 'Test Client', 'Client.Test@Example.com', 'Example Co', 'Need a data pipeline',
    'project', ip);
  perform pg_temp.expect('select 1 from public.enquiries', '42501');
end $$;

reset role;
do $$
declare eid bigint;
begin
  select e.id into eid from public.enquiries e where e.email = 'client.test@example.com';
  assert (select enquiry_type from public.enquiries where enquiries.id = eid) = 'project', 'type stored';
  insert into t values ('id', eid::text);
  -- Direct writes are checked too.
  begin
    update public.enquiries set enquiry_type = 'job' where enquiries.id = eid;
    raise exception 'FAIL: bad enquiry_type stored';
  exception when check_violation then null;
  end;
  begin
    insert into site.enquiry_reviews (enquiry_id, status) values (eid, 'shortlisted');
    raise exception 'FAIL: hiring status stored on an enquiry';
  exception when check_violation then null;
  end;
  assert to_regprocedure('public.site_submit_enquiry(text, text, text, text, text, text)') is null, 'untyped overload gone';
  -- Applications keep their hiring statuses.
  assert pg_get_constraintdef((select oid from pg_constraint where conname = 'job_applications_status_check'))
    ~ 'shortlisted.*offered.*offer_accepted.*offer_declined.*joined.*rejected', 'application statuses unchanged';
end $$;

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000b1', 'admin.test@example.com', now());
insert into site.admins (email) values ('admin.test@example.com');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
do $$
declare eid bigint := (select v from t where k = 'id')::bigint; s text; e jsonb;
begin
  foreach s in array array['shortlisted', 'rejected', 'offered', 'joined', 'New', ''] loop
    perform pg_temp.expect(format('select public.site_admin_set_enquiry(%s, %L, null)', eid, s), 'invalid_input');
  end loop;
  foreach s in array array['new', 'contacted', 'in_discussion', 'proposal_sent', 'won', 'lost', 'spam'] loop
    perform public.site_admin_set_enquiry(eid, s, 'note');
  end loop;
  select x into e from jsonb_array_elements(public.site_admin_data()->'enquiries') x where (x->>'id')::bigint = eid;
  assert e->>'status' = 'spam' and e->>'enquiryType' = 'project', 'admin data has status and type';
  assert exists (select 1 from jsonb_array_elements(public.site_admin_data()->'enquiries') x
                  where x ? 'enquiryType'), 'enquiryType key present';
end $$;
reset role;

select 'enquiries tests passed';
rollback;
