// End-to-end checks against the LIVE site + Supabase project. Turnstile can't be solved by a script,
// so attempts are started by calling the gated js_start RPC directly (gate secret from .secrets/);
// everything else goes through the deployed Worker. Answers are derived from the question bank.
// Usage (from apps/job-screening-test): node scripts/live-e2e.mjs   — deletes its test rows at the end.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { invoices } from "../bank/invoices.mjs";
import { questions } from "../bank/questions.mjs";

const SITE = "https://job-screening-test.cognaitive.in";
const SUPA = "https://hrfecrushatspxxucwxb.supabase.co";
const KEY = "sb_publishable_8V7c5lbgSgB-iozXo8gp_g_mio29eqc";
const GATE = readFileSync(new URL("../.secrets/gate-secret", import.meta.url), "utf8").trim();
const TEST_EMAILS = ["test+screening@cognaitive.in", "test-screening-late@cognaitive.in", "test-screening-void@cognaitive.in"];
let failures = 0;

const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  — ${extra}` : ""}`);
  if (!ok) failures++;
};

function sql(q) {
  const out = execFileSync("supabase-cog", ["db", "query", "--linked", "--output-format", "json", q], {
    cwd: new URL("../../..", import.meta.url).pathname, stdio: ["ignore", "pipe", "pipe"],
  }).toString();
  const i = out.indexOf("[") >= 0 && (out.indexOf("{") < 0 || out.indexOf("[") < out.indexOf("{")) ? out.indexOf("[") : out.indexOf("{");
  const parsed = JSON.parse(out.slice(i, out.lastIndexOf(out[i] === "[" ? "]" : "}") + 1));
  if (parsed && parsed._tag === "Error") throw new Error(parsed.error?.message || "query failed");
  return parsed;
}
const rows = (r) => (Array.isArray(r) ? r : r.rows || r.result || []);

