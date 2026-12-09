// Fixed candidate email templates and their MIME encoding. Values that come from candidates or admins (name,
// role title) are HTML-escaped in the HTML part and stay plain in the text part. Headers carry only fixed
// strings, the validated recipient, the RFC 2047-encoded Subject and the signed unsubscribe URL.

const SITE = "https://www.cognaitive.in";
const FROM = "Cognaitive <enquiry@cognaitive.in>";
const CONTACT = "enquiry@cognaitive.in";
const GRIEVANCE = "complain@cognaitive.in";
// '_' is outside the base64 alphabet, so the boundary can never occur inside a part.
const BOUNDARY = "cognaitive_alt_part";
const EMAIL = /^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/;

export type RenderedEmail = { subject: string; text: string; html: string };
export type ReminderKind = "application" | "bgv" | "joined";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]);
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
const firstName = (name: string) => oneLine(name).slice(0, 120) || "there";

export function unsubscribeUrls(token: string) {
  const t = encodeURIComponent(token);
  return { page: `${SITE}/email/unsubscribe?t=${t}`, oneClick: `${SITE}/api/email/unsubscribe?t=${t}` };
}

/** "2026-12-13" -> "13 December 2026". */
export function formatDeleteDate(isoDate: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${isoDate.slice(0, 10)}T00:00:00Z`));
}

/** created_at + 5 days (ISO) -> "13 December 2026" in Asia/Kolkata. */
export function formatExpiryDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

/** Exact expiry instant: registration created_at + 5 full days. */
export function screeningExpiresAt(createdAt: Date | string = new Date()): Date {
  const d = new Date(createdAt);
  return new Date(d.getTime() + 5 * 24 * 60 * 60 * 1000);
}

const font = "font-family:Arial,Helvetica,sans-serif;";
const link = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="color:#0e7490;text-decoration:underline;">${escapeHtml(label)}</a>`;
const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;"><tr>` +
  `<td style="border-radius:6px;background:#0e7490;"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 22px;${font}` +
  `font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:6px;">${escapeHtml(label)}</a></td></tr></table>` +
  `<p style="margin:0 0 16px;font-size:12px;color:#6b7280;word-break:break-all;">${link(href, href)}</p>`;
const p = (html: string) => `<p style="margin:0 0 16px;">${html}</p>`;

function layout(preheader: string, body: string, unsubscribeUrl: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>Cognaitive</title></head>
<body style="margin:0;padding:0;background:#f4f5f7;">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6ea;border-radius:8px;">
<tr><td style="padding:24px 28px 4px;${font}font-size:22px;font-weight:bold;color:#0b1220;">cogn<span style="color:#0891b2;">·ai·</span>tive</td></tr>
<tr><td style="padding:12px 28px 12px;${font}font-size:15px;line-height:1.6;color:#1f2937;">
${body}
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr>
<td style="padding:16px 28px;${font}font-size:12px;line-height:1.6;color:#6b7280;">
Cognaitive &middot; New Delhi, India &middot; ${link(`${SITE}/privacy`, "Privacy notice")} &middot; Grievance officer: ${link(`mailto:${GRIEVANCE}`, GRIEVANCE)}<br>
You are receiving this because you applied for a job at Cognaitive. ${link(unsubscribeUrl, "Unsubscribe from these emails")}.
</td></tr></table>
</td></tr></table>
</body></html>
`;
}

const textFooter = (unsubscribeUrl: string) =>
  `--\nCognaitive, New Delhi, India\nPrivacy notice: ${SITE}/privacy\nGrievance officer: ${GRIEVANCE}\n` +
  `You are receiving this because you applied for a job at Cognaitive. Unsubscribe: ${unsubscribeUrl}\n`;

export function welcomeEmail(v: {
  name: string;
  jobTitle: string;
  applicationUrl: string;
  screeningUrl: string | null;
  expiresAt: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const name = firstName(v.name);
  const role = oneLine(v.jobTitle).slice(0, 160);
  const expires = formatExpiryDate(v.expiresAt);
  const expiryNote =
    `Your private application link and screening login expire on <strong>${escapeHtml(expires)}</strong> ` +
    `(5 full days after you applied). After that you cannot start a new screening attempt. ` +
    `If you already started or submitted the test before then, you can still view your progress on your application page.`;
  const expiryText =
    `Your private application link and screening login expire on ${expires} ` +
    `(5 full days after you applied). After that you cannot start a new screening attempt. ` +
    `If you already started or submitted the test before then, you can still view your progress on your application page.`;
  const html = [
    p(`Hi ${escapeHtml(name)},`),
    p(`Greetings from the Cognaitive team, and thank you for applying for the <strong>${escapeHtml(role)}</strong> role. We have received your application and will review it carefully.`),
    p("Your private application page shows where your application stands. It is also where you will add any further details we ask for later:"),
    button(v.applicationUrl, "View your application"),
    ...(v.screeningUrl
      ? [
        p("<strong>Screening test.</strong> This role has a short online screening test. Log in with your unique link and confirm the email you applied with:"),
        button(v.screeningUrl, "Log in to the screening test"),
        p("You get one attempt. <strong>Leaving the test tab or window during the test voids the attempt</strong>, so set aside uninterrupted time before you start."),
        p("If you have not taken the test after about 3 days, we will send one reminder email."),
      ]
      : []),
    p(expiryNote),
    `<p style="margin:0 0 16px;padding:12px 14px;background:#fff7e6;border-left:3px solid #f59e0b;">` +
      `<strong>Keep these links private.</strong> They are unique to your application; please don't share or forward them. We will never ask you for them.</p>`,
    p(`Questions? Reply to this email or write to ${link(`mailto:${CONTACT}`, CONTACT)}.`),
    p("Best wishes,<br>The Cognaitive team"),
  ].join("\n");
  const text = [
    `Hi ${name},`,
    "",
    `Greetings from the Cognaitive team, and thank you for applying for the ${role} role. We have received your application and will review it carefully.`,
    "",
    "Your private application page shows where your application stands. It is also where you will add any further details we ask for later:",
    v.applicationUrl,
    "",
    ...(v.screeningUrl
      ? [
        "Screening test: this role has a short online screening test. Log in with your unique link and confirm the email you applied with:",
        v.screeningUrl,
        "You get one attempt. Leaving the test tab or window during the test voids the attempt, so set aside uninterrupted time before you start.",
        "If you have not taken the test after about 3 days, we will send one reminder email.",
        "",
      ]
      : []),
    expiryText,
    "",
    "Keep these links private. They are unique to your application; please don't share or forward them. We will never ask you for them.",
    "",
    `Questions? Reply to this email or write to ${CONTACT}.`,
    "",
    "Best wishes,",
    "The Cognaitive team",
    "",
    textFooter(v.unsubscribeUrl),
  ].join("\n");
  return {
    subject: `Your application to Cognaitive - ${role}`,
    text,
    html: layout(`Thanks for applying for ${role}. Your private application link is inside.`, html, v.unsubscribeUrl),
  };
}

