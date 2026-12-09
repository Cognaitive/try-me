// Layout check for the candidate progress page at 360 / 768 / 1200 px: fails on horizontal
// overflow or a missing timeline; optionally saves full-page screenshots.
//
//   node scripts/check-application-page.mjs <base-url> <token> [screenshot-prefix]
import { chromium } from "playwright";

const [base, token, shotPrefix] = process.argv.slice(2);
if (!base || !token) {
  console.error("usage: node scripts/check-application-page.mjs <base-url> <token> [screenshot-prefix]");
  process.exit(2);
}

const browser = await chromium.launch();
let failures = 0;
for (const width of [360, 768, 1200]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const res = await page.goto(`${base.replace(/\/$/, "")}/applications/${token}`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const steps = await page.locator("ol > li").count();
  const problems = [];
  if (res?.status() !== 200) problems.push(`HTTP ${res?.status()}`);
  if (overflow > 0) problems.push(`horizontal overflow ${overflow}px`);
  if (steps !== 6) problems.push(`expected 6 timeline steps, got ${steps}`);
  if (shotPrefix) await page.screenshot({ path: `${shotPrefix}-${width}.png`, fullPage: true });
  if (problems.length) failures++;
  console.log(`${problems.length ? "FAIL" : "PASS"} ${width}px${problems.length ? ": " + problems.join(", ") : ""}`);
  await page.close();
}
await browser.close();
process.exit(failures ? 1 : 0);
