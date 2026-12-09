// Browser smoke test: loads key pages in Chromium and WebKit and fails on console errors,
// uncaught exceptions, CSP violations, failed requests or the Next.js error screen.
// Then checks every page scrolls on phones (Pixel 7 Chromium, iPhone 15 WebKit): swipes that start on
// heavy elements (3D canvas, iframes, images) and plain text must scroll, and the footer must be reachable.
//
//   npx playwright install chromium webkit   # once
//   npm run smoke                            # https://www.cognaitive.in
//   npm run smoke -- http://localhost:3000   # any base URL
//
// Protected Vercel previews: set VERCEL_AUTOMATION_BYPASS_SECRET (Project → Deployment Protection).
import { chromium, devices, webkit } from "playwright";

const base = (process.argv[2] || "https://www.cognaitive.in").replace(/\/$/, "");
const paths = [
  "/", "/products", "/products/try-me", "/products/cognivision", "/services", "/services/cognaloom",
  "/services/logiflow", "/about", "/contact", "/jobs", "/jobs/data-engineering-intern", "/admin",
  "/products/cogneducate", "/products/cognafacture", "/about/founder", "/privacy",
];
// Candidate progress page: an unknown token must be a plain 404; SMOKE_APPLICATION_TOKEN(S) (real
// test applications' tokens, comma-separated, e.g. one per stage) additionally check the rendered timeline.
const missingApplication = "/applications/" + "0".repeat(64);
paths.push(missingApplication);
for (const t of `${process.env.SMOKE_APPLICATION_TOKEN ?? ""},${process.env.SMOKE_APPLICATION_TOKENS ?? ""}`.split(",")) {
  if (t.trim()) paths.push("/applications/" + t.trim());
}
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const headers = bypass ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" } : {};

let failures = 0;
for (const [name, engine] of [["chromium", chromium], ["webkit", webkit]]) {
  const browser = await engine.launch();
  const context = await browser.newContext({ extraHTTPHeaders: headers });
  // Top frame only: third-party iframes (Turnstile) enforce their own CSP. The browser also logs each
  // violation to the console, but WebKit omits the frame URL there, so this listener is the source of truth.
  await context.addInitScript(() => {
    if (window !== window.top) return;
    document.addEventListener("securitypolicyviolation", (e) =>
      console.error(`CSP violation: ${e.violatedDirective} blocked ${e.blockedURI}`));
  });
  for (const path of paths) {
    const page = await context.newPage();
    const problems = [];
    // Turnstile's own iframe logs noise (and blocks headless browsers); only our page's errors count.
    const turnstile = (s) => /challenges\.cloudflare\.com/.test(s || "");
    const browserCspLog = (s) => /Content Security Policy|Refused to (connect|load)/.test(s);
    page.on("console", (m) => {
      const text = m.text();
      if (m.type() !== "error" || turnstile(m.location().url) || turnstile(text)) return;
      if (browserCspLog(text) && !text.startsWith("CSP violation:")) return;
      if (/\/api\/contact$/.test(m.location().url) && /status of 400/.test(text)) return;
      problems.push(text.slice(0, 240));
    });
    page.on("pageerror", (e) => {
      const msg = String(e.message || e);
      if (!turnstile(msg) && !turnstile(e.stack)) problems.push("uncaught: " + msg.slice(0, 240));
    });
    page.on("requestfailed", (r) => {
      const err = r.failure()?.errorText || "";
      if (!/aborted|cancelled/i.test(err) && !turnstile(r.url())) problems.push(`request failed (${err}): ${r.url().slice(0, 160)}`);
    });
    let status = 0;
    try {
      status = (await page.goto(base + path, { waitUntil: "load", timeout: 45000 }))?.status() ?? 0;
      await page.waitForTimeout(3000);
    } catch (e) {
      problems.push("navigation: " + e.message.slice(0, 160));
    }
    const body = await page.locator("body").innerText().catch(() => "");
    if (/This page couldn.t load|Application error/i.test(body)) problems.push("Next.js error screen rendered");
    if (path === missingApplication) {
      const i = problems.findIndex((p) => /status of 404/.test(p));
      if (i >= 0) problems.splice(i, 1);
      if (status !== 404) problems.push(`expected HTTP 404, got ${status}`);
    } else if (status >= 400) problems.push(`HTTP ${status}`);
    if (path.startsWith("/applications/") && path !== missingApplication && !/Under review|Shortlisted/.test(body)) {
      problems.push("application timeline did not render");
    }
    if (path === "/admin") {
      // Unauthenticated /admin must show login, not dashboard data (auth E2E lives in smoke:auth).
      const hasPassword = await page.locator('input[type="password"]').count();
      if (!hasPassword && !/sign in|password/i.test(body)) problems.push("/admin did not show login");
      if (/not on the admin allow-list/i.test(body) && !hasPassword) {
        problems.push("/admin showed allow-list lockout without a session");
      }
    }
    if (path === "/contact") {
      const rendered = await page.locator('input[name="cf-turnstile-response"]')
        .waitFor({ state: "attached", timeout: 10000 }).then(() => true, () => false);
      if (!rendered) problems.push("Turnstile widget did not render");
      const types = await page.locator('select[name="enquiryType"][required] option:not([disabled])').evaluateAll((o) => o.map((x) => x.value));
      if (types.join() !== "project,partnership,careers,other") problems.push(`enquiry type select options: ${types.join() || "missing"}`);
      // Both are rejected before anything is stored (bad type before Turnstile; fake token by Turnstile).
      if (name === "chromium") {
        const post = (enquiryType) => page.evaluate((t) => fetch("/api/contact", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Smoke Test", email: "smoke.test@example.com", message: "smoke", enquiryType: t, turnstileToken: "fake" }),
        }).then(async (r) => `${r.status} ${(await r.json()).error}`), enquiryType);
        const bad = await post("job");
        if (!/^400 .*what your message is about/.test(bad)) problems.push(`invalid enquiry type: ${bad}`);
        const fake = await post("project");
        if (!/^400 .*verification/.test(fake)) problems.push(`fake Turnstile token: ${fake}`);
      }
    }
    const ok = problems.length === 0;
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"} [${name}] ${path}${ok ? "" : "\n  - " + [...new Set(problems)].join("\n  - ")}`);
    await page.close();
  }
  await browser.close();
}

