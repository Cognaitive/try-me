#!/usr/bin/env node
// Auth / admin gate smoke (headless Playwright + Supabase REST).
// Does NOT store admin passwords. Optional E2E login only when SMOKE_ADMIN_EMAIL +
// SMOKE_ADMIN_PASSWORD are set in the environment (CI secrets / local .env — never commit).
//
//   npm run smoke:auth
//   npm run smoke:auth -- https://www.cognaitive.in
//
// Env:
//   SMOKE_SCREENING_URL          default https://job-screening-test.cognaitive.in
//   SMOKE_ADMIN_EMAIL            optional — real allow-listed admin for full login E2E
//   SMOKE_ADMIN_PASSWORD         optional — paired with SMOKE_ADMIN_EMAIL
//   SMOKE_NONADMIN_EMAIL         optional — confirmed non-admin (or fake) to verify refuse
//   SMOKE_NONADMIN_PASSWORD      optional
//   VERCEL_AUTOMATION_BYPASS_SECRET  optional for protected previews
//   SKIP_DEFINITION_CHECK=1      skip supabase-cog / migration definition checks
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const wwwBase = (process.argv[2] || "https://www.cognaitive.in").replace(/\/$/, "");
const screeningBase = (process.env.SMOKE_SCREENING_URL || "https://job-screening-test.cognaitive.in").replace(/\/$/, "");
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const headers = bypass
  ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" }
  : {};

let failures = 0;
const log = (ok, label, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? `\n  - ${detail}` : ""}`);
};

function migrationSourceOk() {
  const fixPath = resolve(root, "supabase/migrations/20261118100000_fix_site_is_admin_recursion.sql");
  const brokenPath = resolve(root, "supabase/migrations/20261117180000_rejection_email.sql");
  if (!existsSync(fixPath)) return "missing fix migration";
  const fix = readFileSync(fixPath, "utf8");
  // The fixed function body (between create and revoke) must not call require_admin.
  const body = fix.split(/create or replace function public\.site_is_admin/i)[1] || "";
  const untilRevoke = body.split(/revoke all on function public\.site_is_admin/i)[0] || body;
  if (/require_admin/i.test(untilRevoke)) return "fix migration site_is_admin still references require_admin";
  if (!/site\.admins/i.test(untilRevoke)) return "fix migration missing direct site.admins allow-list check";
  if (!existsSync(brokenPath)) return "";
  // Document that the broken revision existed; we only fail if the latest fix is wrong.
  return "";
}

function liveDefinitionOk() {
  if (process.env.SKIP_DEFINITION_CHECK === "1") return { skipped: true };
  const defFile = resolve(root, "supabase/tests/site_is_admin_definition.sql");
  const runners = ["supabase-cog", "supabase"];
  for (const bin of runners) {
    try {
      execFileSync(bin, ["db", "query", "--linked", "-f", defFile], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: process.env,
        timeout: 120_000,
      });
      return { ok: true, via: bin };
    } catch (e) {
      const err = String(e.stderr || e.message || e);
      if (/not found|ENOENT|command not found/i.test(err) && bin === "supabase-cog") continue;
      if (/not linked|project-ref|Access token|Unauthorized|login/i.test(err)) {
        return { skipped: true, reason: "supabase CLI not linked / no access token" };
      }
      return { ok: false, detail: err.slice(0, 400) };
    }
  }
  return { skipped: true, reason: "supabase CLI unavailable" };
}

async function supabaseConfig() {
  const res = await fetch(`${screeningBase}/api/config`, { headers });
  if (!res.ok) throw new Error(`screening /api/config HTTP ${res.status}`);
  const cfg = await res.json();
  if (!cfg.supabaseUrl || !cfg.supabaseKey) throw new Error("screening config missing supabaseUrl/key");
  return cfg;
}

async function rpc(cfg, fn, args = {}, jwt = null) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: cfg.supabaseKey,
      Authorization: `Bearer ${jwt || cfg.supabaseKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, text };
}

