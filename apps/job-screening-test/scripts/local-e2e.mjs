// End-to-end checks against `wrangler dev` + the local Docker database (see README "Local testing").
// Reads answer keys straight from the local DB to answer perfectly, then probes the security rules.
// Usage: node scripts/local-e2e.mjs
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const ORIGIN = process.env.ORIGIN || "http://localhost:8787";
const REST = process.env.REST || "http://127.0.0.1:3001";
const JWT_SECRET = process.env.JWT_SECRET || "local-test-jwt-secret-local-test-jwt-secret-0123456789";
let failures = 0;

const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  — ${extra}` : ""}`);
  if (!ok) failures++;
};
const sql = (q) => execFileSync("docker", ["exec", "-e", "PGPASSWORD=localpw", "jst-db", "psql", "-U", "postgres", "-h", "localhost", "-At", "-c", q]).toString().trim();

async function call(path, { method = "GET", token, body, origin = ORIGIN, retry429 = true } = {}) {
  const headers = { "Content-Type": "application/json", Origin: origin };
  if (token) headers.Authorization = `Bearer ${token}`;
  for (;;) {
    const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 429 && retry429) {
      console.log("      (rate limited, waiting 61s)");
      await new Promise((r) => setTimeout(r, 61000));
      continue;
    }
    return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
  }
}

const candidate = (tag) => ({
  name: `Test Candidate ${tag}`,
  email: `test-screening-${tag}@cognaitive.in`,
  phone: `+91 9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`,
  linkedin: `https://www.linkedin.com/in/test-candidate-${tag}`,
  consent: true,
  turnstileToken: "XXXX.DUMMY.TOKEN.XXXX",
});

function issueApp(c) {
  const tok = (randomUUID() + randomUUID()).replace(/-/g, "");
  const n = sql(`insert into site.job_applications (job_id, name, email, phone, linkedin, consent_at, tracking_hash)
    select id, '${c.name.replace(/'/g, "''")}', '${c.email}', '${c.phone}', '${c.linkedin}', now(), site.sha256_hex('${tok}')
    from site.job_postings limit 1 returning 1`).length;
  if (!n) throw new Error("no site.job_postings to bind a unique test login");
  return tok;
}

const startBody = (c, appToken) => ({
  email: c.email, appToken, linkedin: c.linkedin, consent: true, turnstileToken: c.turnstileToken,
});

function perfectAnswers(token, section) {
  const rows = JSON.parse(sql(`select coalesce(json_agg(json_build_object('pos', i.pos, 'kind', i.kind, 'key', i.key)), '[]')
    from screening.attempt_items i join screening.attempts a on a.id = i.attempt_id
    where a.token_hash = screening.sha256_hex('${token}') and i.section_code = '${section}'`));
  const answers = {};
  for (const r of rows) {
    if (r.kind === "mcq") answers[r.pos] = r.key.correct;
    else if (r.kind === "short") answers[r.pos] = ` ${r.key.accepted[0].toUpperCase()}; `;
    else if (r.kind === "numeric") answers[r.pos] = Number(r.key.answer).toLocaleString("en-IN", { minimumFractionDigits: 2 });
    else if (r.kind === "free") answers[r.pos] = "Synthetic free-text answer for testing.";
    else if (r.kind === "verify") answers[r.pos] = Object.fromEntries(Object.entries(r.key.errors).map(([k, v]) => [k, v.replace(/\.00$/, "")]));
  }
  return answers;
}

function jwt(sub, email) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ sub, email, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 600 });
  const sig = createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

