# Front-end security audit — 2026-11-12

Scope: `https://www.cognaitive.in` (Next.js on Vercel) and `https://job-screening-test.cognaitive.in`
(Cloudflare Worker + static assets), plus the Supabase surface they talk to (project `hrfecrushatspxxucwxb`).
No secret values or candidate data are recorded here.

Privacy handling is aligned with DPDP Act requirements as we understand them — this is not legal advice.

## Method

- Response headers checked with `curl -D -` on `/`, `/privacy`, `/admin`, `/api/apply`, a 404, and on the
  screening site `/`, `/admin`, `/api/preview`.
- All `/_next/static/*.js` chunks referenced by `/`, `/privacy`, `/admin` and the screening site's
  `index.html`, `app.js`, `admin.js` downloaded and grepped for `sb_secret`, `service_role`, JWT prefixes,
  `GATE_SECRET`, `TURNSTILE_SECRET`, `RESEND`, email addresses and the live gate secret (match count only).
- Source maps (`*.js.map`) requested for every chunk.
- Supabase `/auth/v1/settings` read with the public publishable key.
- SQL review of grants on `public.*` RPCs and the `site` / `screening` schemas.

## Results

| Check | www.cognaitive.in | job-screening-test |
| --- | --- | --- |
| Secrets / service keys in JS or HTML | none (only the publishable key) | none |
| Source maps public | no (403) | none shipped |
| HSTS | yes (2y) | yes (2y, includeSubDomains) |
| CSP | yes, `frame-ancestors 'none'`, `object-src 'none'` | strict: `default-src 'none'`, no inline script |
| X-Frame-Options / nosniff / COOP | yes | yes (+ CORP) |
| Referrer-Policy | strict-origin-when-cross-origin; `no-referrer` on `/applications/*` | no-referrer |
| Admin pages | `no-store`, `noindex` | `no-store`, `noindex` |
| Candidate PII in client bundles | none | none |

## Fixed in this change

1. **Screening link token moved out of the query string.** Links are now `/#app=<token>`; the fragment is
   never sent to Vercel, Cloudflare or Supabase logs. `app.js` stores it in `sessionStorage` and strips it
   from the address bar. Old `?app=` links still work and are stripped the same way.
2. **Gate secrets rotated** (site `SITE_GATE_SECRET` in Vercel production and the Worker `GATE_SECRET`).
   The DB now stores `gate_hash` + `gate_hash_prev` so future rotations have no downtime; `prev` is cleared
   after each rotation.
3. **Preview-environment `SITE_GATE_SECRET` removed.** Vercel preview deployments shared the production
   database; they can no longer call the gated RPCs.
4. **Admin preview is server-enforced.** `GET /api/preview` forwards the admin's Supabase JWT;
   `public.js_admin_preview` checks the admin allow-list (confirmed email required), is not executable by
   `anon`, never returns answer keys, and creates no attempt rows.
5. **robots.txt** now disallows `/admin` and `/api/`.
6. **Retention and erasure.** `site.purge_expired()` runs daily via pg_cron (`dpdp-retention-purge`) and
   erases applications and screening attempts older than `site.config.retention_months` (default 12).
   Admin "Erase candidate" removes both the application and the screening attempt; resume files are queued
   and deleted through the Storage API next time the site admin dashboard loads.
7. **Privacy notice** at `/privacy`, linked from the footer, the apply form consent and the screening consent.
8. **Billing tables locked down** (was R3; migration `20261112150000_billing_lockdown.sql`). `anon` has no
   privileges on `public.billing_*` and cannot execute `is_billing_admin`, `billing_current_plan` or
   `billing_set_updated_at`. `authenticated` keeps only what its RLS policies use (no TRUNCATE, which bypasses
   RLS). `is_billing_admin()` now requires a confirmed `auth.users` email, like `public.site_is_admin` /
   `screening.is_admin`, instead of trusting the JWT email claim. Verified: anon REST reads/writes/RPC → 401;
   a signed-in non-admin claiming the admin email sees nothing and cannot write or truncate; the confirmed
   admin can still read and write (tested in a rolled-back transaction).
9. **Public sign-up disabled** (was R4). Supabase Auth `disable_signup = true` via the Management API; email
   provider stays on so existing admins can sign in with a password. Verified: `/auth/v1/signup` and OTP
   `create_user` return 422 `signup_disabled`, no user was created.

## Remaining — action needed

