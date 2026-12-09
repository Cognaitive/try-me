-- 2026-11-12
-- 1) Gate secrets can be rotated without downtime: check_gate accepts gate_hash or gate_hash_prev
--    (set prev = old hash while the new secret is deployed, then null it).
-- 2) Applications record the candidate's preferred operating system (shown to admins only).
-- 3) Screening links carry the application token in the URL fragment (#app=), which browsers never
--    send to servers, logs or Referer headers.
-- 4) Written section: adds a prompt-writing scenario (manual review) and 12 minutes instead of 6.
-- 5) Admin preview: js_admin_preview renders any section for an allow-listed admin without
--    creating an attempt or storing anything, and without answer keys.
-- 6) Retention (DPDP Act alignment): one configurable value, site.config.retention_months
--    (12, confirmed 2026-11-12). site.purge_expired() runs daily via pg_cron and
--    deletes applications + screening attempts older than that. Resume files cannot be deleted
--    from SQL (storage.protect_objects_delete), so their paths are queued in site.resume_purge_queue
--    and the /admin dashboard removes them through the Storage API on next load.
-- 7) Erasure on request: deleting a candidate from either dashboard removes both the site
--    application and the screening attempt (and queues the resume file).

-- ---------------------------------------------------------------- 1) gate rotation

alter table site.config add column if not exists gate_hash_prev text;
alter table screening.config add column if not exists gate_hash_prev text;

create or replace function site.check_gate(p_gate text) returns void
language plpgsql stable set search_path = '' as $$
declare h text;
begin
  if p_gate is null or length(p_gate) < 32 then raise exception 'forbidden' using errcode = '42501'; end if;
  h := encode(sha256(convert_to(p_gate, 'UTF8')), 'hex');
  if not exists (select 1 from site.config c where h = c.gate_hash or h = c.gate_hash_prev) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function screening.check_gate(p_gate text) returns void
language plpgsql stable set search_path = '' as $$
declare h text;
begin
  if p_gate is null or length(p_gate) < 32 then raise exception 'forbidden' using errcode = '42501'; end if;
  h := screening.sha256_hex(p_gate);
  if not exists (select 1 from screening.config c where h = c.gate_hash or h = c.gate_hash_prev) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------- 2+3) applications

alter table site.job_applications add column if not exists os_preference text
  check (os_preference is null or os_preference in ('windows', 'macos', 'linux', 'no_preference'));

drop function if exists public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text);

