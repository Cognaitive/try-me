// End-to-end check of the staged candidate flow in a headless browser, with fake data only.
// Creates one test application directly in the database, walks it through
// review -> shortlisted (stage 2) -> offered -> offer_accepted (stage 3 + documents), checks gating,
// Aadhaar last-4 validation, encryption at rest and mobile layout, then erases it and verifies the
// uploaded files are deleted by the file purge. Always cleans up.
//
//   DB=local  node scripts/check-candidate-stages.mjs http://localhost:3100      # local Supabase (docker)
//   DB=linked node scripts/check-candidate-stages.mjs https://www.cognaitive.in  # production (supabase-cog)
// Env: CRON_SECRET (to trigger /api/cron/purge-files), SHOTS=<dir> to save screenshots,
//      ADMIN_EMAIL + ADMIN_PASSWORD (optional) to check the admin detail view + reveal.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices } from "playwright";

const BASE = (process.argv[2] || "http://localhost:3100").replace(/\/$/, "");
const MODE = process.env.DB || "local";
const SHOTS = process.env.SHOTS || "";
let failures = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !extra ? "" : `  — ${extra}`}`);
  if (!ok) failures++;
};

function sql(q) {
  const wrapped = `with x as (${q}) select coalesce(json_agg(x), '[]')::text as j from x`;
  if (MODE === "local") {
    const out = execFileSync("docker", ["exec", "-i", "supabase_db_Cognaitive", "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1", "-c", wrapped]);
    return JSON.parse(out.toString().trim());
  }
  const out = execFileSync("supabase-cog", ["db", "query", "--linked", "--output-format", "json", wrapped], {
    cwd: new URL("..", import.meta.url).pathname, stdio: ["ignore", "pipe", "pipe"],
  }).toString();
  const parsed = JSON.parse(out.slice(out.indexOf("["), out.lastIndexOf("]") + 1));
  const row = Array.isArray(parsed) ? parsed[0] : parsed.rows?.[0];
  return JSON.parse(row.j);
}

const token = randomBytes(32).toString("hex");
const hash = createHash("sha256").update(token).digest("hex");
const email = `stage-e2e-${randomBytes(4).toString("hex")}@example.com`;
const PAN = "ABCDE1234F";
const UAN = "100000000001";
let appId = null;

const dir = mkdtempSync(join(tmpdir(), "stage-e2e-"));
const pdf = join(dir, "fake.pdf");
const png = join(dir, "fake.png");
const bogus = join(dir, "not-really.pdf");
writeFileSync(pdf, "%PDF-1.4\n% Fake test document (automated check)\n%%EOF\n");
writeFileSync(png, Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex"));
writeFileSync(bogus, "this is plain text");

async function purgeFiles() {
  if (!process.env.CRON_SECRET) return null;
  const res = await fetch(`${BASE}/api/cron/purge-files`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function cleanup() {
  if (!appId) return;
  sql(`select site.erase_candidate(site.norm_email('${email}'), array['${appId}'::uuid]) is null as done`);
  appId = null;
}

const browser = await chromium.launch();
try {
  const inserted = sql(`
    insert into site.job_applications (job_id, name, email, phone, resume_url, consent_at, tracking_hash, os_preference,
      qual_degree, qual_university, qual_college, qual_year, qual_score_type, qual_score, current_city, earliest_join_date,
      delhi_office_ok, household_income, family_members, declared_at)
    select j.id, 'Test Candidate (automated)', '${email}', '+91 90000 00000', 'https://example.com/test-cv.pdf', now(), '${hash}', 'linux',
      'B.Tech (Test)', 'Example University', 'Example College', 2025, 'cgpa', 8.1, 'Testpur', current_date + 30,
      true, '5l_10l', '[{"relationship":"father","occupation":"Test Occupation"}]', now()
      from site.job_postings j where j.slug = 'data-engineering-intern'
    returning id`);
  appId = inserted[0].id;
  const setStatus = (s) => sql(`update site.job_applications set status = '${s}' where id = '${appId}' returning status`);
  const url = `${BASE}/applications/${token}`;

  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 200)));
  page.on("dialog", (d) => d.accept());
  const text = () => page.locator("main").innerText();

  // ---- review: no stage 1 data, no stage 2/3
  await page.goto(url, { waitUntil: "load" });
  let body = await text();
  check("timeline has 6 steps incl. Offer", (await page.locator("ol > li").count()) === 6 && /Offer/.test(body));
  check("stage 1 fields never shown to the candidate", !/Testpur|Test Occupation|Example University|5,00,000|8\.1/.test(body));
  check("stage 2 hidden before shortlisting", !/References|Confirm it/.test(body));

  // ---- shortlisted: confirm email, then stage 2 only
  setStatus("shortlisted");
  await page.reload({ waitUntil: "load" });
  check("shortlisted asks to confirm email", await page.getByText("Confirm it’s you").or(page.getByText("Confirm it's you")).isVisible());
  await page.getByLabel("Email you applied with").fill("wrong.person@example.com");
  await page.getByRole("button", { name: "Continue" }).click();
  check("wrong email refused", await page.getByText("doesn't match").waitFor({ timeout: 10000 }).then(() => true, () => false));
  await page.getByLabel("Email you applied with").fill(email.toUpperCase());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("References & previous employment").waitFor({ timeout: 15000 });
  const cookies = await ctx.cookies();
  const sess = cookies.find((c) => /cand_session/.test(c.name));
  check("session cookie is httpOnly + SameSite=Strict", Boolean(sess?.httpOnly && sess.sameSite === "Strict"));
  body = await text();
  check("stage 3 hidden before offer acceptance", !/Background & police verification|Documents/.test(body));

  const fill = async (id, v) => page.locator(`#${id}`).fill(v);
  for (const i of [0, 1]) {
    await fill(`references-${i}-name`, `Test Referee ${i + 1}`);
    await fill(`references-${i}-designation`, "Manager");
    await fill(`references-${i}-organisation`, "Example Corp");
    await fill(`references-${i}-contact`, `referee${i + 1}@example.com`);
    await fill(`references-${i}-relationship`, "Former manager");
    await fill(`references-${i}-yearsKnown`, "3");
  }
  await page.locator('input[name="employment-0-fresher"][value="no"]').check();
  for (const [k, v] of [["employer", "Example Corp"], ["location", "Testpur"], ["designation", "Analyst"], ["employeeId", "EMP-0001"],
    ["from", "2023-01-01"], ["to", "2024-12-31"], ["reason", "Higher studies (test)"], ["managerName", "Test Manager"],
    ["managerDesignation", "HR Lead"], ["managerContact", "hr@example.com"], ["uan", UAN]]) await fill(`employment-0-${k}`, v);
  await page.getByRole("button", { name: "Submit references" }).click();
  check("stage 2 saved", await page.getByText("Saved.").first().waitFor({ timeout: 15000 }).then(() => true, () => false));
  const refRow = sql(`select uan_enc like 'v1.%' as enc, details::text like '%${UAN}%' as leak from site.application_references where application_id = '${appId}'`)[0];
  check("UAN encrypted at rest, not in details", refRow?.enc === true && refRow?.leak === false, JSON.stringify(refRow));

  // ---- offered -> accept -> stage 3
  setStatus("offered");
  await page.reload({ waitUntil: "load" });
  check("offer: stage 3 still hidden", !/Background & police verification/.test(await text()));
  await page.getByRole("button", { name: "Accept offer" }).click();
  await page.getByText("Background & police verification").first().waitFor({ timeout: 15000 });
  check("accepting the offer opens stage 3", sql(`select status from site.job_applications where id = '${appId}'`)[0].status === "offer_accepted");

  const s3 = {
    "personal-0-legalName": "Test Candidate", "personal-0-fatherName": "Test Father", "personal-0-motherName": "Test Mother",
    "personal-0-dob": "2000-01-01", "personal-0-nationality": "Indian", "personal-0-placeOfBirth": "Testpur, Test State",
    "personal-0-mobile": "+91 90000 00000", "personal-0-altMobile": "+91 90000 00001", "personal-0-personalEmail": email,
    "identity-0-aadhaarLast4": "1234", "identity-0-pan": PAN,
    "currentAddress-0-address": "1 Test Street, Example Nagar", "currentAddress-0-cityDistrict": "Testpur",
    "currentAddress-0-state": "Test State", "currentAddress-0-pin": "110001", "currentAddress-0-policeStation": "Example Police Station",
    "currentAddress-0-from": "2015-01", "currentAddress-0-contactName": "Test Landlord", "currentAddress-0-contactPhone": "+91 90000 00002",
    "education-0-rollNumber": "TEST-ROLL-0001", "physical-0-mark1": "Test mark on left hand", "physical-0-heightCm": "170",
    "physical-0-weightKg": "65",
  };
  for (const [id, v] of Object.entries(s3)) await fill(id, v);
  await page.selectOption("#personal-0-maritalStatus", "single");
  await page.selectOption("#personal-0-gender", "other");
  await page.selectOption("#currentAddress-0-ownership", "rented");
  await page.selectOption("#physical-0-bloodGroup", "O+");
  for (const n of ["permanentAddress-0-sameAsCurrent:yes", "family-0-govtAffiliation:no", "legal-0-arrested:no", "legal-0-pending:no"]) {
    const [name, v] = n.split(":");
    await page.locator(`input[name="${name}"][value="${v}"]`).check();
  }
  for (const i of [0, 1]) {
    await fill(`localReferences-${i}-name`, `Test Neighbour ${i + 1}`);
    await fill(`localReferences-${i}-occupation`, "Shopkeeper");
    await fill(`localReferences-${i}-address`, `${i + 2} Test Street, Example Nagar`);
    await fill(`localReferences-${i}-mobile`, `+91 90000 0001${i}`);
    await fill(`localReferences-${i}-yearsKnown`, "5");
  }
  await page.getByText("I hereby solemnly declare").click();

  // A full 12-digit Aadhaar is rejected (maxLength stops typing; the server is checked below too).
  let posted = null;
  page.on("request", (r) => { if (r.url().endsWith("/api/applications/verification") && r.method() === "POST") posted = r.postData(); });
  await page.locator("#identity-0-aadhaarLast4").evaluate((el) => el.removeAttribute("maxlength"));
  await fill("identity-0-aadhaarLast4", "123412341234");
  await page.getByRole("button", { name: "Submit verification details" }).click();
  check("form shows the Aadhaar last-4 error", await page.getByText(/last 4 digits/).filter({ hasText: "must be" }).first()
    .waitFor({ timeout: 10000 }).then(() => true, () => false));
  check("nothing saved after the Aadhaar error", sql(`select count(*)::int as n from site.application_verification where application_id = '${appId}'`)[0].n === 0);
  await fill("identity-0-aadhaarLast4", "1234");
  await page.getByRole("button", { name: "Submit verification details" }).click();
  check("stage 3 saved", await page.getByText("Saved.").first().waitFor({ timeout: 15000 }).then(() => true, () => false));
  const ver = sql(`select pan_enc like 'v1.%' as enc, aadhaar_last4, (details::text || pan_enc) like '%${PAN}%' as leak
                     from site.application_verification where application_id = '${appId}'`)[0];
  check("PAN encrypted at rest; Aadhaar last 4 only", ver?.enc === true && ver?.leak === false && ver?.aadhaar_last4 === "1234", JSON.stringify(ver));
  const replay = JSON.parse(posted ?? "{}");
  replay.values.identity.aadhaarLast4 = "123412341234";
  const api = await page.request.post(`${BASE}/api/applications/verification`, { headers: { Origin: BASE }, data: replay });
  const apiBody = await api.json().catch(() => ({}));
  check("server rejects a 12-digit Aadhaar", api.status() === 400 && /last 4 digits/i.test(apiBody.error || ""), JSON.stringify(apiBody));
  check("stored Aadhaar unchanged after rejection",
    sql(`select aadhaar_last4 from site.application_verification where application_id = '${appId}'`)[0]?.aadhaar_last4 === "1234");

  // ---- documents
  const upload = async (label, file) => {
    await page.getByLabel(`Upload ${label}`).setInputFiles(file);
    await page.waitForTimeout(2500);
  };
  await upload("Recent passport-size colour photograph", png);
  await upload("PAN card copy", pdf);
  await upload("Masked Aadhaar copy", bogus);
  check("non-PDF/JPG/PNG content rejected", await page.getByText("doesn't look like a valid").isVisible());
  const docs = sql(`select d.path, exists (select 1 from storage.objects o where o.bucket_id = 'candidate-documents' and o.name = d.path) as stored
                      from site.application_documents d where d.application_id = '${appId}' and d.confirmed_at is not null`);
  check("2 documents stored privately under random names", docs.length === 2 && docs.every((d) => d.stored && /^[0-9a-f]{32}\.(pdf|png)$/.test(d.path)), JSON.stringify(docs.length));
  const bucket = sql(`select public from storage.buckets where id = 'candidate-documents'`)[0];
  check("document bucket is private", bucket?.public === false);

  // ---- layout + screenshots
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "candidate-stage3-1200.png"), fullPage: true });
  check("no uncaught page errors", errors.length === 0, errors.join(" | "));

  // ---- phone: no horizontal overflow; swipe-scroll reaches the footer
  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  await phone.addCookies([{ ...sess, sameSite: "Strict" }]);
  const mp = await phone.newPage();
  await mp.goto(url, { waitUntil: "load" });
  await mp.waitForTimeout(1500);
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check("phone: no horizontal overflow", overflow <= 0, `${overflow}px`);
  check("phone: stage 3 form shown with session", await mp.getByText("Background & police verification").first().isVisible());
  if (SHOTS) await mp.screenshot({ path: join(SHOTS, "candidate-stage3-pixel7.png") });
  const cdp = await phone.newCDPSession(mp);
  const { height: H, width: W } = devices["Pixel 7"].viewport;
  const footer = () => mp.evaluate(() => document.querySelector("footer")?.getBoundingClientRect().top < innerHeight);
  for (let i = 0; i < 80 && !(await footer()); i++) {
    const before = await mp.evaluate(() => scrollY);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: Math.round(W / 2), y: H - 80 }] });
    for (let k = 1; k <= 10; k++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: Math.round(W / 2), y: Math.round(H - 80 - ((H - 200) * k) / 10) }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await mp.waitForTimeout(150);
    if ((await mp.evaluate(() => scrollY)) <= before) break;
  }
  check("phone: touch swipes reach the footer", await footer());
  await phone.close();

  // ---- admin detail (optional, needs a real admin account)
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const ap = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await ap.goto(`${BASE}/admin`, { waitUntil: "load" });
    await ap.getByLabel("Email", { exact: true }).fill(process.env.ADMIN_EMAIL);
    await ap.getByLabel("Password", { exact: true }).fill(process.env.ADMIN_PASSWORD);
    await ap.getByRole("button", { name: "Sign in" }).click();
    const card = ap.locator("div.glass", { hasText: email }).first();
    await card.waitFor({ timeout: 20000 });
    check("admin list shows stage 1 fields", /Testpur/.test(await card.innerText()) && /₹5,00,000 – ₹10,00,000/.test(await card.innerText()));
    await card.getByRole("button", { name: "View details" }).click();
    await card.getByText("Sensitive — background").waitFor({ timeout: 15000 });
    await card.getByRole("button", { name: /reveal/ }).nth(1).click();
    check("admin reveal decrypts PAN on demand", await card.getByText(PAN).waitFor({ timeout: 10000 }).then(() => true, () => false));
    check("reveal is logged", sql(`select count(*)::int as n from site.sensitive_access_log where application_id = '${appId}' and field = 'pan'`)[0].n >= 1);
    const [popup] = await Promise.all([ap.waitForEvent("popup", { timeout: 15000 }).catch(() => null),
      card.getByRole("button", { name: /File 1 \(PNG\)/ }).click()]);
    check("admin opens a document via a signed URL", Boolean(popup && /\/object\/sign\/candidate-documents\/.+token=/.test(popup.url())));
    await popup?.close();
    if (SHOTS) await card.screenshot({ path: join(SHOTS, "admin-application-sensitive-detail.png") });
    await ap.context().close();
  }

  // ---- erase: rows and files go
  const paths = docs.map((d) => `'${d.path}'`).join(",");
  await cleanup();
  const left = sql(`select (select count(*) from site.application_verification v join site.job_applications a on a.id = v.application_id where a.email = '${email}')::int as v,
                           (select count(*) from site.application_documents where path in (${paths}))::int as d,
                           (select count(*) from site.resume_purge_queue where path in (${paths}))::int as q`)[0];
  check("erase removes stage 2/3 rows and queues the files", left.v === 0 && left.d === 0 && left.q === 2, JSON.stringify(left));
  const purge = await purgeFiles();
  if (purge) {
    check("file purge runs", purge.status === 200, JSON.stringify(purge.body));
    const gone = sql(`select (select count(*) from storage.objects where bucket_id = 'candidate-documents' and name in (${paths}))::int as o,
                             (select count(*) from site.resume_purge_queue where path in (${paths}))::int as q`)[0];
    check("erase removes the uploaded documents from Storage", gone.o === 0 && gone.q === 0, JSON.stringify(gone));
  } else {
    console.log("SKIP  file purge (set CRON_SECRET)");
  }
} catch (e) {
  failures++;
  console.log("FAIL  error: " + String(e.message || e).slice(0, 300));
} finally {
  await cleanup().catch((e) => console.log("cleanup failed: " + e.message));
  await purgeFiles().catch(() => undefined);
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll candidate stage checks passed");
process.exit(failures ? 1 : 0);
