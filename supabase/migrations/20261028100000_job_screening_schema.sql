-- Job screening test (Data Engineering Intern) — see apps/job-screening-test/README.md.
-- Everything lives in the private `screening` schema (not exposed by the Data API).
-- The only entry points are the public.js_* SECURITY DEFINER functions at the bottom:
--   * candidate functions (anon) require the Worker's gate secret, so they cannot be called
--     directly with the publishable key;
--   * admin functions (authenticated) require a confirmed email on the admin allow-list.

create schema if not exists screening;
revoke all on schema screening from public;
revoke all on schema screening from anon, authenticated;

-- ---------------------------------------------------------------- tables

create table screening.config (
  id boolean primary key default true check (id),
  pass_pct numeric(5,2) not null default 70 check (pass_pct between 0 and 100),
  is_open boolean not null default true,
  gate_hash text not null,
  grace_seconds int not null default 20,
  max_starts_per_ip_day int not null default 20,
  retention_months int not null default 12
);

create table screening.admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create table screening.sections (
  code text primary key,
  ord int not null unique,
  title text not null,
  instructions text not null,
  context text,
  time_limit_s int not null check (time_limit_s between 30 and 3600),
  auto_scored boolean not null
);

create table screening.questions (
  id text primary key,
  section_code text not null references screening.sections(code),
  slot text not null,
  kind text not null check (kind in ('mcq', 'short', 'numeric_gen', 'free', 'verify')),
  points numeric not null default 1,
  prompt text not null,
  payload jsonb not null default '{}',
  answer jsonb not null default '{}',
  active boolean not null default true
);

create table screening.attempts (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  name text not null,
  email text not null,
  email_norm text not null unique,
  phone text not null,
  phone_norm text not null unique,
  linkedin text not null,
  consent_at timestamptz not null,
  ip_hash text,
  user_agent text,
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  finished_at timestamptz,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'expired')),
  score numeric,
  max_score numeric,
  pct numeric(5,2),
  telemetry jsonb not null default '{}',
  review_status text not null default 'new' check (review_status in ('new', 'shortlisted', 'rejected')),
  review_notes text,
  reviewed_at timestamptz
);
create index attempts_ip_started_idx on screening.attempts (ip_hash, started_at);

create table screening.attempt_sections (
  attempt_id uuid not null references screening.attempts(id) on delete cascade,
  section_code text not null references screening.sections(code),
  ord int not null,
  started_at timestamptz,
  deadline_at timestamptz,
  submitted_at timestamptz,
  late boolean not null default false,
  telemetry jsonb not null default '{}',
  primary key (attempt_id, section_code)
);

create table screening.attempt_items (
  attempt_id uuid not null references screening.attempts(id) on delete cascade,
  section_code text not null references screening.sections(code),
  pos int not null,
  question_id text not null references screening.questions(id),
  kind text not null,
  display jsonb not null,
  key jsonb not null,
  max_points numeric not null,
  auto_scored boolean not null,
  response jsonb,
  points numeric,
  primary key (attempt_id, section_code, pos)
);

do $$
declare t text;
begin
  foreach t in array array['config', 'admins', 'sections', 'questions', 'attempts', 'attempt_sections', 'attempt_items'] loop
    execute format('alter table screening.%I enable row level security', t);
    execute format('revoke all on screening.%I from public, anon, authenticated', t);
  end loop;
end $$;

insert into screening.config (id, gate_hash) values (true, 'e05cee8c2321435a7ad15685a532506e27fda55893888e6de063be69a4b98e91')
  on conflict (id) do update set gate_hash = excluded.gate_hash;
insert into screening.admins (email) values ('parthsagar@cognaitive.in') on conflict do nothing;

-- ---------------------------------------------------------------- helpers

