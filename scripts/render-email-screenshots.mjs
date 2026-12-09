// Renders candidate email HTML (fake data) to docs/screenshots/email-*.png via headless Chromium.
// Usage: node scripts/render-email-screenshots.mjs [rejection|welcome|test-reminder|all]
import { writeFileSync } from "node:fs";
import { chromium, devices } from "playwright";
import { rejectionEmail, screeningExpiresAt, testReminderEmail, unsubscribeUrls, welcomeEmail } from "../src/lib/candidate-emails.ts";
import { signUnsubscribe } from "../src/lib/email-unsubscribe.ts";

const ID = "3f2b8c1e-5d4a-4b7e-9c2f-1a2b3c4d5e6f";
const urls = unsubscribeUrls(signUnsubscribe(ID, "screenshot-secret-not-for-production-012345"));
const which = (process.argv[2] || "rejection").toLowerCase();
const expiresAt = screeningExpiresAt("2026-11-18T10:00:00.000Z").toISOString();

const shots = [];
if (which === "rejection" || which === "all") {
  const e = rejectionEmail({ name: "Asha", jobTitle: "Data Engineering Intern", unsubscribeUrl: urls.page });
  shots.push({ name: "email-rejection", html: e.html });
}
if (which === "welcome" || which === "all") {
  const e = welcomeEmail({
    name: "Asha",
    jobTitle: "Data Engineering Intern",
    applicationUrl: `https://www.cognaitive.in/applications/${"a".repeat(64)}`,
    screeningUrl: `https://job-screening-test.cognaitive.in/#app=${"a".repeat(64)}`,
    expiresAt,
    unsubscribeUrl: urls.page,
  });
  shots.push({ name: "email-welcome", html: e.html });
}
if (which === "test-reminder" || which === "all") {
  const e = testReminderEmail({
    name: "Asha",
    jobTitle: "Data Engineering Intern",
    applicationUrl: `https://www.cognaitive.in/applications/${"a".repeat(64)}`,
    screeningUrl: `https://job-screening-test.cognaitive.in/#app=${"a".repeat(64)}`,
    expiresAt,
    unsubscribeUrl: urls.page,
  });
  shots.push({ name: "email-test-reminder", html: e.html });
}

const browser = await chromium.launch();
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: 720, height: 900 } });
  await page.setContent(s.html, { waitUntil: "load" });
  await page.screenshot({ path: `docs/screenshots/${s.name}.png`, fullPage: true });
  const mobile = await browser.newPage({ ...devices["iPhone 13"] });
  await mobile.setContent(s.html, { waitUntil: "load" });
  await mobile.screenshot({ path: `docs/screenshots/${s.name}-mobile.png`, fullPage: true });
  await page.close();
  await mobile.close();
  writeFileSync(`/tmp/${s.name}-preview.html`, s.html);
  console.log(`wrote docs/screenshots/${s.name}.png and ${s.name}-mobile.png`);
}
await browser.close();
