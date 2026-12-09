import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCandidateMime, escapeHtml, formatDeleteDate, formatExpiryDate, portalLoginReadyEmail, rejectionEmail, reminderEmail, screeningExpiresAt, testReminderEmail, unsubscribeUrls, welcomeEmail } from "../src/lib/candidate-emails.ts";
import { signUnsubscribe, verifyUnsubscribe } from "../src/lib/email-unsubscribe.ts";

const ID = "3f2b8c1e-5d4a-4b7e-9c2f-1a2b3c4d5e6f";
const SECRET = "test-unsubscribe-secret-0123456789abcdef";
const urls = unsubscribeUrls(signUnsubscribe(ID, SECRET));
const evil = `Eve <script>alert("x")</script> & 'co'\r\nBcc: victim@example.com`;
const EXPIRES = screeningExpiresAt("2026-11-18T10:00:00.000Z").toISOString();

const welcome = (over = {}) => welcomeEmail({
  name: "Asha", jobTitle: "Data Engineering Intern", applicationUrl: `https://www.cognaitive.in/applications/${"a".repeat(64)}`,
  screeningUrl: `https://job-screening-test.cognaitive.in/#app=${"a".repeat(64)}`, expiresAt: EXPIRES, unsubscribeUrl: urls.page, ...over,
});

function parse(mime) {
  const [head, ...rest] = mime.split("\r\n\r\n");
  const parts = rest.join("\r\n\r\n").split(/--cognaitive_alt_part(?:--)?\r\n/).filter((p) => p.includes("base64"));
  const decode = (p) => Buffer.from(p.split("\r\n\r\n")[1].replace(/\r\n|--cognaitive_alt_part--/g, ""), "base64").toString("utf8");
  return { headers: head.split("\r\n"), text: decode(parts[0]), html: decode(parts[1]) };
}

test("unsubscribe token verifies and binds the application id", () => {
  const t = signUnsubscribe(ID, SECRET);
  assert.equal(verifyUnsubscribe(t, SECRET), ID);
  assert.equal(verifyUnsubscribe(t, SECRET + "x"), null, "other secret");
  const [id, sig] = t.split(".");
  const other = "00000000-0000-4000-8000-000000000000";
  assert.equal(verifyUnsubscribe(`${other}.${sig}`, SECRET), null, "signature moved to another id");
  assert.equal(verifyUnsubscribe(`${id}.${sig.slice(0, -1)}${sig.at(-1) === "A" ? "B" : "A"}`, SECRET), null, "tampered signature");
  for (const bad of ["", ".", id, `${id}.`, `${id}.${sig}.x`, `${id.toUpperCase()}.${sig}`, null, 42, "x".repeat(500)]) {
    assert.equal(verifyUnsubscribe(bad, SECRET), null, String(bad));
  }
  assert.ok(!t.includes("@") && !urls.page.includes("@"), "no email address in the URL");
});

