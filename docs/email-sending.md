# Email sending (Gmail API, keyless)

Two kinds of email leave the site, both through the Gmail API as `parthsagar@cognaitive.in` with
`From: Cognaitive <enquiry@cognaitive.in>`:

| Email | Recipient | Gmail call | Scope |
| --- | --- | --- | --- |
| New-enquiry alert (contact form) | `enquiry@cognaitive.in` (fixed) | `users.messages.insert` (labels `INBOX`, `UNREAD`) | `gmail.insert` |
| Candidate emails: application confirmation, screening reminder, rejection update, deletion reminder | the candidate's address **as stored on their application**, looked up by application id on the server | `users.messages.send` | `gmail.send` |

Each call requests a token with only the scope it needs. Sending is best-effort: the enquiry or application
is saved to Supabase first (the source of truth), email failure never fails the request, and errors are
logged server-side as `[mail] ...` without tokens or email addresses.

## How it works

No API key or service-account key exists anywhere. In `src/lib/mailer.ts`, the production function:

1. Gets its short-lived Vercel OIDC token (`@vercel/oidc`).
2. Exchanges it at Google STS via workload identity federation: GCP project `emails-514511` (number `64926548163`), pool
   `vercel`, provider `vercel-cognaitive` (issuer `https://oidc.vercel.com/pscognaitive-6909s-projects`).
   The provider's condition only accepts
   `assertion.sub == 'owner:pscognaitive-6909s-projects:project:cognaitive:environment:production'`,
   so previews, development and other Vercel projects cannot get a token.
3. Uses that federated token to call IAM Credentials `signJwt` as `site-mailer@emails-514511.iam.gserviceaccount.com`.
   Only that federated principal holds `roles/iam.workloadIdentityUser` and
   `roles/iam.serviceAccountTokenCreator`, on that service account only. The SA has no keys and no project roles.
4. Exchanges the signed JWT (subject `parthsagar@cognaitive.in`, scope `gmail.insert` **or** `gmail.send`,
   10-minute lifetime) for an access token. This relies on domain-wide delegation configured in the Workspace
   Admin console. Tokens are reused for up to 5 minutes within a warm function instance.
5. Enquiry alerts are inserted into that mailbox via `gmail/v1/users/me/messages` with labels `INBOX` and `UNREAD`.
   `enquiry@` is an alias of the same mailbox, so `messages/send` would be a self-send that Gmail files
   under Sent only and never shows in the inbox.
6. Candidate emails are sent via `gmail/v1/users/me/messages/send`.

Enquiry alerts: sender, From and recipient are hard-coded. User input only goes into the message body,
which is base64-encoded. The only header taken from input is `Reply-To` (the submitter's validated email,
with control characters stripped). Rate limiting is the existing per-IP limit in the database.

## Candidate emails

Templates: `src/lib/candidate-emails.ts` (fixed text; screenshots with fake data in
`docs/screenshots/email-*.png`, including `email-rejection.png`). `multipart/alternative` with a plain-text and a light inline-CSS HTML part;
no images, tracking pixels or third-party assets. The candidate's name and the role title are HTML-escaped in
the HTML part and plain in the text part. Headers: fixed `From`, `Reply-To: enquiry@cognaitive.in`, the
validated stored recipient, an RFC 2047-encoded `Subject` (control characters removed first), and

```
List-Unsubscribe: <https://www.cognaitive.in/api/email/unsubscribe?t=<signed token>>, <mailto:enquiry@cognaitive.in?subject=unsubscribe>
List-Unsubscribe-Post: List-Unsubscribe=One-Click
```