create or replace function screening.sha256_hex(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex')
$$;

create or replace function screening.check_gate(p_gate text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_gate is null or length(p_gate) < 32
     or screening.sha256_hex(p_gate) is distinct from (select gate_hash from screening.config) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function screening.norm_email(p text) returns text
language sql immutable set search_path = '' as $$
  select case when split_part(l, '@', 2) in ('gmail.com', 'googlemail.com')
           then replace(split_part(split_part(l, '@', 1), '+', 1), '.', '') || '@gmail.com'
           else split_part(split_part(l, '@', 1), '+', 1) || '@' || split_part(l, '@', 2) end
  from (select lower(btrim(p)) as l) s
$$;

create or replace function screening.norm_phone(p text) returns text
language sql immutable set search_path = '' as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10)
$$;

-- Lenient comparison for typed answers: ignores case, spaces, commas, ₹/Rs, quotes, trailing ';',
-- treats '-', '.' and '/' alike in text (dates, invoice numbers) and compares numbers numerically.
create or replace function screening.answer_matches(p_given text, p_truth text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  g text := regexp_replace(lower(coalesce(p_given, '')), '[[:space:],₹;''"`]', '', 'g');
  t text := regexp_replace(lower(coalesce(p_truth, '')), '[[:space:],₹;''"`]', '', 'g');
begin
  g := regexp_replace(g, '^rs\.?(\d)', '\1');
  t := regexp_replace(t, '^rs\.?(\d)', '\1');
  if g = '' then return false; end if;
  if g ~ '^-?\d+(\.\d+)?$' and t ~ '^-?\d+(\.\d+)?$' then
    return g::numeric = t::numeric;
  end if;
  return translate(g, '-.', '//') = translate(t, '-.', '//');
end $$;

create or replace function screening.parse_number(p text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare s text := regexp_replace(lower(coalesce(p, '')), '[[:space:],₹]', '', 'g');
begin
  s := regexp_replace(s, '^rs\.?', '');
  if s ~ '^-?\d+(\.\d+)?$' then return s::numeric; end if;
  return null;
end $$;

create or replace function screening.rand_int(lo int, hi int) returns int
language sql volatile set search_path = '' as $$
  select lo + floor(random() * (hi - lo + 1))::int
$$;

create or replace function screening.money(n numeric) returns text
language sql immutable set search_path = '' as $$
  select to_char(n, 'FM999999999990.00')
$$;

-- Generates per-attempt numbers for numeric questions. Returns {vars, answer}.
create or replace function screening.gen_numeric(p_gen text) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  qty int := screening.rand_int(12, 480);
  rate numeric := screening.rand_int(45, 2400) + (case when random() < 0.5 then 0.5 else 0 end);
  taxable numeric := round((screening.rand_int(500000, 9500000))::numeric / 100, 2);
  r numeric := (array[5, 12, 18])[screening.rand_int(1, 3)];
  disc numeric := (array[5, 10, 12.5, 15])[screening.rand_int(1, 4)];
  half numeric;
  ans numeric;
  vars jsonb;
begin
  case p_gen
    when 'line_amount' then
      ans := qty * rate;
      vars := jsonb_build_object('qty', qty, 'rate', screening.money(rate));
    when 'gst_intra_total' then
      half := round(taxable * r / 200, 2);
      ans := taxable + 2 * half;
      vars := jsonb_build_object('taxable', screening.money(taxable), 'rate', r, 'half', trim_scale(r / 2));
    when 'igst_total' then
      ans := taxable + round(taxable * r / 100, 2);
      vars := jsonb_build_object('taxable', screening.money(taxable), 'rate', r);
    when 'discount_taxable' then
      ans := round(qty * rate * (1 - disc / 100), 2);
      vars := jsonb_build_object('qty', qty, 'rate', screening.money(rate), 'disc', trim_scale(disc));
    when 'igst_amount' then
      ans := round(taxable * r / 100, 2);
      vars := jsonb_build_object('taxable', screening.money(taxable), 'rate', r);
    when 'reverse_gst' then
      ans := taxable;
      vars := jsonb_build_object('gross', screening.money(taxable + round(taxable * r / 100, 2)), 'rate', r);
    when 'cgst_amount' then
      ans := round(taxable * r / 200, 2);
      vars := jsonb_build_object('taxable', screening.money(taxable), 'rate', r);
    else
      raise exception 'unknown generator %', p_gen;
  end case;
  return jsonb_build_object('vars', vars, 'answer', ans);
end $$;

create or replace function screening.fill_template(p_tpl text, p_vars jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare k text; v text; out text := p_tpl;
begin
  for k, v in select key, value #>> '{}' from jsonb_each(p_vars) loop
    out := replace(out, '{' || k || '}', v);
  end loop;
  return out;
end $$;

-- Picks one random variant per slot for every section and stores what the candidate will see
-- (display) separately from the per-attempt answer key (key).
create or replace function screening.issue_items(p_attempt uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  s record; q record; pos int; disp jsonb; k jsonb; maxp numeric;
  perm int[]; opts jsonb; gen jsonb; err_keys text[]; f jsonb; fields jsonb; truths jsonb; errs jsonb;
begin
  for s in select * from screening.sections order by ord loop
    insert into screening.attempt_sections (attempt_id, section_code, ord) values (p_attempt, s.code, s.ord);
    pos := 0;
    for q in
      select distinct on (slot) *
      from (select *, random() as r from screening.questions where section_code = s.code and active) x
      order by slot, r
    loop
      maxp := q.points;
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
      insert into screening.attempt_items (attempt_id, section_code, pos, question_id, kind, display, key, max_points, auto_scored)
        values (p_attempt, s.code, pos, q.id, disp->>'kind', disp, k, case when s.auto_scored then maxp else 0 end, s.auto_scored);
      pos := pos + 1;
    end loop;
  end loop;
end $$;

-- Grades one response against the per-attempt key. Raises on malformed input.
create or replace function screening.grade_item(p_item screening.attempt_items, p_resp jsonb) returns numeric
language plpgsql immutable set search_path = '' as $$
declare
  n int; v text; pts numeric := 0; k text; given text; acc jsonb;
begin
  if p_resp is null or p_resp = 'null'::jsonb then return 0; end if;
  case p_item.kind
    when 'mcq' then
      if jsonb_typeof(p_resp) <> 'number' then raise exception 'invalid_answer' using errcode = '22023'; end if;
      n := (p_resp #>> '{}')::int;
      if n < 0 or n >= jsonb_array_length(p_item.display->'options') then raise exception 'invalid_answer' using errcode = '22023'; end if;
      return case when n = (p_item.key->>'correct')::int then p_item.max_points else 0 end;
    when 'short' then
      if jsonb_typeof(p_resp) <> 'string' or length(p_resp #>> '{}') > 200 then raise exception 'invalid_answer' using errcode = '22023'; end if;
      v := p_resp #>> '{}';
      for acc in select * from jsonb_array_elements(p_item.key->'accepted') loop
        if screening.answer_matches(v, acc #>> '{}') then return p_item.max_points; end if;
      end loop;
      return 0;
    when 'numeric' then
      if jsonb_typeof(p_resp) <> 'string' or length(p_resp #>> '{}') > 40 then raise exception 'invalid_answer' using errcode = '22023'; end if;
      return case when abs(screening.parse_number(p_resp #>> '{}') - (p_item.key->>'answer')::numeric)
                       <= coalesce((p_item.key->>'tol')::numeric, 0.011)
                  then p_item.max_points else 0 end;
    when 'free' then
      if jsonb_typeof(p_resp) <> 'string' or length(p_resp #>> '{}') > coalesce((p_item.display->>'maxLen')::int, 1500) then
        raise exception 'invalid_answer' using errcode = '22023';
      end if;
      return 0;
    when 'verify' then
      if jsonb_typeof(p_resp) <> 'object' then raise exception 'invalid_answer' using errcode = '22023'; end if;
      for k, given in select key, value #>> '{}' from jsonb_each(p_resp) loop
        if not (p_item.key->'truths') ? k or jsonb_typeof(p_resp->k) <> 'string' or length(given) > 80 then
          raise exception 'invalid_answer' using errcode = '22023';
        end if;
        if (p_item.key->'errors') ? k then
          pts := pts + 1;
          if screening.answer_matches(given, p_item.key->'errors'->>k) then pts := pts + 1; end if;
        else
          pts := pts - 1;
        end if;
      end loop;
      return greatest(0, pts);
    else
      return 0;
  end case;
end $$;

create or replace function screening.finalize(p_attempt uuid, p_status text) returns void
language plpgsql volatile set search_path = '' as $$
declare sc numeric; mx numeric;
begin
  select coalesce(sum(points) filter (where auto_scored), 0), coalesce(sum(max_points) filter (where auto_scored), 0)
    into sc, mx from screening.attempt_items where attempt_id = p_attempt;
  update screening.attempts
     set status = p_status,
         finished_at = least(now(), deadline_at),
         score = sc, max_score = mx,
         pct = case when mx > 0 then round(100 * sc / mx, 2) else 0 end
   where id = p_attempt and status = 'in_progress';
end $$;

-- Returns the attempt's current section row, expiring sections whose time ran out.
-- Returns null when the attempt is finished.
create or replace function screening.current_section(p_attempt screening.attempts) returns screening.attempt_sections
language plpgsql volatile set search_path = '' as $$
declare s screening.attempt_sections; grace int := (select grace_seconds from screening.config);
begin
  if p_attempt.status <> 'in_progress' then return null; end if;
  if now() > p_attempt.deadline_at + make_interval(secs => grace) then
    update screening.attempt_sections set submitted_at = now(), late = true
     where attempt_id = p_attempt.id and submitted_at is null;
    perform screening.finalize(p_attempt.id, 'expired');
    return null;
  end if;
  loop
    select * into s from screening.attempt_sections
     where attempt_id = p_attempt.id and submitted_at is null order by ord limit 1;
    if not found then
      perform screening.finalize(p_attempt.id, 'submitted');
      return null;
    end if;
    if s.started_at is not null and now() > s.deadline_at + make_interval(secs => grace) then
      update screening.attempt_sections set submitted_at = now(), late = true
       where attempt_id = s.attempt_id and section_code = s.section_code;
      continue;
    end if;
    return s;
  end loop;
end $$;

create or replace function screening.attempt_for_token(p_token text) returns screening.attempts
language plpgsql volatile set search_path = '' as $$
declare a screening.attempts;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'invalid_token' using errcode = '28000'; end if;
  select * into a from screening.attempts where token_hash = screening.sha256_hex(p_token) for update;
  if not found then raise exception 'invalid_token' using errcode = '28000'; end if;
  return a;
end $$;

create or replace function screening.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join screening.admins a on a.email = lower(u.email)
     where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;

create or replace function screening.require_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not screening.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
end $$;

create or replace function screening.clean_telemetry(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, least(greatest((p->>k)::numeric, 0), 100000)::int), '{}')
  from unnest(array['blur', 'hidden', 'paste', 'copy']) k
  where jsonb_typeof(p) = 'object' and jsonb_typeof(p->k) = 'number'
$$;

-- ---------------------------------------------------------------- candidate RPCs (via Worker)

create or replace function public.js_start(
  p_gate text, p_name text, p_email text, p_phone text, p_linkedin text,
  p_consent boolean, p_ip_hash text, p_user_agent text
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  cfg screening.config;
  token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  total_s int;
  aid uuid;
begin
  perform screening.check_gate(p_gate);
  select * into cfg from screening.config;
  if not cfg.is_open then raise exception 'test_closed' using errcode = 'P0001'; end if;

  p_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  p_email := lower(btrim(coalesce(p_email, '')));
  p_linkedin := btrim(coalesce(p_linkedin, ''));
  if length(p_name) not between 2 and 100
     or length(p_email) > 254 or p_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
     or length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) not between 10 and 15 or length(p_phone) > 25
     or length(p_linkedin) > 200 or p_linkedin !~ '^https://([a-z]{2,3}\.)?linkedin\.com/in/[A-Za-z0-9_%-]{2,100}/?$'
     or p_consent is not true
     or length(coalesce(p_ip_hash, '')) > 128 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  if p_ip_hash is not null and (select count(*) from screening.attempts
       where ip_hash = p_ip_hash and started_at > now() - interval '1 day') >= cfg.max_starts_per_ip_day then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  if exists (select 1 from screening.attempts
              where email_norm = screening.norm_email(p_email) or phone_norm = screening.norm_phone(p_phone)) then
    raise exception 'already_attempted' using errcode = 'P0001';
  end if;

  select sum(time_limit_s) into total_s from screening.sections;
  begin
    insert into screening.attempts (token_hash, name, email, email_norm, phone, phone_norm, linkedin,
                                    consent_at, ip_hash, user_agent, deadline_at)
    values (screening.sha256_hex(token), p_name, p_email, screening.norm_email(p_email), p_phone,
            screening.norm_phone(p_phone), p_linkedin, now(), p_ip_hash, left(p_user_agent, 300),
            now() + make_interval(secs => total_s + 180))
    returning id into aid;
  exception when unique_violation then
    raise exception 'already_attempted' using errcode = 'P0001';
  end;
  perform screening.issue_items(aid);

  return jsonb_build_object('token', token);
end $$;

create or replace function public.js_current(p_gate text, p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a screening.attempts; s screening.attempt_sections; sec screening.sections; items jsonb; n int;
begin
  perform screening.check_gate(p_gate);
  a := screening.attempt_for_token(p_token);
  s := screening.current_section(a);
  if s.section_code is null then
    return jsonb_build_object('done', true);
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
  if a.status <> 'in_progress' then raise exception 'attempt_closed' using errcode = 'P0001'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 60000 then
    raise exception 'invalid_answer' using errcode = '22023';
  end if;

  s := screening.current_section(a);
  if s.section_code is null then
    return jsonb_build_object('accepted', false, 'reason', 'time_up', 'done', true);
  end if;
  if s.section_code <> p_section or s.started_at is null then
    -- The section the client is answering has already been closed (usually: time ran out).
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

-- ---------------------------------------------------------------- admin RPCs (dashboard)

create or replace function public.js_admin_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return jsonb_build_object('isAdmin', screening.is_admin(),
    'passPct', case when screening.is_admin() then (select pass_pct from screening.config) end);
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
      'timeTakenS', extract(epoch from (coalesce(a.finished_at, now()) - a.started_at))::int,
      'score', a.score, 'maxScore', a.max_score, 'pct', a.pct,
      'passed', a.status <> 'in_progress' and a.pct >= cfg.pass_pct,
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
    where p_include_all or (a.status <> 'in_progress' and a.pct >= cfg.pass_pct)
  ) x;
  return jsonb_build_object('passPct', cfg.pass_pct, 'candidates', out);
end $$;

create or replace function public.js_admin_detail(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform screening.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'section', i.section_code, 'pos', i.pos, 'questionId', i.question_id, 'kind', i.kind,
      'display', i.display, 'key', i.key, 'response', i.response, 'points', i.points, 'maxPoints', i.max_points)
      order by s.ord, i.pos), '[]')
    from screening.attempt_items i join screening.sections s on s.code = i.section_code
    where i.attempt_id = p_attempt);
end $$;

create or replace function public.js_admin_review(p_attempt uuid, p_status text, p_notes text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform screening.require_admin();
  if p_status not in ('new', 'shortlisted', 'rejected') or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update screening.attempts set review_status = p_status, review_notes = nullif(btrim(p_notes), ''), reviewed_at = now()
   where id = p_attempt;
end $$;

create or replace function public.js_admin_delete(p_attempt uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform screening.require_admin();
  delete from screening.attempts where id = p_attempt;
end $$;

-- ---------------------------------------------------------------- privileges

revoke all on all functions in schema screening from public, anon, authenticated;

revoke all on function public.js_start(text, text, text, text, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.js_current(text, text) from public, anon, authenticated;
revoke all on function public.js_submit(text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.js_admin_me() from public, anon, authenticated;
revoke all on function public.js_admin_list(boolean) from public, anon, authenticated;
revoke all on function public.js_admin_detail(uuid) from public, anon, authenticated;
revoke all on function public.js_admin_review(uuid, text, text) from public, anon, authenticated;
revoke all on function public.js_admin_delete(uuid) from public, anon, authenticated;

grant execute on function public.js_start(text, text, text, text, text, boolean, text, text) to anon;
grant execute on function public.js_current(text, text) to anon;
grant execute on function public.js_submit(text, text, text, jsonb, jsonb) to anon;
grant execute on function public.js_admin_me() to authenticated;
grant execute on function public.js_admin_list(boolean) to authenticated;
grant execute on function public.js_admin_detail(uuid) to authenticated;
grant execute on function public.js_admin_review(uuid, text, text) to authenticated;
grant execute on function public.js_admin_delete(uuid) to authenticated;