// Mobile scrolling. Chromium gets real touch swipes via CDP; Playwright cannot inject touch scrolls
// (or wheel) in mobile WebKit, so there we check what would block a swipe and scroll programmatically.
for (const [name, engine, device] of [["chromium", chromium, "Pixel 7"], ["webkit", webkit, "iPhone 15"]]) {
  const browser = await engine.launch();
  const context = await browser.newContext({ ...devices[device], extraHTTPHeaders: headers });
  // Non-passive touch listeners on the page root make every swipe wait for the main thread.
  await context.addInitScript(() => {
    window.__touchBlockers = [];
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      const root = this === window || this === document || this === document.documentElement || this === document.body;
      if (root && (type === "touchstart" || type === "touchmove") && opts && opts.passive === false) {
        window.__touchBlockers.push(`non-passive ${type} listener on ${this === window ? "window" : this.nodeName}`);
      }
      return add.call(this, type, fn, opts);
    };
  });
  const { width: W, height: H } = devices[device].viewport;
  for (const path of paths) {
    const page = await context.newPage();
    const cdp = name === "chromium" ? await context.newCDPSession(page) : null;
    const problems = [];
    const scrollY = () => page.evaluate(() => window.scrollY);
    const swipe = async (x, y, dy) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: Math.round(y - (dy * i) / 10) }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(300);
    };
    try {
      await page.goto(base + path, { waitUntil: "load", timeout: 45000 });
      await page.waitForTimeout(2500);
      problems.push(...new Set(await page.evaluate(() => window.__touchBlockers)));
      const targets = await page.evaluate(() =>
        ["main canvas", "main iframe", "main img", "main h1", "main p"].flatMap((sel) => {
          const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().height > 40);
          if (!el) return [];
          const r = el.getBoundingClientRect();
          return [{ sel, top: r.top + window.scrollY, height: r.height, x: r.left + Math.min(r.width, innerWidth) / 2 }];
        }));
      for (const t of targets) {
        // Put the element in the lower half of the screen so a 250px upward swipe starts on it.
        await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, t.top + Math.min(t.height, 200) / 2 - H * 0.7));
        await page.waitForTimeout(300);
        const before = await scrollY();
        const x = Math.round(Math.min(Math.max(t.x, 10), W - 10));
        const y = Math.round(Math.min(Math.max(t.top - before + Math.min(t.height, 200) / 2, 60), H - 20));
        const blocker = await page.evaluate(([px, py]) => {
          for (let el = document.elementFromPoint(px, py); el && el !== document.documentElement; el = el.parentElement) {
            const ta = getComputedStyle(el).touchAction;
            if (!["auto", "manipulation"].includes(ta) && !ta.includes("pan-y")) return `${el.tagName.toLowerCase()} has touch-action: ${ta}`;
          }
          return "";
        }, [x, y]);
        if (blocker) problems.push(`swipe on ${t.sel} blocked: ${blocker}`);
        if (cdp && before + H < (await page.evaluate(() => document.documentElement.scrollHeight))) {
          await swipe(x, y, Math.min(250, y - 10));
          if ((await scrollY()) <= before + 20) problems.push(`touch swipe on ${t.sel} did not scroll (scrollY ${before})`);
        }
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      const footerVisible = () => page.evaluate(() => document.querySelector("footer")?.getBoundingClientRect().top < innerHeight);
      for (let i = 0; i < 40 && !(await footerVisible()); i++) {
        const before = await scrollY();
        if (cdp) await swipe(Math.round(W / 2), H - 80, H - 200);
        else await page.evaluate((dy) => window.scrollBy(0, dy), H - 200);
        await page.waitForTimeout(100);
        if ((await scrollY()) <= before) break;
      }
      if (!(await footerVisible())) problems.push(`footer not reachable (stuck at scrollY ${await scrollY()})`);
    } catch (e) {
      problems.push("error: " + e.message.slice(0, 160));
    }
    const ok = problems.length === 0;
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"} [${name} ${device} scroll] ${path}${ok ? "" : "\n  - " + problems.join("\n  - ")}`);
    await page.close();
  }
  await browser.close();
}
console.log(failures ? `\n${failures} page(s) failed` : "\nAll pages passed");
process.exit(failures ? 1 : 0);
