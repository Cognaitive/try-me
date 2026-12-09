// With WebGL blocked, site pages must still render main content (no Next.js error screen).
//
//   npx playwright install chromium   # once
//   npm run smoke:webgl               # https://www.cognaitive.in
//   npm run smoke:webgl -- http://localhost:3000
import { chromium } from "playwright";

const base = (process.argv[2] || "https://www.cognaitive.in").replace(/\/$/, "");
const paths = ["/jobs", "/jobs/data-engineering-intern"];
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const headers = bypass ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" } : {};

const browser = await chromium.launch({ args: ["--disable-webgl", "--disable-gpu"] });
const context = await browser.newContext({ extraHTTPHeaders: headers });
await context.addInitScript(() => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    if (String(type).toLowerCase().includes("webgl")) return null;
    return orig.call(this, type, ...args);
  };
});

let failures = 0;
for (const path of paths) {
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push("uncaught: " + String(e.message || e).slice(0, 240)));
  const status = (await page.goto(base + path, { waitUntil: "load", timeout: 45000 }))?.status() ?? 0;
  await page.waitForTimeout(3000);
  const body = await page.locator("body").innerText().catch(() => "");
  if (status >= 400) problems.push(`HTTP ${status}`);
  if (/This page couldn.t load|Application error/i.test(body)) problems.push("Next.js error screen rendered");
  if (path === "/jobs" && !/Data Engineering Intern|Open roles|Careers|Jobs/i.test(body)) {
    problems.push("jobs listing content missing");
  }
  if (path === "/jobs/data-engineering-intern") {
    if (!/Data Engineering Intern/i.test(body)) problems.push("job title missing");
    const apply = await page.locator("#apply, form, input[name='email'], input[type='email']").count();
    if (!apply && !/Apply/i.test(body)) problems.push("apply form / CTA missing");
  }
  const ok = problems.length === 0;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${path}${ok ? "" : "\n  - " + problems.join("\n  - ")}`);
  await page.close();
}
await browser.close();
process.exit(failures ? 1 : 0);