1. **Application confirmation** (`sendWelcomeEmail`, `src/lib/candidate-mail.ts`): sent by `/api/apply`
   after the response (`after()`), once the application row exists. The recipient comes from
   `site_email_welcome_target(gate, id)`, which only answers for an application created in the last
   15 minutes whose address has not opted out. The email carries the candidate's private application link
   (`/applications/<token>`) and, if the role has a test, the screening login (`<screening_url>/#app=<token>`).
   It states that both links expire **5 full days after registration** (`site.job_applications.created_at +
   interval '5 days'`). After that `/applications/<token>` shows an expired message when the candidate is
   still early-stage with no screening attempt; screening `/api/start` refuses new starts with `link_expired`
   (in-progress resume still works). If they already started or submitted before expiry, the candidate page
   keeps working as today. At apply time the www server also stores `tracking_token_encrypted` (AES-GCM with
   `BGV_ENCRYPTION_KEY`, AAD bound to the tracking hash + field `trackingToken`) so later reminder emails can
   include deep links; plaintext is never logged and is erased with the row.
2. **Screening reminder** (`sendDueTestReminders`, template `testReminderEmail`): daily Vercel Cron
   `/api/cron/test-reminders` (05:00 UTC = 10:30 IST, Bearer `CRON_SECRET`), up to 40 per run. Selects
   applications whose `created_at` falls in **[now() - 84h, now() - 60h]** (3 days +/- 12 hours), role has a
   screening URL, no screening attempt yet (`in_progress` / `submitted` / `voided` / `expired` skips), not
   opted out, not yet stamped (`test_reminder_sent_at`), link not yet expired, status not
   `rejected` / `offer_declined` / `joined`. Subject: `Reminder - complete your Cognaitive screening test`
   (ASCII hyphen). Decrypts `tracking_token_encrypted` server-side for deep links when present; otherwise asks
   them to open the welcome email or write to enquiry@. Stamp only after a successful send. List-Unsubscribe
   headers as usual. Screenshots: `docs/screenshots/email-test-reminder.png` (fake data).
3. **Rejection update** (`sendRejectionEmail`, template `rejectionEmail`): one polite "not moving forward"
   email per application. Subject: `Update on your Cognaitive application - <role>` (ASCII hyphen). No score,
   section breakdown, void/cheat signals, or harsh language. Body thanks them, says we will not move forward
   this time, points at `https://www.cognaitive.in/jobs`, and includes the usual privacy + unsubscribe footer.
   Triggers (shared idempotency via `site.job_applications.rejected_email_sent_at`):
   - Screening Worker: when `js_submit` finishes a linked attempt below `pass_pct` (default 70%), the response
     includes `rejectionApplicationId`; the Worker `waitUntil`s `POST /api/email/rejection` with
     `Authorization: Bearer $EMAIL_HOOK_SECRET` (same value as Vercel `CRON_SECRET`). If the secret is unset
     (local / live-e2e), the Worker skips the hook so tests never email real people.
   - www admin: after `site_admin_set_application` to `rejected`, the dashboard POSTs the same route with the
     admin session JWT (`site_is_admin`).
   - Screening admin reject sync: setting review to `rejected` updates application status; the Vercel Cron
     `/api/cron/rejection-emails` (daily with retention reminders, 04:45 UTC) picks it up.
   - Voided attempts do **not** auto-trigger this email (voided is not a scored fail). An admin reject still can.
   Lookup: `site_email_rejection_target` / batch `site_email_rejections_due`. Stamp only after a successful
   send (`site_email_rejection_sent`), so failures retry. Opt-out and missing email skip the send.