/** Reminder ~3 days after apply when the screening test has not been started. */
export function testReminderEmail(v: {
  name: string;
  jobTitle: string;
  applicationUrl: string | null;
  screeningUrl: string | null;
  expiresAt: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const name = firstName(v.name);
  const role = oneLine(v.jobTitle).slice(0, 160);
  const expires = formatExpiryDate(v.expiresAt);
  const hasLinks = Boolean(v.applicationUrl && v.screeningUrl);
  const html = [
    p(`Hi ${escapeHtml(name)},`),
    p(`This is a reminder from the Cognaitive team. You applied for the <strong>${escapeHtml(role)}</strong> role and have not yet taken the screening test.`),
    p(`Please complete it soon. Your screening login and private application link expire on <strong>${escapeHtml(expires)}</strong> (5 full days after you applied). After that you cannot start a new attempt.`),
    ...(hasLinks
      ? [
        button(v.screeningUrl!, "Log in to the screening test"),
        p(`Your private application page: ${link(v.applicationUrl!, v.applicationUrl!)}`),
      ]
      : [
        p(`Please open the confirmation email we sent when you applied (it has your private links), or write to ${link(`mailto:${CONTACT}`, CONTACT)} from the address you applied with if you need help.`),
      ]),
    p("You get one attempt. Leaving the test tab or window during the test voids the attempt."),
    `<p style="margin:0 0 16px;padding:12px 14px;background:#fff7e6;border-left:3px solid #f59e0b;">` +
      `<strong>Keep these links private.</strong> They are unique to your application; please don't share or forward them.</p>`,
    p(`Questions? Reply to this email or write to ${link(`mailto:${CONTACT}`, CONTACT)}.`),
    p("Best wishes,<br>The Cognaitive team"),
  ].join("\n");
  const text = [
    `Hi ${name},`,
    "",
    `This is a reminder from the Cognaitive team. You applied for the ${role} role and have not yet taken the screening test.`,
    "",
    `Please complete it soon. Your screening login and private application link expire on ${expires} (5 full days after you applied). After that you cannot start a new attempt.`,
    "",
    ...(hasLinks
      ? [
        "Log in to the screening test:",
        v.screeningUrl!,
        "",
        "Your private application page:",
        v.applicationUrl!,
        "",
      ]
      : [
        `Please open the confirmation email we sent when you applied (it has your private links), or write to ${CONTACT} from the address you applied with if you need help.`,
        "",
      ]),
    "You get one attempt. Leaving the test tab or window during the test voids the attempt.",
    "",
    "Keep these links private. They are unique to your application; please don't share or forward them.",
    "",
    `Questions? Reply to this email or write to ${CONTACT}.`,
    "",
    "Best wishes,",
    "The Cognaitive team",
    "",
    textFooter(v.unsubscribeUrl),
  ].join("\n");
  return {
    subject: "Reminder - complete your Cognaitive screening test",
    text,
    html: layout(`Reminder: complete your Cognaitive screening test before ${expires}.`, html, v.unsubscribeUrl),
  };
}

const WHAT: Record<ReminderKind, (role: string) => { text: string; extra?: string }> = {
  application: (role) => ({
    text: `your application for the ${role} role and everything linked to it: your application form, resume, screening-test results, and any references, verification details and documents you shared`,
  }),
  joined: (role) => ({
    text: `your hiring records from the ${role} role: your application form, resume, screening-test results, references, verification details and documents`,
  }),
  bgv: (role) => ({
    text: `the references, previous-employment details, background-verification details and documents you shared for the ${role} role`,
    extra: "Your application form and screening-test results are deleted separately, on the schedule in our privacy notice.",
  }),
};

export function rejectionEmail(v: {
  name: string;
  jobTitle: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const name = firstName(v.name);
  const role = oneLine(v.jobTitle).slice(0, 160);
  const jobsUrl = `${SITE}/jobs`;
  const html = [
    p(`Hi ${escapeHtml(name)},`),
    p(`Thank you for applying for the <strong>${escapeHtml(role)}</strong> role at Cognaitive, and for taking the time to complete the screening test.`),
    p("After review, we will not be moving forward with your application this time."),
    p(`Please keep an eye on ${link(jobsUrl, "www.cognaitive.in/jobs")} for future openings that may be a better fit.`),
    p(`Questions? Reply to this email or write to ${link(`mailto:${CONTACT}`, CONTACT)}.`),
    p("Best wishes,<br>The Cognaitive team"),
  ].join("\n");
  const text = [
    `Hi ${name},`,
    "",
    `Thank you for applying for the ${role} role at Cognaitive, and for taking the time to complete the screening test.`,
    "",
    "After review, we will not be moving forward with your application this time.",
    "",
    `Please keep an eye on ${jobsUrl} for future openings that may be a better fit.`,
    "",
    `Questions? Reply to this email or write to ${CONTACT}.`,
    "",
    "Best wishes,",
    "The Cognaitive team",
    "",
    textFooter(v.unsubscribeUrl),
  ].join("\n");
  return {
    subject: `Update on your Cognaitive application - ${role}`,
    text,
    html: layout(`An update on your Cognaitive application for ${role}.`, html, v.unsubscribeUrl),
  };
}

export function reminderEmail(v: {
  name: string;
  jobTitle: string;
  kind: ReminderKind;
  deleteOn: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const name = firstName(v.name);
  const role = oneLine(v.jobTitle).slice(0, 160);
  const date = formatDeleteDate(v.deleteOn);
  const what = WHAT[v.kind](role);
  const html = [
    p(`Hi ${escapeHtml(name)},`),
    p(`This is a reminder from the Cognaitive team. Under our data-retention policy, we will delete ${escapeHtml(what.text)} on <strong>${escapeHtml(date)}</strong>.`),
    ...(what.extra ? [p(escapeHtml(what.extra))] : []),
    p("You don't need to do anything."),
    p(`If you would like it deleted sooner, or would like a copy of your data before then, email ${link(`mailto:${GRIEVANCE}`, GRIEVANCE)} from the address you applied with.`),
    p(`Our ${link(`${SITE}/privacy`, "privacy notice")} explains what we keep and for how long.`),
    p("Best wishes,<br>The Cognaitive team"),
  ].join("\n");
  const text = [
    `Hi ${name},`,
    "",
    `This is a reminder from the Cognaitive team. Under our data-retention policy, we will delete ${what.text} on ${date}.`,
    ...(what.extra ? ["", what.extra] : []),
    "",
    "You don't need to do anything.",
    "",
    `If you would like it deleted sooner, or would like a copy of your data before then, email ${GRIEVANCE} from the address you applied with.`,
    "",
    `Our privacy notice explains what we keep and for how long: ${SITE}/privacy`,
    "",
    "Best wishes,",
    "The Cognaitive team",
    "",
    textFooter(v.unsubscribeUrl),
  ].join("\n");
  return {
    subject: `Your data with Cognaitive will be deleted on ${date}`,
    text,
    html: layout(`Reminder: scheduled deletion on ${date}.`, html, v.unsubscribeUrl),
  };
}

/** Invite to set a portal password (onboarding + payslips). */
export function portalInviteEmail(v: {
  name: string;
  jobTitle: string;
  setPasswordUrl: string;
  expiresAt: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const name = firstName(v.name);
  const role = oneLine(v.jobTitle).slice(0, 160);
  const expires = formatExpiryDate(v.expiresAt);
  const html = [
    p(`Hi ${escapeHtml(name)},`),
    p(`Welcome to Cogn'AI'tive. Set a password for your employee portal so you can open onboarding and payslips for the <strong>${escapeHtml(role)}</strong> role.`),
    button(v.setPasswordUrl, "Set your portal password"),
    p(`This link expires on <strong>${escapeHtml(expires)}</strong>. Use the email address you applied with.`),
    p(`Document uploads still use your private application link from earlier emails.`),
    p(`Questions? Write to ${link(`mailto:${CONTACT}`, CONTACT)}.`),
    p("Best wishes,<br>The Cognaitive team"),
  ].join("\n");
  const text = [
    `Hi ${name},`,
    "",
    `Welcome to Cogn'AI'tive. Set a password for your employee portal so you can open onboarding and payslips for the ${role} role.`,
    v.setPasswordUrl,
    "",
    `This link expires on ${expires}. Use the email address you applied with.`,
    "Document uploads still use your private application link from earlier emails.",
    "",
    `Questions? Write to ${CONTACT}.`,
    "",
    "Best wishes,",
    "The Cognaitive team",
    "",
    textFooter(v.unsubscribeUrl),
  ].join("\n");
  return {
    subject: "Set your Cognaitive portal password",
    text,
    html: layout("Set your Cognaitive portal password.", html, v.unsubscribeUrl),
  };
}

/** Sent after the employee sets a portal password: how to sign in next time. */
export function portalLoginReadyEmail(v: {
  name: string;
  jobTitle: string;
  loginUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const name = firstName(v.name);
  const role = oneLine(v.jobTitle).slice(0, 160);
  const html = [
    p(`Hi ${escapeHtml(name)},`),
    p(`Your Cogn'AI'tive employee portal password is set for the <strong>${escapeHtml(role)}</strong> role.`),
    p(`Use the email address you applied with, and the password you just created, to sign in anytime:`),
    button(v.loginUrl, "Open employee portal login"),
    p(`Bookmark this page for onboarding and payslips. Keep your password private.`),
    p(`Questions? Write to ${link(`mailto:${CONTACT}`, CONTACT)}.`),
    p("Best wishes,<br>The Cognaitive team"),
  ].join("\n");
  const text = [
    `Hi ${name},`,
    "",
    `Your Cogn'AI'tive employee portal password is set for the ${role} role.`,
    "Use the email address you applied with, and the password you just created, to sign in anytime:",
    v.loginUrl,
    "",
    "Bookmark this page for onboarding and payslips. Keep your password private.",
    "",
    `Questions? Write to ${CONTACT}.`,
    "",
    "Best wishes,",
    "The Cognaitive team",
    "",
    textFooter(v.unsubscribeUrl),
  ].join("\n");
  return {
    subject: "Your Cognaitive employee portal login",
    text,
    html: layout("Your Cognaitive employee portal login.", html, v.unsubscribeUrl),
  };
}

/** Offer letter notice with stipend confirmation and links. */
export function offerLetterEmail(v: {
  name: string;
  jobTitle: string;
  stipendInr: number;
  applicationUrl: string | null;
  portalInviteUrl: string | null;
  unsubscribeUrl: string;
}): RenderedEmail {
  const name = firstName(v.name);
  const role = oneLine(v.jobTitle).slice(0, 160);
  const stipend = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v.stipendInr);
  const html = [
    p(`Hi ${escapeHtml(name)},`),
    p(`We are pleased to offer you the <strong>${escapeHtml(role)}</strong> internship at Cogn'AI'tive.`),
    p(`Monthly stipend: <strong>${escapeHtml(stipend)}</strong>. Full terms are in the offer letter your hiring contact shared, and on your application page once you accept.`),
    ...(v.applicationUrl ? [button(v.applicationUrl, "Open your application / accept offer")] : []),
    ...(v.portalInviteUrl
      ? [p("After accepting, set a portal password to view onboarding and payslips:"), button(v.portalInviteUrl, "Set portal password")]
      : []),
    p(`Questions? Write to ${link(`mailto:${CONTACT}`, CONTACT)}.`),
    p("Best wishes,<br>The Cognaitive team"),
  ].join("\n");
  const text = [
    `Hi ${name},`,
    "",
    `We are pleased to offer you the ${role} internship at Cogn'AI'tive.`,
    `Monthly stipend: ${stipend}.`,
    "",
    ...(v.applicationUrl ? ["Open your application / accept offer:", v.applicationUrl, ""] : []),
    ...(v.portalInviteUrl ? ["Set portal password:", v.portalInviteUrl, ""] : []),
    `Questions? Write to ${CONTACT}.`,
    "",
    "Best wishes,",
    "The Cognaitive team",
    "",
    textFooter(v.unsubscribeUrl),
  ].join("\n");
  return {
    subject: `Your Cognaitive offer - ${role}`,
    text,
    html: layout(`Your Cognaitive offer for ${role}.`, html, v.unsubscribeUrl),
  };
}

/** RFC 2047 encoded-words of at most 45 bytes each, on one line. */
function encodeHeader(value: string): string {
  const words: string[] = [];
  let cur = "";
  for (const ch of oneLine(value)) {
    if (Buffer.byteLength(cur + ch) > 45) {
      words.push(cur);
      cur = "";
    }
    cur += ch;
  }
  if (cur) words.push(cur);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, "utf8").toString("base64")}?=`).join(" ");
}

const base64Lines = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");

/** multipart/alternative message with one-click unsubscribe headers, or null if an input is unsafe. */
export function buildCandidateMime(to: string, email: RenderedEmail, oneClickUnsubscribeUrl: string): string | null {
  if (!EMAIL.test(to) || to.length > 320) return null;
  if (!/^https:\/\/www\.cognaitive\.in\/[\x21-\x7e]+$/.test(oneClickUnsubscribeUrl) || /[<>,]/.test(oneClickUnsubscribeUrl)) return null;
  return [
    `From: ${FROM}`,
    `To: ${to}`,
    `Reply-To: ${CONTACT}`,
    `Subject: ${encodeHeader(email.subject)}`,
    `List-Unsubscribe: <${oneClickUnsubscribeUrl}>, <mailto:${CONTACT}?subject=unsubscribe>`,
    "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${BOUNDARY}"`,
    "",
    `--${BOUNDARY}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(email.text),
    `--${BOUNDARY}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(email.html),
    `--${BOUNDARY}--`,
    "",
  ].join("\r\n");
}