async function passwordLogin(cfg, email, password) {
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: cfg.supabaseKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// --- 1) Migration source + live definition ---
{
  const srcErr = migrationSourceOk();
  log(!srcErr, "migration source: site_is_admin must not call require_admin", srcErr);
  const live = liveDefinitionOk();
  if (live.skipped) {
    console.log(`SKIP live definition check (${live.reason || "skipped"})`);
  } else {
    log(live.ok, `live DB definition (${live.via || "cli"})`, live.detail || "");
  }
}

// --- 2) Anonymous API gates ---
let cfg;
try {
  cfg = await supabaseConfig();
  const me = await rpc(cfg, "site_admin_me");
  // Granted to authenticated only → anon key must not succeed as admin.
  const anonNotAdmin =
    me.status >= 400 ||
    me.data?.isAdmin === false ||
    me.data?.isAdmin === undefined;
  log(anonNotAdmin && me.data?.isAdmin !== true, "site_admin_me without JWT → not admin",
    `status=${me.status} body=${JSON.stringify(me.data).slice(0, 160)}`);

  const list = await rpc(cfg, "js_admin_list", { p_include_all: false });
  const listBlocked = list.status >= 400 || list.data?.candidates == null;
  log(listBlocked, "js_admin_list without JWT → cannot list attempts",
    `status=${list.status} body=${JSON.stringify(list.data).slice(0, 160)}`);
} catch (e) {
  log(false, "supabase anon RPC setup", String(e.message || e).slice(0, 240));
}

// --- 3) Browser: unauthenticated admin pages show login, not dashboard data ---
{
  const browser = await chromium.launch();
  const context = await browser.newContext({ extraHTTPHeaders: headers });
  const page = await context.newPage();

  try {
    await page.goto(`${wwwBase}/admin`, { waitUntil: "load", timeout: 45000 });
    await page.waitForTimeout(2000);
    const body = await page.locator("body").innerText().catch(() => "");
    const hasLogin =
      (await page.locator('input[type="password"], input[name="password"]').count()) > 0 ||
      /sign in|password/i.test(body);
    const leakedDash =
      /enquir(y|ies)|job applications|screening results/i.test(body) &&
      !/sign in/i.test(body);
    log(hasLogin && !leakedDash, "www /admin unauthenticated → login page",
      hasLogin ? (leakedDash ? "dashboard data visible without login" : "") : "no login form");
  } catch (e) {
    log(false, "www /admin navigation", String(e.message || e).slice(0, 200));
  }

  try {
    const fakeId = "00000000-0000-4000-8000-0000000000de";
    await page.goto(`${wwwBase}/admin/applications/${fakeId}`, { waitUntil: "load", timeout: 45000 });
    await page.waitForTimeout(2000);
    const body = await page.locator("body").innerText().catch(() => "");
    const hasLogin =
      (await page.locator('input[type="password"], input[name="password"]').count()) > 0 ||
      /sign in|password/i.test(body);
    const leaked =
      (/screening performance|rank #|household income/i.test(body) || /@.*\./.test(body)) &&
      !/sign in|password/i.test(body);
    log(hasLogin && !leaked, "www /admin/applications/[id] unauthenticated → login wall",
      hasLogin ? (leaked ? "candidate detail visible without login" : "") : "no login form");
  } catch (e) {
    log(false, "www /admin/applications/[id] navigation", String(e.message || e).slice(0, 200));
  }

  try {
    await page.goto(`${screeningBase}/admin`, { waitUntil: "load", timeout: 45000 });
    await page.waitForTimeout(2000);
    const body = await page.locator("body").innerText().catch(() => "");
    const hasLogin =
      (await page.locator('input[type="password"], #login-form, form#login').count()) > 0 ||
      /sign in|password|admin sign-in/i.test(body);
    const leaked =
      /screening results|candidates|pass mark/i.test(body) && !/sign in|password/i.test(body);
    log(hasLogin && !leaked, "screening /admin unauthenticated → login page",
      hasLogin ? (leaked ? "attempt list visible without login" : "") : "no login form");
  } catch (e) {
    log(false, "screening /admin navigation", String(e.message || e).slice(0, 200));
  }

  // Optional full login E2E (secrets only from env).
  const adminEmail = process.env.SMOKE_ADMIN_EMAIL?.trim();
  const adminPass = process.env.SMOKE_ADMIN_PASSWORD;
  if (cfg && adminEmail && adminPass) {
    try {
      const login = await passwordLogin(cfg, adminEmail, adminPass);
      const token = login.data?.access_token;
      if (!token) {
        log(false, "admin password login", `status=${login.status} (no access_token; never log password)`);
      } else {
        const me = await rpc(cfg, "site_admin_me", {}, token);
        log(me.data?.isAdmin === true, "allow-listed admin site_admin_me → isAdmin",
          `status=${me.status}`);
        const list = await rpc(cfg, "js_admin_list", { p_include_all: false }, token);
        log(list.status < 400 && Array.isArray(list.data?.candidates),
          "allow-listed admin js_admin_list → candidates array",
          `status=${list.status}`);

        await page.goto(`${wwwBase}/admin`, { waitUntil: "load", timeout: 45000 });
        await page.fill('input[type="email"], input[name="email"]', adminEmail);
        await page.fill('input[type="password"], input[name="password"]', adminPass);
        await page.click('button[type="submit"]');
        await page.waitForTimeout(4000);
        const body = await page.locator("body").innerText().catch(() => "");
        log(!/not on the admin allow-list/i.test(body) && /enquir|application|job/i.test(body),
          "www /admin login → dashboard (not allow-list lockout)",
          /not on the admin allow-list/i.test(body) ? "allow-list lockout regression" : "");
      }
    } catch (e) {
      log(false, "optional admin E2E", String(e.message || e).slice(0, 200));
    }
  } else {
    console.log("SKIP optional admin login E2E (set SMOKE_ADMIN_EMAIL + SMOKE_ADMIN_PASSWORD)");
  }

  const nonEmail = process.env.SMOKE_NONADMIN_EMAIL?.trim();
  const nonPass = process.env.SMOKE_NONADMIN_PASSWORD;
  if (cfg && nonEmail && nonPass) {
    try {
      const login = await passwordLogin(cfg, nonEmail, nonPass);
      if (login.status >= 400 || !login.data?.access_token) {
        // Fake / wrong credentials refused at auth — also fine.
        log(true, "non-admin credential refused at auth or no session", `status=${login.status}`);
      } else {
        const me = await rpc(cfg, "site_admin_me", {}, login.data.access_token);
        log(me.data?.isAdmin !== true, "non-admin JWT site_admin_me → not admin",
          `isAdmin=${me.data?.isAdmin}`);
        const list = await rpc(cfg, "js_admin_list", { p_include_all: false }, login.data.access_token);
        log(list.status >= 400 || list.data?.candidates == null,
          "non-admin JWT js_admin_list → blocked", `status=${list.status}`);
      }
    } catch (e) {
      log(false, "optional non-admin check", String(e.message || e).slice(0, 200));
    }
  } else {
    console.log("SKIP optional non-admin check (set SMOKE_NONADMIN_EMAIL + SMOKE_NONADMIN_PASSWORD)");
  }

  await browser.close();
}

console.log(failures ? `\n${failures} auth smoke check(s) failed` : "\nAll auth smoke checks passed");
process.exit(failures ? 1 : 0);