create or replace function public.site_submit_application(p_gate text, p_job_slug text, p_name text,
  p_email text, p_phone text, p_linkedin text, p_resume_url text, p_resume_ext text, p_note text,
  p_consent boolean, p_ip_hash text, p_user_agent text, p_os text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare j site.job_postings; app_id uuid := gen_random_uuid(); path text;
  tok text := encode(extensions.gen_random_bytes(32), 'hex');
  test_url text;
begin
  perform site.check_gate(p_gate);
  select * into j from site.job_postings where slug = p_job_slug and published;
  if j.id is null then raise exception 'job_not_found' using errcode = 'P0002'; end if;

  p_name := btrim(coalesce(p_name, '')); p_email := lower(btrim(coalesce(p_email, '')));
  p_phone := btrim(coalesce(p_phone, '')); p_linkedin := nullif(btrim(coalesce(p_linkedin, '')), '');
  p_resume_url := nullif(btrim(coalesce(p_resume_url, '')), ''); p_note := nullif(btrim(coalesce(p_note, '')), '');
  p_os := nullif(btrim(coalesce(p_os, '')), '');
  if length(p_name) not between 2 and 120 or not site.valid_email(p_email)
     or p_phone !~ '^\+?[0-9 ()-]{8,20}$' or length(regexp_replace(p_phone, '\D', '', 'g')) not between 8 and 15
     or (p_linkedin is not null and (length(p_linkedin) > 300 or p_linkedin !~ '^https://([a-z]{2,3}\.)?linkedin\.com/[^\s]+$'))
     or (p_resume_url is not null and (length(p_resume_url) > 500 or p_resume_url !~ '^https://[^\s]+$'))
     or (p_resume_ext is not null and p_resume_ext not in ('pdf', 'doc', 'docx'))
     or (p_resume_url is null and p_resume_ext is null)
     or (p_os is not null and p_os not in ('windows', 'macos', 'linux', 'no_preference'))
     or length(coalesce(p_note, '')) > 2000 or p_consent is not true then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if exists (select 1 from site.job_applications where job_id = j.id and lower(email) = p_email) then
    raise exception 'already_applied' using errcode = 'P0001';
  end if;
  perform site.hit_rate('application', p_ip_hash, (select max_applications_per_ip_hour from site.config));

  if p_resume_ext is not null then path := j.slug || '/' || app_id || '.' || p_resume_ext; end if;
  insert into site.job_applications (id, job_id, name, email, phone, linkedin, resume_url, resume_path,
      note, consent_at, ip_hash, user_agent, tracking_hash, os_preference)
    values (app_id, j.id, p_name, p_email, p_phone, p_linkedin, p_resume_url, path, p_note, now(),
      p_ip_hash, left(p_user_agent, 300), site.sha256_hex(tok), p_os);
  if j.screening_url is not null then
    test_url := rtrim(j.screening_url, '/') || '/#app=' || tok;
  end if;
  return jsonb_build_object('id', app_id, 'resumePath', path, 'screeningUrl', test_url,
    'trackingToken', tok);
end $$;

create or replace function public.site_application_status(p_gate text, p_token text, p_ip_hash text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; j site.job_postings; scr jsonb; rev text; test_url text; stage text;
begin
  perform site.check_gate(p_gate);
  perform site.hit_rate('status', p_ip_hash, (select max_status_lookups_per_ip_hour from site.config));
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into a from site.job_applications where tracking_hash = site.sha256_hex(p_token);
  if not found then return null; end if;
  select * into j from site.job_postings where id = a.job_id;

  if to_regclass('screening.attempts') is not null then
    begin
      execute $q$
        select jsonb_build_object(
            'state', case when status = 'in_progress' and now() <= deadline_at then 'in_progress' else 'completed' end,
            'completedAt', case when status = 'in_progress' and now() <= deadline_at then null
                                else coalesce(finished_at, deadline_at) end),
               review_status
          from screening.attempts where email_norm = $1
      $q$ into scr, rev using site.norm_email(a.email);
    exception when others then
      scr := null; rev := null;
    end;
  end if;

  stage := case
    when a.status = 'rejected' or rev = 'rejected' then 'closed'
    when a.status = 'shortlisted' or rev = 'shortlisted' then 'shortlisted'
    else 'review' end;

  if j.screening_url is not null and (scr is null or scr->>'state' <> 'completed') then
    test_url := rtrim(j.screening_url, '/') || '/#app=' || p_token;
  end if;

  return jsonb_build_object(
    'jobTitle', j.title,
    'appliedAt', a.created_at,
    'stage', stage,
    'screening', coalesce(scr, jsonb_build_object('state',
      case when j.screening_url is not null then 'not_started' else 'not_required' end)),
    'screeningUrl', test_url);
end $$;

-- ---------------------------------------------------------------- JD: stipend + minimum duration

update site.job_postings
   set body = replace(body, 'This is a full-time, on-site role based in New Delhi.',
         E'This is a full-time, on-site role based in New Delhi.\n\n## Stipend and duration\n- Stipend: Rs. 10,000 per month.\n- Duration: minimum 3 months, working in office in New Delhi.'),
       updated_at = now()
 where slug = 'data-engineering-intern' and body not like '%Rs. 10,000%';

-- ---------------------------------------------------------------- 4) written section

insert into screening.sections (code, ord, title, instructions, context, time_limit_s, auto_scored) values ('written', 6, 'Written answers & prompt writing', 'These three questions are about working with AI on real client data: setting rules when a model needs correcting, putting guardrails around data, and writing a prompt. Answer the first two briefly in your own words (a few sentences each); for the last one, write the actual prompt. They are read by the hiring team and are not auto-scored.', null, 720, false)
  on conflict (code) do update set ord = excluded.ord, title = excluded.title, instructions = excluded.instructions, context = excluded.context, time_limit_s = excluded.time_limit_s, auto_scored = excluded.auto_scored;
insert into screening.questions (id, section_code, slot, kind, points, prompt, payload, answer) values ('w.prompt.invoice', 'written', 'w3', 'free', 0, 'Prompt-writing scenario. A client wants an LLM to turn purchase invoices like the fictional sample below into JSON for their accounts system. Write the ACTUAL PROMPT you would give the model (the prompt itself, not a description of it). Your prompt must: (1) extract invoice_number, invoice_date (YYYY-MM-DD), seller_name, seller_gstin, buyer_name, line_items (description, quantity, rate, amount), taxable_value, tax_amount and grand_total; (2) say exactly what to do when a field is missing or unreadable (no guessing, and no calculating a value that is not printed); (3) return only valid JSON in a fixed shape, with no extra text; (4) refuse to output personal data that was not asked for (phone numbers, email addresses, bank details, signatures), even if it appears on the invoice.', '{"maxLen":3000,"code":"TAX INVOICE            No: SV/24-25/0187      Date: 07-03-2025\nSeller: Sample Weaves Pvt Ltd, GSTIN 07AAAAA0000A1Z5\nBuyer:  Demo Garments LLP      Phone: 98XXXXXX10\n1. Cotton fabric      120 m  @ 85.00          = 10,200.00\n2. Polyester lining    40 m  @ [unreadable]   =  2,400.00\nTaxable value 12,600.00   IGST @ 5% 630.00   Grand total 13,230.00\nBank: A/c XXXXXXXX1234   IFSC XXXX0000000"}'::jsonb, '{}'::jsonb)
  on conflict (id) do update set section_code = excluded.section_code, slot = excluded.slot, kind = excluded.kind, points = excluded.points, prompt = excluded.prompt, payload = excluded.payload, answer = excluded.answer, active = true;

-- ---------------------------------------------------------------- 5) question rendering + preview