async function rest(path, { method = "POST", body, bearer } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const res = await fetch(REST + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const tag = randomUUID().slice(0, 8);

const noApp = await call("/api/start", { method: "POST", body: { ...candidate(`${tag}open`), appToken: "" } });
check("start without application token refused", noApp.status === 403 && noApp.data?.error === "no_application", JSON.stringify(noApp.data));

// 1. Perfect run
const c1 = candidate(`${tag}a`);
const app1 = issueApp(c1);
const s1 = await call("/api/start", { method: "POST", body: startBody(c1, app1) });
check("start returns a token", s1.status === 200 && /^[0-9a-f]{64}$/.test(s1.data?.token), JSON.stringify(s1.data));
const t1 = s1.data.token;
check("CSP + HSTS + frame headers present", !!s1.headers.get("content-security-policy")?.includes("frame-ancestors 'none'") && !!s1.headers.get("strict-transport-security") && s1.headers.get("x-frame-options") === "DENY");

let sectionsSeen = 0;
for (;;) {
  const cur = await call("/api/section", { token: t1 });
  if (cur.data?.done) break;
  sectionsSeen++;
  const leaked = JSON.stringify(cur.data).match(/"(correct|accepted|answer|truth|truths|errors)"/);
  check(`section ${cur.data.section.code}: no answer keys in payload`, !leaked, leaked ? leaked[0] : "");
  const sub = await call("/api/submit", { method: "POST", token: t1, body: { section: cur.data.section.code, answers: perfectAnswers(t1, cur.data.section.code), telemetry: { blur: 1, hidden: 2, paste: 0, copy: 1 } } });
  check(`section ${cur.data.section.code}: submit accepted`, sub.status === 200 && sub.data.accepted === true, JSON.stringify(sub.data));
}
check("6 sections served", sectionsSeen === 6, String(sectionsSeen));
const r1 = sql(`select status || ' ' || score || '/' || max_score || ' ' || pct || ' ' || telemetry::text from screening.attempts where email = '${c1.email}'`);
check("perfect answers score 100%", / 100\.00 /.test(r1), r1);

// 2. One attempt per email / phone
const dupEmail = await call("/api/start", { method: "POST", body: startBody({ ...c1, phone: "+91 9000000001" }, app1) });
check("same email rejected", dupEmail.status === 409 && dupEmail.data.error === "already_attempted", JSON.stringify(dupEmail.data));
const cPhone = { ...candidate(`${tag}b`), phone: c1.phone };
const dupPhone = await call("/api/start", { method: "POST", body: startBody(cPhone, issueApp(cPhone)) });
check("same phone rejected", dupPhone.status === 409 && dupPhone.data.error === "already_attempted");
const cAlias = { ...candidate(`${tag}c`), email: c1.email.replace("@", "+other@") };
const plusAlias = await call("/api/start", { method: "POST", body: startBody(cAlias, issueApp(cAlias)) });
check("plus-alias of same mailbox rejected", plusAlias.status === 409);

// 3. Late submission rejected
const c2 = candidate(`${tag}d`);
const t2 = (await call("/api/start", { method: "POST", body: startBody(c2, issueApp(c2)) })).data.token;
const cur2 = await call("/api/section", { token: t2 });
sql(`update screening.attempt_sections s set deadline_at = now() - interval '1 minute' from screening.attempts a where a.id = s.attempt_id and a.email = '${c2.email}' and s.section_code = '${cur2.data.section.code}'`);
const late = await call("/api/submit", { method: "POST", token: t2, body: { section: cur2.data.section.code, answers: perfectAnswers(t2, cur2.data.section.code), telemetry: {} } });
check("late submission rejected (not counted)", late.status === 200 && late.data.accepted === false && late.data.reason === "late", JSON.stringify(late.data));
const pts = sql(`select coalesce(sum(points), 0) from screening.attempt_items i join screening.attempts a on a.id = i.attempt_id where a.email = '${c2.email}'`);
check("late section scored 0", Number(pts) === 0, pts);

// 4. Only issued questions accepted
const cur3 = await call("/api/section", { token: t2 });
const bogus = await call("/api/submit", { method: "POST", token: t2, body: { section: cur3.data.section.code, answers: { 99: 1 }, telemetry: {} } });
check("answer for un-issued question rejected", bogus.status === 400 && bogus.data.error === "invalid_answer", JSON.stringify(bogus.data));
const wrongSection = await call("/api/submit", { method: "POST", token: t2, body: { section: "written", answers: {}, telemetry: {} } });
check("submitting a section that is not current is refused", wrongSection.data?.accepted === false, JSON.stringify(wrongSection.data));

// 4b. Leaving the page voids the attempt on the server (not only in JS)
const cVoid = candidate(`${tag}void`);
const tVoid = (await call("/api/start", { method: "POST", body: startBody(cVoid, issueApp(cVoid)) })).data.token;
const pre = await call("/api/void", { method: "POST", token: tVoid, body: { reason: "visibility_hidden" } });
check("void before a section starts is ignored", pre.status === 200 && pre.data.ignored === true && pre.data.reason === "not_started", JSON.stringify(pre.data));
const stillOpen = await call("/api/section", { token: tVoid });
check("section still served after ignored void", stillOpen.status === 200 && stillOpen.data.section && !stillOpen.data.voided, JSON.stringify(stillOpen.data?.section));
const voided = await call("/api/void", { method: "POST", token: tVoid, body: { reason: "visibility_hidden" } });
check("void after section start is recorded", voided.status === 200 && voided.data.voided === true, JSON.stringify(voided.data));
const afterVoid = await call("/api/section", { token: tVoid });
check("section payload reports voided", afterVoid.status === 200 && afterVoid.data.voided === true, JSON.stringify(afterVoid.data));
const subVoid = await call("/api/submit", { method: "POST", token: tVoid, body: { section: stillOpen.data.section.code, answers: {}, telemetry: {} } });
check("submit after void is refused", subVoid.status === 409 && subVoid.data.error === "attempt_voided", JSON.stringify(subVoid.data));
const voidRow = sql(`select status || ' ' || coalesce(void_reason, '') from screening.attempts where email = '${cVoid.email}'`);
check("attempt status is voided with reason", voidRow === "voided visibility_hidden", voidRow);

// 5. Request hygiene
const badOrigin = await call("/api/start", { method: "POST", body: startBody(candidate(`${tag}e`), "f".repeat(64)), origin: "https://evil.example" });
check("cross-origin start blocked", badOrigin.status === 403);
const badToken = await call("/api/section", { token: "f".repeat(64) });
check("unknown token rejected", badToken.status === 401);
const big = await call("/api/submit", { method: "POST", token: t2, body: { section: "sql", answers: { 0: "x".repeat(70000) } } });
check("oversized body rejected", big.status === 413, String(big.status));

let limited = false;
for (let i = 0; i < 7 && !limited; i++) {
  limited = (await call("/api/start", { method: "POST", body: {}, retry429: false })).status === 429;
}
check("start endpoint rate-limited per IP", limited);

// 6. Direct database API with only the public key (anon)
const anonTable = await rest("/attempts?select=*", { method: "GET" });
check("anon cannot read tables (screening schema not exposed)", anonTable.status >= 400, String(anonTable.status));
const anonQ = await fetch(`${REST}/questions?select=*`, { headers: { "Accept-Profile": "screening" } });
check("anon cannot switch to screening schema", anonQ.status >= 400, String(anonQ.status));
const noGate = await rest("/rpc/js_current", { body: { p_gate: "x".repeat(64), p_token: t2 } });
check("candidate RPC without gate secret forbidden", noGate.status === 403 || noGate.data?.message === "forbidden", JSON.stringify(noGate.data));
const noGateStart = await rest("/rpc/js_start", { body: { p_gate: "", p_name: "A B", p_email: "x@y.zz", p_phone: "9999999999", p_linkedin: "https://linkedin.com/in/xx", p_consent: true, p_ip_hash: null, p_user_agent: "" } });
check("js_start without gate secret forbidden", noGateStart.data?.message === "forbidden", JSON.stringify(noGateStart.data));
const anonAdmin = await rest("/rpc/js_admin_list", { body: { p_include_all: true } });
check("anon cannot call admin RPC", anonAdmin.status === 401 || anonAdmin.status === 403, `${anonAdmin.status} ${anonAdmin.data?.message}`);

// 7. Admin RPCs: non-admin vs admin
const nonAdminId = randomUUID();
const adminId = randomUUID();
sql(`insert into auth.users (id, email, email_confirmed_at) values ('${nonAdminId}', 'someone@example.com', now()), ('${adminId}', 'parthsagar@cognaitive.in', now())`);
const na = await rest("/rpc/js_admin_list", { body: { p_include_all: true }, bearer: jwt(nonAdminId, "someone@example.com") });
check("signed-in non-admin blocked", na.data?.message === "not_admin", JSON.stringify(na.data));
const naMe = await rest("/rpc/js_admin_me", { body: {}, bearer: jwt(nonAdminId, "someone@example.com") });
check("js_admin_me says non-admin", naMe.data?.isAdmin === false);
const ad = await rest("/rpc/js_admin_list", { body: { p_include_all: false }, bearer: jwt(adminId, "parthsagar@cognaitive.in") });
const passedEmails = (ad.data?.candidates || []).map((c) => c.email);
check("admin sees passed candidate", passedEmails.includes(c1.email), JSON.stringify(ad.data).slice(0, 200));
check("default list hides non-passed", !passedEmails.includes(c2.email));
const adAll = await rest("/rpc/js_admin_list", { body: { p_include_all: true }, bearer: jwt(adminId, "parthsagar@cognaitive.in") });
check("show-all includes in-progress attempt", (adAll.data?.candidates || []).some((c) => c.email === c2.email));
const id1 = adAll.data.candidates.find((c) => c.email === c1.email).id;
const det = await rest("/rpc/js_admin_detail", { body: { p_attempt: id1 }, bearer: jwt(adminId, "parthsagar@cognaitive.in") });
check("admin detail returns items", Array.isArray(det.data) && det.data.length > 15, String(det.data?.length));
const rev = await rest("/rpc/js_admin_review", { body: { p_attempt: id1, p_status: "shortlisted", p_notes: "test note" }, bearer: jwt(adminId, "parthsagar@cognaitive.in") });
check("admin can shortlist", rev.status === 204 || rev.status === 200, String(rev.status));
check("shortlist syncs to job application", sql(`select status from site.job_applications where email = '${c1.email}'`) === "shortlisted");

// 7b. Admin preview through the Worker: allow-listed admin only, no keys, nothing stored
const attemptsBefore = sql("select count(*) from screening.attempts");
const pvNoAuth = await call("/api/preview?ord=1");
check("preview without admin session refused", pvNoAuth.status === 401 && pvNoAuth.data?.error === "admin_required", JSON.stringify(pvNoAuth.data));
const pvNonAdmin = await call("/api/preview?ord=1", { token: jwt(nonAdminId, "someone@example.com") });
check("preview as signed-in non-admin refused", pvNonAdmin.status === 403 && pvNonAdmin.data?.error === "not_admin", JSON.stringify(pvNonAdmin.data));
let pvOk = true;
for (let ord = 1; ord <= 6; ord++) {
  const pv = await call(`/api/preview?ord=${ord}`, { token: jwt(adminId, "parthsagar@cognaitive.in") });
  const leak = JSON.stringify(pv.data).match(/"(correct|accepted|answer|truth|truths|errors)"/);
  if (pv.status !== 200 || !pv.data?.preview || leak) { pvOk = false; console.log("      ", ord, pv.status, leak?.[0]); }
  if (ord === 6) check("preview written section has the prompt-writing question", pv.data?.items?.length === 3 && pv.data.items.some((i) => /Prompt-writing scenario/.test(i.prompt) && i.code), String(pv.data?.items?.length));
}
check("admin preview serves all 6 sections without answer keys", pvOk);
check("preview creates no attempt", sql("select count(*) from screening.attempts") === attemptsBefore);

sql(`update auth.users set email_confirmed_at = null where id = '${adminId}'`);
const unconf = await rest("/rpc/js_admin_list", { body: { p_include_all: true }, bearer: jwt(adminId, "parthsagar@cognaitive.in") });
check("unconfirmed admin email blocked", unconf.data?.message === "not_admin");

// 8. Cleanup
for (const c of adAll.data.candidates.filter((x) => x.email.includes(tag))) {
  sql(`update auth.users set email_confirmed_at = now() where id = '${adminId}'`);
  await rest("/rpc/js_admin_delete", { body: { p_attempt: c.id }, bearer: jwt(adminId, "parthsagar@cognaitive.in") });
}
sql(`delete from auth.users where id in ('${nonAdminId}', '${adminId}')`);
sql(`delete from site.job_applications where email like 'test-screening-${tag}%'`);
check("test attempts deleted", sql(`select count(*) from screening.attempts where email like '%${tag}%'`) === "0");

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