4. **Deletion reminder** (`sendRetentionReminders`): daily Vercel Cron `/api/cron/retention-reminders`
   (04:30 UTC = 10:00 IST, Bearer `CRON_SECRET`), up to 40 per run. `site.email_reminders_due()` selects
   deletions 27–30 days away that have not been reminded for that kind, skipping opted-out addresses.
   Dates come from the same SQL as the admin "BGV data deleted on" date (`site.app_delete_on` /
   `site.bgv_delete_on`):

   | Kind | Deleted | Deletion date | Reminder |
   | --- | --- | --- | --- |
   | `application` | whole application (form, resume, screening, stage 2/3, documents) | applied + 12 months (not joined) | ~11 months after applying |
   | `bgv` | stage 2/3 rows and documents | not-hired decision + 90 days, if earlier than the above and such data exists | day 60 after the decision |
   | `joined` | everything | employment end + 12 months; none while employed | ~11 months after leaving |

   A sent reminder is stamped (`reminded_application_at` / `reminded_bgv_at` / `reminded_joined_at`) so it
   goes out once. A failed send is not stamped and is retried on the next three daily runs. A new decision
   or employment end date resets the matching stamp. Reminders never include the private application link.
   Deletion runs on schedule (`site.purge_expired()`) regardless of reminders or opt-out.

**Opt-out**: `/email/unsubscribe?t=<token>` shows a confirmation button (GET never changes anything); the
button and RFC 8058 one-click POSTs go to `/api/email/unsubscribe`, which verifies the token and sets
`site.job_applications.email_opt_out_at`. The token is `<application id>.<HMAC-SHA256>` over a fixed purpose
string and the id, keyed with `EMAIL_UNSUBSCRIBE_SECRET`; it contains no email address and can only opt that
application out. An opt-out suppresses all candidate emails to that address (any application). The admin
dashboard shows "Emails: opted out". Erase and retention delete the columns with the row.

## Config

Vercel **Production** env vars `GCP_PROJECT_NUMBER`, `GCP_WIF_POOL_ID`, `GCP_WIF_PROVIDER_ID`,
`GCP_MAILER_SA_EMAIL` (identifiers, not secrets) and `EMAIL_UNSUBSCRIBE_SECRET` (secret, sensitive; backup
in the macOS Keychain item `cognaitive-email-unsubscribe-secret`). If a GCP variable is missing, sending is
skipped; without the unsubscribe secret, candidate emails are skipped (never sent without an opt-out).
Rotating the secret invalidates unsubscribe links in emails already sent (the mailto fallback still works).
GCP setup is scripted in `scripts/setup-gmail-mailer.sh` and can be re-run safely. It was run with
`PROJECT_ID=emails-514511`, the user's own dedicated 'Emails' project in the cognaitive.in organization.

## Domain-wide delegation (Workspace super admin)

admin.google.com → Security → Access and data control → API controls → Manage Domain Wide Delegation
→ site-mailer's client ID `111799593006310220439`
(`gcloud iam service-accounts describe site-mailer@emails-514511.iam.gserviceaccount.com --project=emails-514511 --format='value(uniqueId)'`)
→ Edit → OAuth scopes exactly

```
https://www.googleapis.com/auth/gmail.insert,https://www.googleapis.com/auth/gmail.send
```

→ Authorise. Until `gmail.send` is added, candidate emails fail at the token step (logged as
`[mail] candidate email failed: oauth token failed: HTTP 401 ...`); applications are unaffected and
reminders are retried on later runs.

DWD lets this service account add messages to, and send as, any mailbox in the domain (it cannot read mail).
The safeguards are:

- Only the production deployment of this Vercel project can act as the service account.
- The code fixes the sender (`parthsagar@cognaitive.in`) and From; recipients are the enquiry inbox or an
  address stored on an application, never one taken from a request.
- Candidate emails use fixed templates only.
- No key exists that could leak.

## Revoke

Do any one of these to stop sending immediately:

- Remove the site-mailer entry under Manage Domain Wide Delegation (or just the `gmail.send` scope to stop
  candidate emails only).
- Disable or delete the provider: `gcloud iam workload-identity-pools providers disable vercel-cognaitive --workload-identity-pool=vercel --location=global --project=emails-514511`.
- Disable the service account: `gcloud iam service-accounts disable site-mailer@emails-514511.iam.gserviceaccount.com --project=emails-514511`.
- Candidate emails only: remove `EMAIL_UNSUBSCRIBE_SECRET` from Vercel and redeploy.