async function site(path, { method = "GET", token, body, origin = SITE } = {}) {
  const headers = { "Content-Type": "application/json", Origin: origin };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(SITE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
}

async function rest(path, { method = "POST", body, headers = {} } = {}) {
  const res = await fetch(`${SUPA}/rest/v1${path}`, {
    method, headers: { apikey: KEY, "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const startRpc = (email, phone) => rest("/rpc/js_start", { body: {
  p_gate: GATE, p_name: "Test Candidate (automated)", p_email: email, p_phone: phone,
  p_linkedin: "https://www.linkedin.com/in/test-candidate-automated", p_consent: true, p_ip_hash: "live-e2e", p_user_agent: "live-e2e",
} });

// ---------------------------------------------------------------- perfect answers from the bank

const paise = (r) => Math.round(r * 100);
const money = (p) => (p / 100).toFixed(2);
function invoiceTruths(inv) {
  const t = { inv_no: inv.invoiceNo, inv_date: inv.date, seller_gstin: inv.seller.gstin, buyer_name: inv.buyer.name };
  let taxable = 0;
  inv.lines.forEach((l, i) => {
    const amt = paise(l.qty * l.rate);
    taxable += amt;
    Object.assign(t, { [`l${i + 1}_qty`]: String(l.qty), [`l${i + 1}_rate`]: l.rate.toFixed(2), [`l${i + 1}_amount`]: money(amt) });
  });
  t.taxable = money(taxable);
  let tax = 0;
  if (inv.tax.type === "intra") { const h = Math.round((taxable * inv.tax.rate) / 200); t.cgst = t.sgst = money(h); tax = 2 * h; }
  else { tax = Math.round((taxable * inv.tax.rate) / 100); t.igst = money(tax); }
  t.total = money(taxable + tax);
  return t;
}

function numericAnswer(prompt) {
  for (const q of questions.filter((x) => x.kind === "numeric_gen")) {
    const names = [];
    const re = new RegExp(`^${q.prompt.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, (_, n) => { names.push(n); return "([0-9.]+)"; })}$`);
    const m = prompt.match(re);
    if (!m) continue;
    const v = Object.fromEntries(names.map((n, i) => [n, Number(m[i + 1])]));
    const T = paise(v.taxable || 0), r = v.rate;
    switch (q.answer.gen) {
      case "line_amount": return money(v.qty * paise(v.rate));
      case "gst_intra_total": return money(T + 2 * Math.round((T * r) / 200));
      case "igst_total": return money(T + Math.round((T * r) / 100));
      case "discount_taxable": return money(Math.round((v.qty * paise(v.rate) * (1000 - v.disc * 10)) / 1000));
      case "igst_amount": return money(Math.round((T * r) / 100));
      case "reverse_gst": return money(Math.round(paise(v.gross) / (1 + r / 100)));
      case "cgst_amount": return money(Math.round((T * r) / 200));
    }
  }
  throw new Error(`no numeric template for: ${prompt}`);
}

function perfect(items) {
  const answers = {};
  for (const it of items) {
    if (it.kind === "mcq") {
      const q = questions.find((x) => x.kind === "mcq" && x.prompt === it.prompt);
      answers[it.pos] = it.options.indexOf(q.payload.options[q.answer.correct]);
    } else if (it.kind === "short") {
      answers[it.pos] = questions.find((x) => x.kind === "short" && x.payload.code === it.code).answer.accepted[0];
    } else if (it.kind === "numeric") {
      answers[it.pos] = numericAnswer(it.prompt);
    } else if (it.kind === "free") {
      answers[it.pos] = "Automated live test answer (synthetic).";
    } else if (it.kind === "verify") {
      const inv = invoices.find((x) => it.image.endsWith(`/${x.id}.svg`));
      const truths = invoiceTruths(inv);
      answers[it.pos] = Object.fromEntries(it.fields.filter((f) => f.value !== truths[f.key]).map((f) => [f.key, truths[f.key]]));
    }
  }
  return answers;
}

// ---------------------------------------------------------------- checks

try {
  sql(`delete from screening.attempts where email in (${TEST_EMAILS.map((e) => `'${e}'`).join(",")})`);

  const home = await fetch(SITE + "/");
  const homeHtml = await home.text();
  const csp = home.headers.get("content-security-policy") || "";
  check("live page served with CSP, HSTS, X-Frame-Options", home.status === 200 && csp.includes("frame-ancestors 'none'") &&
    !!home.headers.get("strict-transport-security") && home.headers.get("x-frame-options") === "DENY");
  check("disclaimer states leaving the tab voids the test", /VOIDS your attempt/i.test(homeHtml) && /voids/i.test(homeHtml));
  check("/admin page served", (await fetch(SITE + "/admin")).status === 200);
  const cfg = await site("/api/config");
  check("config exposes only public values", cfg.status === 200 && Object.keys(cfg.data).sort().join() === "supabaseKey,supabaseUrl,turnstileSiteKey");

  const noApp = await site("/api/start", { method: "POST", body: { email: "nobody-e2e@cognaitive.in", consent: true, turnstileToken: "fake-token" } });
  check("start without application token is refused", noApp.status === 403 && noApp.data?.error === "no_application", JSON.stringify(noApp.data));
  const fakeTs = await site("/api/start", { method: "POST", body: { email: "nobody-e2e@cognaitive.in", appToken: "a".repeat(64), consent: true, turnstileToken: "fake-token" } });
  check("start with an invalid Turnstile token is refused", fakeTs.status === 403 && fakeTs.data?.error === "turnstile_failed", JSON.stringify(fakeTs.data));
  const badOrigin = await site("/api/start", { method: "POST", origin: "https://evil.example", body: {} });
  check("cross-origin start refused", badOrigin.status === 403);

  // Perfect run
  const s1 = await startRpc(TEST_EMAILS[0], "+91 9000000099");
  check("attempt started (gated RPC)", s1.status === 200 && /^[0-9a-f]{64}$/.test(s1.data?.token || ""), s1.status === 200 ? "token issued" : JSON.stringify(s1.data));
  const t1 = s1.data.token;
  let n = 0;
  for (;;) {
    const cur = await site("/api/section", { token: t1 });
    if (cur.status !== 200) { check("load section", false, JSON.stringify(cur.data)); break; }
    if (cur.data.done) break;
    n++;
    const leak = JSON.stringify(cur.data).match(/"(correct|accepted|answer|truth|truths|errors)"/);
    check(`${cur.data.section.code}: no answer keys sent to browser`, !leak, leak?.[0] || "");
    const sub = await site("/api/submit", { method: "POST", token: t1, body: { section: cur.data.section.code, answers: perfect(cur.data.items), telemetry: { blur: 1, hidden: 1, paste: 0, copy: 0 } } });
    check(`${cur.data.section.code}: submitted via live Worker`, sub.status === 200 && sub.data.accepted === true, JSON.stringify(sub.data));
  }
  check("all 6 sections served", n === 6, String(n));
  const r1 = rows(sql(`select status, score, max_score, pct from screening.attempts where email = '${TEST_EMAILS[0]}'`))[0];
  check("scored 100% and submitted", r1 && r1.status === "submitted" && Number(r1.pct) === 100, JSON.stringify(r1));
  const written = rows(sql(`select i.display->>'prompt' as prompt from screening.attempt_items i
    join screening.attempts a on a.id = i.attempt_id where a.email = '${TEST_EMAILS[0]}' and i.kind = 'free'`));
  check("written section: 2 AI rules/guardrails questions + prompt-writing scenario", written.length === 3 &&
    written.filter((w) => /rule|guardrail|leak|fine.?tun|labelled examples/i.test(w.prompt)).length >= 2 &&
    written.some((w) => /Prompt-writing scenario/.test(w.prompt)), JSON.stringify(written.map((w) => w.prompt.slice(0, 40))));

  // One attempt per email / phone
  const d1 = await startRpc(TEST_EMAILS[0], "+91 9000000098");
  check("same email refused", d1.data?.message === "already_attempted", JSON.stringify(d1.data));
  const d2 = await startRpc("test-screening-other@cognaitive.in", "+91 90000 00099");
  check("same phone refused", d2.data?.message === "already_attempted", JSON.stringify(d2.data));
  const d3 = await startRpc("test+screening-alias@cognaitive.in", "+91 9000000097");
  check("plus-alias of same mailbox refused", d3.data?.message === "already_attempted");

  // Late submission
  const s2 = await startRpc(TEST_EMAILS[1], "+91 9000000096");
  const t2 = s2.data.token;
  const cur2 = await site("/api/section", { token: t2 });
  sql(`update screening.attempt_sections s set deadline_at = now() - interval '1 minute' from screening.attempts a
       where a.id = s.attempt_id and a.email = '${TEST_EMAILS[1]}' and s.section_code = '${cur2.data.section.code}'`);
  const late = await site("/api/submit", { method: "POST", token: t2, body: { section: cur2.data.section.code, answers: perfect(cur2.data.items), telemetry: {} } });
  check("late submission rejected", late.data?.accepted === false && late.data?.reason === "late", JSON.stringify(late.data));
  const pts = rows(sql(`select coalesce(sum(i.points), 0) as p from screening.attempt_items i join screening.attempts a on a.id = i.attempt_id where a.email = '${TEST_EMAILS[1]}'`))[0];
  check("late answers not scored", Number(pts.p) === 0, JSON.stringify(pts));
  const cur3 = await site("/api/section", { token: t2 });
  const bogus = await site("/api/submit", { method: "POST", token: t2, body: { section: cur3.data.section.code, answers: { 99: 0 }, telemetry: {} } });
  check("answer to an un-issued question rejected", bogus.status === 400, JSON.stringify(bogus.data));

  const sVoid = await startRpc(TEST_EMAILS[2], "+91 9000000095");
  const tVoid = sVoid.data.token;
  const preVoid = await site("/api/void", { method: "POST", token: tVoid, body: { reason: "visibility_hidden" } });
  check("void before section start ignored", preVoid.data?.ignored === true, JSON.stringify(preVoid.data));
  const opened = await site("/api/section", { token: tVoid });
  check("section opens after ignored void", opened.status === 200 && !!opened.data?.section, JSON.stringify(opened.data?.section));
  const doVoid = await site("/api/void", { method: "POST", token: tVoid, body: { reason: "window_blur" } });
  check("void after start recorded on live Worker", doVoid.status === 200 && doVoid.data?.voided === true, JSON.stringify(doVoid.data));
  const voidedCur = await site("/api/section", { token: tVoid });
  check("live section reports voided", voidedCur.data?.voided === true, JSON.stringify(voidedCur.data));
  const voidSub = await site("/api/submit", { method: "POST", token: tVoid, body: { section: opened.data.section.code, answers: {}, telemetry: {} } });
  check("live submit after void refused", voidSub.status === 409 && voidSub.data?.error === "attempt_voided", JSON.stringify(voidSub.data));
  const voidRow = rows(sql(`select status, void_reason from screening.attempts where email = '${TEST_EMAILS[2]}'`))[0];
  check("live attempt voided in database", voidRow && voidRow.status === "voided" && voidRow.void_reason === "window_blur", JSON.stringify(voidRow));

  // Direct PostgREST with the publishable key
  const tbl = await rest("/attempts?select=*", { method: "GET" });
  check("anon: no table access in public", tbl.status >= 400, String(tbl.status));
  const prof = await rest("/questions?select=*", { method: "GET", headers: { "Accept-Profile": "screening" } });
  check("anon: screening schema not exposed (answer keys)", prof.status >= 400, String(prof.status));
  const prof2 = await rest("/attempts?select=*", { method: "GET", headers: { "Accept-Profile": "screening" } });
  check("anon: screening.attempts not exposed", prof2.status >= 400, String(prof2.status));
  const ng = await rest("/rpc/js_current", { body: { p_gate: "x".repeat(64), p_token: t2 } });
  check("anon: candidate RPC without gate secret forbidden", ng.data?.message === "forbidden", JSON.stringify(ng.data));
  for (const fn of ["js_admin_list", "js_admin_detail", "js_admin_delete"]) {
    const r = await rest(`/rpc/${fn}`, { body: fn === "js_admin_list" ? { p_include_all: true } : { p_attempt: "00000000-0000-0000-0000-000000000000" } });
    check(`anon: ${fn} denied`, r.status === 401 || r.status === 403, `${r.status} ${r.data?.message}`);
  }

  // Signed-in non-admin (simulated JWT claims on the live DB, transaction-local)
  let nonAdmin;
  try {
    sql(`with c as materialized (select set_config('request.jwt.claims', '{"sub":"11111111-2222-3333-4444-555555555555","role":"authenticated"}', true))
      select public.js_admin_list(true) from c`);
    nonAdmin = "returned data";
  } catch (e) {
    nonAdmin = `${e.stdout || ""} ${e.message}`;
  }
  check("signed-in non-admin blocked by admin RPC", nonAdmin !== "returned data" && /not_admin|42501|permission denied|error/i.test(nonAdmin), String(nonAdmin).replace(/\s+/g, " ").slice(0, 120));

  // Admin preview: refused without a valid admin JWT; as an admin (simulated claims, rolled back) it
  // returns the sections without keys and creates no attempt.
  const pvNone = await site("/api/preview?ord=1");
  check("preview without admin session refused", pvNone.status === 401 && pvNone.data?.error === "admin_required", JSON.stringify(pvNone.data));
  const pvForged = await site("/api/preview?ord=1", { token: "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYXV0aGVudGljYXRlZCJ9.forged-signature" });
  check("preview with forged JWT refused", pvForged.status === 401, `${pvForged.status} ${pvForged.data?.error}`);
  const pvAnon = await rest("/rpc/js_admin_preview", { body: { p_ord: 1 } });
  check("anon: js_admin_preview denied", pvAnon.status === 401 || pvAnon.status === 403, `${pvAnon.status} ${pvAnon.data?.message}`);
  const before = Number(rows(sql("select count(*) as c from screening.attempts"))[0].c);
  const pvAdmin = rows(sql(`with c as materialized (
      select set_config('request.jwt.claims', json_build_object('sub', (select u.id from auth.users u join screening.admins a on a.email = lower(u.email)
        where u.email_confirmed_at is not null limit 1), 'role', 'authenticated')::text, true))
    select public.js_admin_preview(o)::text as p from c, generate_series(1, 6) o`));
  const pvLeak = pvAdmin.some((r) => /"(correct|accepted|answer|truth|truths|errors)"/.test(r.p));
  check("admin preview: 6 sections, no answer keys", pvAdmin.length === 6 && !pvLeak, `${pvAdmin.length} sections, leak=${pvLeak}`);
  check("admin preview creates no attempt", Number(rows(sql("select count(*) as c from screening.attempts"))[0].c) === before);
} finally {
  sql(`delete from screening.attempts where email in (${TEST_EMAILS.map((e) => `'${e}'`).join(",")})`);
  const left = rows(sql(`select count(*) as c from screening.attempts where email in (${TEST_EMAILS.map((e) => `'${e}'`).join(",")})`))[0];
  check("test attempts deleted", Number(left.c) === 0, JSON.stringify(left));
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll live checks passed");
process.exit(failures ? 1 : 0);