| # | Item | Severity | Owner / step |
| --- | --- | --- | --- |
| R1 | Turnstile secret not rotated (no API scope available) | Medium | Cloudflare dashboard → Turnstile → widget → Rotate secret key; then `npx wrangler secret put TURNSTILE_SECRET` (in `apps/job-screening-test`) and `vercel env add TURNSTILE_SECRET_KEY production --sensitive --force`, redeploy. |
| R2 | Supabase DB password and secret API keys not rotated | Medium | Dashboard → Project Settings → Database → Reset password; API Keys → create new secret key, update any server that uses it, revoke the old one; disable legacy `anon`/`service_role` JWT keys if nothing uses them (the site uses the publishable key). |
| R3 | ~~Billing tables grant `anon` access; `is_billing_admin` trusts the JWT email~~ | Fixed | See fixed item 8. |
| R4 | ~~Public sign-up is enabled in Supabase Auth~~ | Fixed | See fixed item 9. New admins must be invited/created from the dashboard (Authentication → Users → Add user). |
| R5 | `/applications/<token>` status-page tokens appear in Vercel request logs | Low | Tokens are 256-bit and hashed at rest; consider a fragment-based status page or shorter log retention. |
| R6 | www CSP allows `'unsafe-inline'` and `'unsafe-eval'` for scripts | Low | Needed by current Next.js/3D tooling; move to nonces when feasible. |
| R7 | `access-control-allow-origin: *` on static www pages (Vercel default) | Info | No credentials or PII on those responses. |
| R8 | Enquiry form submissions have no automatic retention | Low | Decide a period and add them to `site.purge_expired()`. |
| R9 | Local `.env.local` still holds the old (now invalid) site gate secret | Info | Replace locally from Vercel (`vercel env pull`) when needed. |
| R10 | ~~Background-verification (stage 2/3) data and documents use the general 12-month retention~~ | Fixed | BGV retention confirmed by the owner on 12 Nov 2026; see "BGV retention" below. |
| R11 | `BGV_ENCRYPTION_KEY` has one backup (macOS Keychain) and no rotation procedure | Low | Keep a second offline backup; rotation needs a re-encrypt script (values carry a `v1.` prefix for this). |

## Staged candidate details (added 2026-11-12, later the same day)

Data collected in three stages; each stage is only reachable once the application reaches it.

| Stage | When | What | Where |
| --- | --- | --- | --- |
| 1 | Application form (everyone) | Highest qualification, current city, earliest joining date, New Delhi office 3 months yes/no, household income **range**, family members' relationship + occupation only, truthfulness declaration | `site.job_applications`; shown to admins (both dashboards, CSV), never on the candidate page |
| 2 | Status shortlisted or later | Two professional references; last employer, designation, employee ID, dates, reason for leaving, manager/HR contact, optional UAN (or "Fresher") | `site.application_references` |
| 3 | Offer accepted | Personal and parents'/spouse names, identity numbers, address history with police station and landlord/neighbour, family government/police/political affiliation, criminal/civil disclosures, physical details, two local references, documents | `site.application_verification`, `site.application_documents`, bucket `candidate-documents` |

Controls:

- **Gating in the database**: `site_candidate_*` RPCs check the application's effective stage; stage 2 needs
  shortlisted/offered/offer_accepted, stage 3 and documents need offer_accepted. Statuses `offered` (admin) and
  `offer_accepted` (candidate or admin) were added; a later screening review never downgrades an offer.
- **Second factor for stage 2/3**: the status-page token alone shows only the timeline. The candidate must
  confirm the email they applied with to get a 2-hour session (`__Host-` cookie, httpOnly, Secure,
  SameSite=Strict; only its SHA-256 is stored). Logins are rate-limited per IP.
- **Encryption**: PAN, passport, Voter ID, DL and UAN are AES-256-GCM encrypted in the Next.js server with
  `BGV_ENCRYPTION_KEY` (Vercel sensitive env; backup in the macOS Keychain; never in git). The AAD binds each
  value to its application and field, so ciphertext can't be moved between rows. The database rejects
  anything that isn't ciphertext-shaped. Admin "reveal" decrypts one field on demand and is logged in
  `site.sensitive_access_log`. Candidates never get ciphertext back ("on file — leave blank to keep").
- **Aadhaar**: last 4 digits only; 12-digit input is rejected by the form, the API and the database, and
  free-text fields reject Aadhaar-like 12-digit runs.
- **Documents**: private bucket, PDF/JPG/PNG only (checked by magic bytes on the server and by bucket MIME
  rules), 4 MB each, random 128-bit names, max 5 per type / 30 per application. Admins open them with
  60-second signed URLs. Candidates can upload only into a 10-minute slot created by the gated RPC.
- **Deletion** (periods: see "BGV retention" below): erase (admin "Erase candidate") and the daily retention job cascade to stage 2/3 rows,
  sessions and document rows; document and resume files are queued and deleted through the Storage API by
  the daily Vercel Cron `/api/cron/purge-files` (Bearer `CRON_SECRET`), the admin dashboard and candidate
  document removal. The publishable key may delete only queued files and can see them only during a
  Storage delete (`storage.operation()`), never list or download them.
- **No PII in URLs, logs or browser storage**: forms post JSON/multipart bodies; API errors are generic codes;
  server logs carry only error codes; nothing is written to localStorage.
- **Scope**: the purpose stated for family details is exactly "to understand the candidate's background as
  part of hiring". Family names, ages, individual incomes, the exact income figure and the questionnaire's
  "primary source of family income" were deliberately not collected.