-- One random active variant per slot (same selection issue_items has always used).
create or replace function screening.pick_questions(p_section text) returns setof screening.questions
language sql volatile set search_path = '' as $$
  select id, section_code, slot, kind, points, prompt, payload, answer, active
    from (select distinct on (slot) *
            from (select *, random() as r from screening.questions where section_code = p_section and active) x
           order by slot, r) y
   order by slot
$$;

-- Builds what the candidate sees (display) and the per-attempt answer key (key) for one question.
create or replace function screening.render_question(q screening.questions) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  disp jsonb; k jsonb; maxp numeric := q.points;
  perm int[]; opts jsonb; gen jsonb; err_keys text[]; f jsonb; fields jsonb; truths jsonb; errs jsonb;
begin
  disp := jsonb_build_object('kind', q.kind, 'prompt', q.prompt);
  if q.kind = 'mcq' then
    select array_agg(i order by random()) into perm
      from generate_series(0, jsonb_array_length(q.payload->'options') - 1) i;
    select jsonb_agg(q.payload->'options'->p order by o) into opts from unnest(perm) with ordinality as u(p, o);
    disp := disp || jsonb_build_object('options', opts, 'optionsAreCode', coalesce(q.payload->'optionsAreCode', 'false'));
    k := jsonb_build_object('correct', array_position(perm, (q.answer->>'correct')::int) - 1);
  elsif q.kind = 'short' then
    disp := disp || jsonb_build_object('code', q.payload->'code');
    k := jsonb_build_object('accepted', q.answer->'accepted');
  elsif q.kind = 'numeric_gen' then
    gen := screening.gen_numeric(q.answer->>'gen');
    disp := jsonb_build_object('kind', 'numeric', 'prompt', screening.fill_template(q.prompt, gen->'vars'));
    k := jsonb_build_object('answer', gen->'answer', 'tol', q.answer->'tol');
  elsif q.kind = 'free' then
    disp := disp || jsonb_build_object('maxLen', q.payload->'maxLen');
    if q.payload ? 'code' then disp := disp || jsonb_build_object('code', q.payload->'code'); end if;
    k := '{}';
  elsif q.kind = 'verify' then
    select array_agg(e->>'key') into err_keys
      from (select e from jsonb_array_elements(q.answer->'fields') e order by random()
            limit (q.answer->>'errors')::int) x;
    fields := '[]'; truths := '{}'; errs := '{}';
    for f in select * from jsonb_array_elements(q.answer->'fields') loop
      truths := truths || jsonb_build_object(f->>'key', f->>'truth');
      if (f->>'key') = any(err_keys) then
        errs := errs || jsonb_build_object(f->>'key', f->>'truth');
        fields := fields || jsonb_build_array(jsonb_build_object('key', f->>'key', 'label', f->>'label',
          'value', f->'wrong'->>screening.rand_int(0, jsonb_array_length(f->'wrong') - 1)));
      else
        fields := fields || jsonb_build_array(jsonb_build_object('key', f->>'key', 'label', f->>'label', 'value', f->>'truth'));
      end if;
    end loop;
    disp := disp || jsonb_build_object('image', q.payload->'image', 'alt', q.payload->'alt', 'fields', fields);
    k := jsonb_build_object('errors', errs, 'truths', truths);
    maxp := 2 * coalesce(array_length(err_keys, 1), 0);
  end if;
  return jsonb_build_object('display', disp, 'key', k, 'maxPoints', maxp);
