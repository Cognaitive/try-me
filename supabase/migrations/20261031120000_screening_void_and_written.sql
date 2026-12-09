-- Void an in-progress attempt when the candidate leaves the tab/screen (reported by the
-- Worker; the database is the source of truth). Replace intern written prompts with
-- AI-rules / data-leak guardrail questions.

alter table screening.attempts drop constraint if exists attempts_status_check;
alter table screening.attempts add constraint attempts_status_check
  check (status in ('in_progress', 'submitted', 'expired', 'voided'));

alter table screening.attempts
  add column if not exists void_reason text
    check (void_reason is null or void_reason in ('visibility_hidden', 'window_blur', 'pagehide')),
  add column if not exists voided_at timestamptz;

update screening.sections
   set instructions =
     'These two questions are about working with AI on real client data: setting rules when a model needs correcting, and putting guardrails around data. Answer briefly and specifically in your own words (a few sentences each). They are read by the hiring team and are not auto-scored.'
 where code = 'written';

insert into screening.questions (id, section_code, slot, kind, points, prompt, payload, answer) values
  ('w.finetune.rules', 'written', 'w1', 'free', 0,
   'An AI extractor keeps making the same kind of mistake on invoices (for example dates or GSTIN). In a few sentences, how would you handle that — when would you add a rule, when would you collect more labelled examples, and when would you keep a human check? Give one example of a rule you would set for the AI.',
   '{"maxLen":1500}'::jsonb, '{}'::jsonb),
  ('w.guardrails.leak', 'written', 'w2', 'free', 0,
   'Client invoices include names, GSTINs and amounts. In a few sentences, how would you set guardrails so an AI tool cannot leak that data? Mention what the AI must not do, where files should live, and what you would do if a teammate wanted to paste a real invoice into a public chatbot.',
   '{"maxLen":1500}'::jsonb, '{}'::jsonb)
on conflict (id) do update
  set section_code = excluded.section_code, slot = excluded.slot, kind = excluded.kind,
      points = excluded.points, prompt = excluded.prompt, payload = excluded.payload,
      answer = excluded.answer, active = true;

update screening.questions
   set active = false
 where id in ('w.error.found', 'w.plan.500', 'w.proud', 'w.why');

create or replace function public.js_current(p_gate text, p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a screening.attempts; s screening.attempt_sections; sec screening.sections; items jsonb; n int;
begin
  perform screening.check_gate(p_gate);
  a := screening.attempt_for_token(p_token);
  if a.status = 'voided' then
    return jsonb_build_object('done', true, 'voided', true, 'voidReason', a.void_reason);
  end if;
  s := screening.current_section(a);
  if s.section_code is null then
    return jsonb_build_object('done', true, 'voided', false);
  end if;
  if s.started_at is null then
    update screening.attempt_sections
       set started_at = now(),
           deadline_at = least(now() + make_interval(secs => (select time_limit_s from screening.sections where code = s.section_code)), a.deadline_at)
     where attempt_id = a.id and section_code = s.section_code
     returning * into s;
  end if;
  select * into sec from screening.sections where code = s.section_code;
  select count(*) into n from screening.sections;
  select jsonb_agg(display || jsonb_build_object('pos', pos) order by pos) into items
    from screening.attempt_items where attempt_id = a.id and section_code = s.section_code;
  return jsonb_build_object(
    'done', false,
    'section', jsonb_build_object('code', sec.code, 'ord', sec.ord, 'total', n, 'title', sec.title,
      'instructions', sec.instructions, 'context', sec.context, 'timeLimitS', sec.time_limit_s,
      'deadlineAt', s.deadline_at, 'serverNow', now()),
    'items', coalesce(items, '[]'));
end $$;

create or replace function public.js_submit(p_gate text, p_token text, p_section text, p_answers jsonb, p_telemetry jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  a screening.attempts; s screening.attempt_sections; it screening.attempt_items;
  k text; tel jsonb; tot jsonb; nxt screening.attempt_sections;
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
  return jsonb_build_object('accepted', true, 'done', nxt.section_code is null);
end $$;

-- Client reports a leave-page event; this function is what actually voids the attempt.
-- Client-only checks are not sufficient (JS can be disabled or edited).
create or replace function public.js_void(p_gate text, p_token text, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  a screening.attempts;
  reason text;
  started boolean;
  tel_key text;
begin
  perform screening.check_gate(p_gate);
  a := screening.attempt_for_token(p_token);
  reason := case p_reason
    when 'visibility_hidden' then 'visibility_hidden'
    when 'window_blur' then 'window_blur'
    when 'pagehide' then 'pagehide'
    else null end;
  if reason is null then raise exception 'invalid_input' using errcode = '22023'; end if;

  if a.status = 'voided' then
    return jsonb_build_object('voided', true, 'ignored', false, 'reason', a.void_reason);
  end if;
  if a.status <> 'in_progress' then
    return jsonb_build_object('voided', false, 'ignored', true, 'reason', 'already_closed');
  end if;

  -- Do not void on the disclaimer / start form: a section must have actually begun.
  select exists (
    select 1 from screening.attempt_sections
     where attempt_id = a.id and started_at is not null
  ) into started;
  if not started then
    return jsonb_build_object('voided', false, 'ignored', true, 'reason', 'not_started');
  end if;

  tel_key := case when reason = 'window_blur' then 'blur' else 'hidden' end;
  update screening.attempts
     set telemetry = telemetry || jsonb_build_object(
           tel_key, coalesce((telemetry->>tel_key)::int, 0) + 1,
           'void', 1)
   where id = a.id;
  perform screening.finalize(a.id, 'voided');
  update screening.attempts
     set void_reason = reason, voided_at = now()
   where id = a.id;

  return jsonb_build_object('voided', true, 'ignored', false, 'reason', reason);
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

revoke all on function public.js_void(text, text, text) from public, anon, authenticated;
grant execute on function public.js_void(text, text, text) to anon;
grant execute on function public.js_current(text, text) to anon;
grant execute on function public.js_submit(text, text, text, jsonb, jsonb) to anon;
grant execute on function public.js_admin_list(boolean) to authenticated;