test("welcome email escapes user values in HTML and keeps them plain in text", () => {
  const e = welcome({ name: evil, jobTitle: `Intern <b>"x"</b>` });
  assert.ok(!e.html.includes("<script>") && !e.html.includes("<b>\"x\"</b>"));
  assert.ok(e.html.includes("Eve &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;co&#39;"));
  assert.ok(e.text.includes(`Hi Eve <script>alert("x")</script> & 'co' Bcc: victim@example.com,`), "plain, single line");
  assert.ok(e.text.includes(`Intern <b>"x"</b>`));
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

test("welcome email content", () => {
  const e = welcome();
  assert.equal(e.subject, "Your application to Cognaitive - Data Engineering Intern");
  assert.ok(!/[\u2013\u2014]/.test(e.subject + e.text + e.html), "no en/em dashes");
  const expiresLabel = formatExpiryDate(EXPIRES);
  for (const part of [e.text, e.html]) {
    assert.ok(part.includes("Hi Asha,") && part.includes("Data Engineering Intern"));
    assert.ok(part.includes(`/applications/${"a".repeat(64)}`) && part.includes("#app="));
    assert.match(part, /Keep these links private/);
    assert.match(part, /Leaving the test tab or window during the test voids the attempt/);
    assert.ok(part.includes(expiresLabel) && part.includes("5 full days"));
    assert.ok(part.includes("enquiry@cognaitive.in") && part.includes("complain@cognaitive.in"));
    assert.ok(part.includes("https://www.cognaitive.in/privacy") && part.includes(urls.page));
  }
  const noTest = welcome({ screeningUrl: null });
  assert.ok(!noTest.text.includes("Screening test") && !noTest.html.includes("#app="));
  assert.ok(noTest.text.includes(expiresLabel));
  assert.ok(!/<img|https?:\/\/(?!www\.cognaitive\.in|job-screening-test\.cognaitive\.in)/.test(e.html), "no third-party assets or pixels");
});

test("test reminder email: subject, expiry, links or fallback, no em dash", () => {
  const withLinks = testReminderEmail({
    name: evil, jobTitle: `Intern <b>"x"</b>`, applicationUrl: `https://www.cognaitive.in/applications/${"a".repeat(64)}`,
    screeningUrl: `https://job-screening-test.cognaitive.in/#app=${"a".repeat(64)}`, expiresAt: EXPIRES, unsubscribeUrl: urls.page,
  });
  assert.equal(withLinks.subject, "Reminder - complete your Cognaitive screening test");
  assert.ok(!/[\u2013\u2014]/.test(withLinks.subject + withLinks.text + withLinks.html));
  assert.match(withLinks.subject, / - /);
  const expiresLabel = formatExpiryDate(EXPIRES);
  for (const part of [withLinks.text, withLinks.html]) {
    assert.ok(part.includes(expiresLabel) && part.includes("5 full days"));
    assert.ok(part.includes(`/applications/${"a".repeat(64)}`) && part.includes("#app="));
    assert.ok(part.includes(urls.page) && part.includes("enquiry@cognaitive.in"));
  }
  assert.ok(withLinks.html.includes("Eve &lt;script&gt;") && withLinks.html.includes("Intern &lt;b&gt;"));
  const noLinks = testReminderEmail({
    name: "Asha", jobTitle: "Data Engineering Intern", applicationUrl: null, screeningUrl: null,
    expiresAt: EXPIRES, unsubscribeUrl: urls.page,
  });
  assert.ok(!noLinks.text.includes("/applications/") && !noLinks.text.includes("#app="));
  assert.match(noLinks.text, /confirmation email we sent when you applied/);
  assert.ok(!/<img|https?:\/\/(?!www\.cognaitive\.in|job-screening-test\.cognaitive\.in)/.test(withLinks.html));
});

test("portal login ready email: login URL, no em dash, escapes HTML", () => {
  const e = portalLoginReadyEmail({
    name: evil,
    jobTitle: `Intern <b>"x"</b>`,
    loginUrl: "https://www.cognaitive.in/portal",
    unsubscribeUrl: urls.page,
  });
  assert.equal(e.subject, "Your Cognaitive employee portal login");
  assert.ok(!/[\u2013\u2014]/.test(e.subject + e.text + e.html), "no en/em dashes");
  for (const part of [e.text, e.html]) {
    assert.ok(part.includes("https://www.cognaitive.in/portal"));
    assert.ok(part.includes("enquiry@cognaitive.in") && part.includes(urls.page));
    assert.ok(!part.includes("/portal/set-password"));
  }
  assert.ok(e.html.includes("Eve &lt;script&gt;") && e.html.includes("Intern &lt;b&gt;"));
});

test("rejection email: polite copy, no score, no em dash, escapes HTML", () => {
  const e = rejectionEmail({ name: evil, jobTitle: `Intern <b>"x"</b>`, unsubscribeUrl: urls.page });
  assert.equal(e.subject, `Update on your Cognaitive application - Intern <b>"x"</b>`);
  assert.ok(!/[\u2013\u2014]/.test(e.subject + e.text + e.html), "no en/em dashes");
  assert.match(e.subject, / - /);
  for (const part of [e.text, e.html]) {
    assert.ok(part.includes("will not be moving forward"));
    assert.ok(part.includes("www.cognaitive.in/jobs") || part.includes("/jobs"));
    assert.ok(part.includes("enquiry@cognaitive.in") && part.includes(urls.page));
    assert.doesNotMatch(part, /\b(score|pct|%|pass mark|void|cheat|blur|paste)\b/i);
    assert.ok(!part.includes("/applications/") && !part.includes("#app="));
  }
  assert.ok(e.html.includes("Eve &lt;script&gt;") && e.html.includes("Intern &lt;b&gt;"));
  assert.ok(e.text.includes(`Hi Eve <script>alert("x")</script>`));
  assert.ok(!/<img|https?:\/\/(?!www\.cognaitive\.in)/.test(e.html), "no third-party assets");
});

test("rejection MIME: unsubscribe headers and hyphen subject", () => {
  const mime = buildCandidateMime("asha@example.com", rejectionEmail({
    name: "Asha", jobTitle: "Data Engineering Intern", unsubscribeUrl: urls.page,
  }), urls.oneClick);
  const { headers, text, html } = parse(mime);
  assert.equal(headers[0], "From: Cognaitive <enquiry@cognaitive.in>");
  assert.equal(headers[2], "Reply-To: enquiry@cognaitive.in");
  assert.equal(headers[4], `List-Unsubscribe: <${urls.oneClick}>, <mailto:enquiry@cognaitive.in?subject=unsubscribe>`);
  assert.equal(headers[5], "List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  const subject = headers[3].slice(9).split(" ").map((w) => Buffer.from(w.slice(10, -2), "base64").toString("utf8")).join("");
  assert.equal(subject, "Update on your Cognaitive application - Data Engineering Intern");
  assert.ok(!/[\u2013\u2014]/.test(subject + text + html));
});

test("reminder email: date, what is deleted, no private link, no extension offer", () => {
  assert.equal(formatDeleteDate("2026-12-13"), "13 December 2026");
  for (const kind of ["application", "bgv", "joined"]) {
    const e = reminderEmail({ name: "Asha", jobTitle: "Data Engineering Intern", kind, deleteOn: "2026-12-13", unsubscribeUrl: urls.page });
    assert.equal(e.subject, "Your data with Cognaitive will be deleted on 13 December 2026");
    for (const part of [e.text, e.html]) {
      assert.ok(part.includes("13 December 2026") && part.includes("complain@cognaitive.in") && part.includes(urls.page));
      assert.ok(!part.includes("/applications/") && !part.includes("#app="), "no application token link");
      assert.doesNotMatch(part, /extend/i);
    }
  }
  assert.match(reminderEmail({ name: "A", jobTitle: "R", kind: "bgv", deleteOn: "2026-12-13", unsubscribeUrl: urls.page }).text,
    /references, previous-employment details, background-verification details and documents/);
});

test("MIME: fixed headers, encoded subject, one-click unsubscribe, no CR/LF injection", () => {
  const mime = buildCandidateMime("asha@example.com", welcome({ name: evil, jobTitle: "Intern\r\nBcc: x@example.com" }), urls.oneClick);
  const { headers, text, html } = parse(mime);
  assert.deepEqual(headers.map((h) => h.split(":")[0]), [
    "From", "To", "Reply-To", "Subject", "List-Unsubscribe", "List-Unsubscribe-Post", "MIME-Version", "Content-Type",
  ]);
  assert.ok(headers.every((h) => !/[\r\n]/.test(h)));
  assert.ok(!headers.some((h) => /^bcc/i.test(h)));
  assert.equal(headers[0], "From: Cognaitive <enquiry@cognaitive.in>");
  assert.equal(headers[1], "To: asha@example.com");
  assert.equal(headers[2], "Reply-To: enquiry@cognaitive.in");
  assert.match(headers[3], /^Subject: (=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= ?)+$/);
  const subject = headers[3].slice(9).split(" ").map((w) => Buffer.from(w.slice(10, -2), "base64").toString("utf8")).join("");
  assert.equal(subject, "Your application to Cognaitive - Intern Bcc: x@example.com");
  assert.equal(headers[4], `List-Unsubscribe: <${urls.oneClick}>, <mailto:enquiry@cognaitive.in?subject=unsubscribe>`);
  assert.equal(headers[5], "List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  assert.match(headers[7], /^Content-Type: multipart\/alternative; boundary="cognaitive_alt_part"$/);
  assert.ok(text.startsWith("Hi Eve") && html.startsWith("<!doctype html>"));
});

test("MIME refuses unsafe recipients and unsubscribe URLs", () => {
  const e = welcome();
  for (const to of ["a@b.co\r\nBcc: x@y.z", "a@b.co, c@d.ef", "Asha <a@b.co>", "no-at-sign", ""]) {
    assert.equal(buildCandidateMime(to, e, urls.oneClick), null, to);
  }
  assert.equal(buildCandidateMime("a@b.co", e, "https://evil.example/u"), null);
  assert.equal(buildCandidateMime("a@b.co", e, `${urls.oneClick}>, <https://evil.example`), null);
});