Tests: `supabase/tests/candidate_stages.sql` (gating, Aadhaar rejection, ciphertext-only columns,
anon/non-admin denial, locks, erase and retention cascade, storage policy scope) and
`scripts/check-candidate-stages.mjs` (browser end to end incl. phone scrolling, admin reveal, signed URLs,
erase removing files from Storage).

### BGV retention (confirmed by the owner on 12 Nov 2026)

Migration `20261112200000_bgv_retention.sql`; enforced by the daily `site.purge_expired()`.

- **Not hired** (status `rejected` at any stage, or `offer_declined` for a declined/withdrawn offer or a
  candidate who never joined): stage 2/3 rows and documents are deleted 90 days after the decision
  (`status_changed_at`, stamped by a trigger whenever the status changes). Stage 1 (the application) keeps
  the general 12-month rule. Candidates can decline from their page; admins can set either status.
- **Hired** (status `joined`, admin-set): never deleted automatically while `employment_ended_at` is empty;
  the application, screening attempts, stage 2/3 rows and documents are deleted 12 months after
  `employment_ended_at` (admin-editable, joined only).
- Deleted document rows queue their files; the daily cron `/api/cron/purge-files` removes them from Storage.
  The admin dashboard shows the computed "BGV data deleted on" date per candidate. "Erase candidate" is
  unchanged and removes everything on request.
- Tests in `supabase/tests/candidate_stages.sql`: rejected 91 days ago (stage 2/3 + documents deleted,
  application kept), rejected 89 days ago (kept), joined with no end date and applied 14 months ago
  (nothing deleted, incl. the screening attempt), joined and left 13 months ago (everything deleted).

## Candidate emails (added 2026-11-13)

Migration `20261113120000_candidate_emails.sql`; details in `docs/email-sending.md`.

- **What is sent**: an application confirmation right after applying (private application link and screening
  login) and one reminder ~30 days before each scheduled deletion (date and what is deleted; no private link).
  Fixed templates only; name and role title are HTML-escaped; no tracking pixels or third-party assets.
- **Data use**: the candidate's stored name, email, role title and computed deletion date, read by gated
  RPCs (`site_email_welcome_target`, `site_email_reminders_due`) with the server-only gate secret. The welcome
  lookup only answers within 15 minutes of the application. Recipients are never taken from a request.
  The plaintext application token is used in memory at apply time only. Google Workspace (Gmail) processes
  the message; the privacy notice lists it and has an "Emails we send" section.
- **New Gmail scope**: `https://www.googleapis.com/auth/gmail.send` (domain-wide delegation for client
  `111799593006310220439`, alongside `gmail.insert`). Each call requests only the scope it needs.
- **New secret**: `EMAIL_UNSUBSCRIBE_SECRET` (HMAC key for unsubscribe links). Vercel production env,
  sensitive; backup in macOS Keychain item `cognaitive-email-unsubscribe-secret`; never printed or in git.
- **Opt-out**: `/email/unsubscribe` (GET shows a button, POST mutates; RFC 8058 one-click accepted). The
  HMAC-signed token binds the application id and purpose and carries no email address; tampered or foreign
  tokens are rejected before any database call. Stored as `email_opt_out_at`; suppresses all candidate emails
  to that address; shown in the admin dashboard. New columns (`email_opt_out_at`, `reminded_*_at`) live on
  `site.job_applications`, so erase and retention remove them with the row.
- **Logs**: `[mail]` errors are logged with email addresses redacted and without tokens or names.
- Tests: `tests/candidate-emails.test.mjs` (escaping, header injection, unsubscribe headers, token tamper)
  and `supabase/tests/candidate_emails.sql` (reminder selection, once per kind, opt-out, joined without end
  date, gate required, admin flag, erase).

| # | Item | Severity | Owner / step |
| --- | --- | --- | --- |
| R12 | `gmail.send` lets the site-mailer SA send as any domain mailbox via DWD | Low | Mitigated by the production-only federation condition and fixed sender/recipients in code. Remove the scope under Manage Domain Wide Delegation to stop candidate emails. |
| R13 | The screening (Worker) dashboard does not show the email opt-out | Info | Shown on the site admin dashboard only. |

## Data handling summary

- Candidate PII lives only in Supabase private schemas (`site`, `screening`), reached through
  `SECURITY DEFINER` RPCs; nothing is exposed to `anon` directly.
- Access/application tokens are random 256-bit values stored as SHA-256 hashes; IPs are stored only as a
  keyed hash for rate limiting.
- Secrets are held in Vercel (sensitive env), Cloudflare Worker secrets, and the macOS Keychain; none are in git.
- Confirmed by the owner (2026-11-12): 12-month retention, screening pass mark 70%, grievance contact
  complain@cognaitive.in (changed from parthsagar@cognaitive.in on 2026-11-12; general enquiries go to
  enquiry@cognaitive.in).