end $$;

create or replace function screening.issue_items(p_attempt uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare s record; q screening.questions; pos int; r jsonb;
begin
  for s in select * from screening.sections order by ord loop
    insert into screening.attempt_sections (attempt_id, section_code, ord) values (p_attempt, s.code, s.ord);
    pos := 0;
    for q in select * from screening.pick_questions(s.code) loop
      r := screening.render_question(q);
      insert into screening.attempt_items (attempt_id, section_code, pos, question_id, kind, display, key, max_points, auto_scored)
        values (p_attempt, s.code, pos, q.id, r->'display'->>'kind', r->'display', r->'key',
                case when s.auto_scored then (r->>'maxPoints')::numeric else 0 end, s.auto_scored);
      pos := pos + 1;
    end loop;
  end loop;
end $$;

-- Admin-only preview of one section, shaped like js_current. Writes nothing; never returns keys.
create or replace function public.js_admin_preview(p_ord int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare sec screening.sections; n int; q screening.questions; items jsonb := '[]'; pos int := 0;
begin
  perform screening.require_admin();
  select * into sec from screening.sections where ord = p_ord;
  if not found then raise exception 'invalid_input' using errcode = '22023'; end if;
  select count(*) into n from screening.sections;
  for q in select * from screening.pick_questions(sec.code) loop
    items := items || jsonb_build_array((screening.render_question(q)->'display') || jsonb_build_object('pos', pos));
    pos := pos + 1;
  end loop;
  return jsonb_build_object(
    'done', false, 'preview', true,
    'section', jsonb_build_object('code', sec.code, 'ord', sec.ord, 'total', n, 'title', sec.title,
      'instructions', sec.instructions, 'context', sec.context, 'timeLimitS', sec.time_limit_s,
      'deadlineAt', now() + make_interval(secs => sec.time_limit_s), 'serverNow', now()),
    'items', items);
end $$;

-- ---------------------------------------------------------------- 6) retention

alter table site.config add column if not exists retention_months int not null default 12
  check (retention_months between 1 and 120);
-- Single source of truth is site.config.retention_months (this column was never read).
alter table screening.config drop column if exists retention_months;

create table if not exists site.resume_purge_queue (
  path text primary key,
  queued_at timestamptz not null default now()
);
alter table site.resume_purge_queue enable row level security;
revoke all on site.resume_purge_queue from public, anon, authenticated;

-- Deletes one person's hiring records (site application(s) + screening attempt). Resume files are
-- queued for Storage deletion. Matches by application id and by normalised email.
create or replace function site.erase_candidate(p_email_norm text, p_app_ids uuid[]) returns void
language plpgsql volatile set search_path = '' as $$
begin
  insert into site.resume_purge_queue (path)
    select resume_path from site.job_applications
     where resume_path is not null and (id = any(p_app_ids) or site.norm_email(email) = p_email_norm)
    on conflict do nothing;
  delete from screening.attempts
   where (p_email_norm is not null and email_norm = p_email_norm) or application_id = any(p_app_ids);
  delete from site.job_applications
   where id = any(p_app_ids) or (p_email_norm is not null and site.norm_email(email) = p_email_norm);
end $$;

create or replace function site.purge_expired() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare cutoff timestamptz; ids uuid[]; n_att int; n_app int;
begin
  cutoff := now() - make_interval(months => (select retention_months from site.config));
  select coalesce(array_agg(id), '{}') into ids from site.job_applications where created_at < cutoff;
  insert into site.resume_purge_queue (path)
    select resume_path from site.job_applications where id = any(ids) and resume_path is not null
    on conflict do nothing;
  delete from screening.attempts where started_at < cutoff or application_id = any(ids);
  get diagnostics n_att = row_count;
  delete from site.job_applications where id = any(ids);
  get diagnostics n_app = row_count;
  delete from site.rate_events where created_at < now() - interval '2 days';
  return jsonb_build_object('cutoff', cutoff, 'applications', n_app, 'attempts', n_att);
end $$;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('dpdp-retention-purge', '30 20 * * *', 'select site.purge_expired()');

-- ---------------------------------------------------------------- 7) erasure from either dashboard

create or replace function public.js_admin_delete(p_attempt uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a screening.attempts;
begin
  perform screening.require_admin();
  select * into a from screening.attempts where id = p_attempt;
  if not found then return; end if;
  perform site.erase_candidate(a.email_norm, array_remove(array[a.application_id], null));
end $$;

create or replace function public.site_admin_delete_application(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare em text;
begin
  perform site.require_admin();
  select site.norm_email(email) into em from site.job_applications where id = p_id;
  if em is null then return; end if;
  perform site.erase_candidate(em, array[p_id]);
end $$;

create or replace function public.site_admin_resume_purge_done(p_paths text[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform site.require_admin();
  delete from site.resume_purge_queue where path = any(p_paths);
end $$;

-- ---------------------------------------------------------------- admin views (+ OS preference)

create or replace function public.site_admin_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare enq jsonb; apps jsonb; jobs jsonb; scr jsonb; scr_ok boolean := false; purge jsonb;
begin
  perform site.require_admin();

  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'createdAt', e.created_at, 'name', e.name,
      'email', e.email, 'company', e.company, 'message', e.message,
      'status', coalesce(r.status, 'new'), 'adminNotes', r.admin_notes) order by e.created_at desc), '[]')
    into enq from public.enquiries e left join site.enquiry_reviews r on r.enquiry_id = e.id;

  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'createdAt', a.created_at, 'jobId', a.job_id,
      'jobSlug', j.slug, 'jobTitle', j.title, 'name', a.name, 'email', a.email, 'emailNorm', site.norm_email(a.email),
      'phone', a.phone, 'linkedin', a.linkedin, 'resumeUrl', a.resume_url, 'resumePath', a.resume_path,
      'osPreference', a.os_preference,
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

  select coalesce(jsonb_agg(path), '[]') into purge from site.resume_purge_queue;

  return jsonb_build_object('enquiries', enq, 'applications', apps, 'jobs', jobs,
    'screening', jsonb_build_object('available', scr_ok, 'byEmail', coalesce(scr, '{}')),
    'resumePurge', purge, 'retentionMonths', (select retention_months from site.config));
end $$;

create or replace function public.js_admin_list(p_include_all boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r screening.attempts; cfg screening.config; out jsonb;
begin
  perform screening.require_admin();
  select * into cfg from screening.config;
  for r in select * from screening.attempts
            where status = 'in_progress' and now() > deadline_at + make_interval(secs => cfg.grace_seconds) for update loop
    perform screening.current_section(r);
  end loop;

  select coalesce(jsonb_agg(row order by (row->>'pct')::numeric desc nulls last), '[]') into out from (
    select jsonb_build_object(
      'id', a.id, 'name', a.name, 'email', a.email, 'phone', a.phone, 'linkedin', a.linkedin,
      'osPreference', (select ja.os_preference from site.job_applications ja
                        where ja.id = a.application_id or (a.application_id is null and site.norm_email(ja.email) = a.email_norm)
                        order by ja.created_at desc limit 1),
      'status', a.status, 'startedAt', a.started_at, 'finishedAt', a.finished_at,
      'voidReason', a.void_reason, 'voidedAt', a.voided_at,
      'timeTakenS', extract(epoch from (coalesce(a.finished_at, now()) - a.started_at))::int,
      'score', a.score, 'maxScore', a.max_score, 'pct', a.pct,
      'passed', a.status not in ('in_progress', 'voided') and a.pct >= cfg.pass_pct,
      'telemetry', a.telemetry, 'reviewStatus', a.review_status, 'reviewNotes', a.review_notes,
      'sections', (select jsonb_agg(jsonb_build_object(
          'code', s.section_code, 'title', sec.title, 'autoScored', sec.auto_scored, 'late', s.late,
          'timeUsedS', extract(epoch from (s.submitted_at - s.started_at))::int,
          'score', (select sum(points) from screening.attempt_items i where i.attempt_id = a.id and i.section_code = s.section_code),
          'maxScore', (select sum(max_points) from screening.attempt_items i where i.attempt_id = a.id and i.section_code = s.section_code)
        ) order by s.ord)
        from screening.attempt_sections s join screening.sections sec on sec.code = s.section_code where s.attempt_id = a.id),
      'written', (select jsonb_agg(jsonb_build_object('prompt', i.display->>'prompt', 'answer', i.response #>> '{}') order by i.pos)
        from screening.attempt_items i where i.attempt_id = a.id and i.kind = 'free')
    ) as row
    from screening.attempts a
    where p_include_all or (a.status not in ('in_progress', 'voided') and a.pct >= cfg.pass_pct)
  ) x;
  return jsonb_build_object('passPct', cfg.pass_pct, 'candidates', out);
end $$;

-- ---------------------------------------------------------------- privileges

revoke all on function site.check_gate(text) from public, anon, authenticated;
revoke all on function screening.check_gate(text) from public, anon, authenticated;
revoke all on function screening.pick_questions(text) from public, anon, authenticated;
revoke all on function screening.render_question(screening.questions) from public, anon, authenticated;
revoke all on function screening.issue_items(uuid) from public, anon, authenticated;
revoke all on function site.erase_candidate(text, uuid[]) from public, anon, authenticated;
revoke all on function site.purge_expired() from public, anon, authenticated;

revoke all on function public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text, text) from public, anon, authenticated;
revoke all on function public.js_admin_preview(int) from public, anon, authenticated;
revoke all on function public.site_admin_resume_purge_done(text[]) from public, anon, authenticated;

grant execute on function public.site_submit_application(text, text, text, text, text, text, text, text, text, boolean, text, text, text) to anon;
grant execute on function public.js_admin_preview(int) to authenticated;
grant execute on function public.site_admin_resume_purge_done(text[]) to authenticated;
grant execute on function public.js_admin_delete(uuid) to authenticated;
grant execute on function public.site_admin_delete_application(uuid) to authenticated;
grant execute on function public.site_admin_data() to authenticated;
grant execute on function public.js_admin_list(boolean) to authenticated;
grant execute on function public.site_application_status(text, text, text) to anon;
