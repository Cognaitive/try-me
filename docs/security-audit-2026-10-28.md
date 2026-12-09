# Security audit — cognaitive.in website (2026-10-28)

Scope: this repo (Next.js 16 App Router site deployed on Vercel at `www.cognaitive.in`), its Supabase usage
(project `hrfecrushatspxxucwxb`), API routes, client bundle, headers, git history. `apps/job-screening-test/`
and `supabase/migrations/20261028100*_job_screening_*.sql` belong to a separate in-progress app and were only
included in the secrets scan (not modified).

Method: `npm audit`; pattern scan of all 32 commits (`git log --all -p`) and the working tree for JWTs,
`sb_secret_`, Resend/Tripo/OpenAI/GitHub/Google/AWS keys, private keys and Postgres URLs; anonymous PostgREST
probes with the publishable key against production; HTTP header/CORS/endpoint probes against production;
code review of every route and form; end-to-end tests of the fixes on an isolated local Supabase stack
(same migrations) + production build of the site.

Status legend: **Fixed** (in this change set), **Pending push** (fixed in a migration not yet applied to the
hosted DB), **Open** (needs a decision or an action outside the repo).

## Summary

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| C1 | Critical | Next.js 16.2.10 with a critical advisory + 10 vulnerable transitive packages | Fixed |
| H1 | High | Contact form had no bot protection, rate limit or origin check | Fixed |
| H2 | High | Site relied on the Supabase service-role key for a single insert | Fixed (rotate key after deploy) |
| M1 | Medium | No CSP / clickjacking / nosniff / referrer / permissions headers | Fixed |
| M2 | Medium | Unversioned third-party script (MediaPipe from jsDelivr) | Fixed |
| M3 | Medium | `/api/generate-model` is an unauthenticated proxy to a paid API | Partly fixed; key unset in prod |
| M4 | Medium | `public.enquiries` still granted to `anon`/`authenticated` (RLS was the only barrier) | Fixed (applied 2026-10-28) |
| M5 | Medium | Supabase Auth allows open sign-up on the shared project | Open (decision) |
| L1 | Low | `/api/calibrate-wrist` unauthenticated, no size limit | Fixed |
| L2 | Low | Contact email subject built from raw input; message bodies logged | Fixed |
| I1–I7 | Info | Secrets, client bundle, robots/sitemap, redirects, CORS, XSS, JSON-LD | No issue / notes |

## Findings

### C1 — Vulnerable Next.js and transitive dependencies (Critical) — Fixed
- Evidence: `npm audit` → 1 critical (`next` 16.2.10: middleware/proxy bypass with Turbopack, Server Actions
  DoS), 8 high (`postcss` XSS in stringify, `sharp`/libvips CVEs, `brace-expansion`, `browserslist`,
  `js-yaml`, `nanoid`, `source-map-js`, `zod`), 2 moderate. The site uses neither middleware nor Server
  Actions, which limits practical exposure, but the image optimizer (`sharp`) is reachable.
- Fix: `next` and `eslint-config-next` → 16.4.3 (exact pins), `npm audit fix`. Re-verified: `npm audit` →
  **0 vulnerabilities**; typecheck, lint and production build pass.

### H1 — Contact form abuse (High) — Fixed
- Evidence: `src/app/api/contact/route.ts` accepted any POST: no CAPTCHA, no rate limit, no Origin check.
  Each request wrote a DB row and (when configured) sent a Resend email → spam floods / email cost / inbox DoS.
- Fix: same-origin check (403 otherwise), hidden honeypot field, Cloudflare Turnstile verified server-side,
  request size cap, stricter email regex, and inserts now go through `public.site_submit_enquiry` which
  re-validates and rate-limits **5/hour per salted IP hash** in the database. The new job-application endpoint
  (`/api/apply`) has the same protections plus resume type/size/magic-byte checks (5/hour/IP).
- Verified: cross-origin → 403, missing Turnstile → 400, honeypot silently dropped, 6th application in an hour → 429.

### H2 — Service-role key used by the website (High, design) — Fixed
- Evidence: `src/lib/supabase.ts` created a service-role client from `SUPABASE_SERVICE_ROLE_KEY` just to insert
  enquiries. That key bypasses all RLS on the whole project (including the screening test's answer keys and
  `auth`), so any env leak, dependency compromise or server bug would expose everything.
- Fix: the site now uses only the publishable key. The database exposes narrow `SECURITY DEFINER` functions;
  write functions additionally require `SITE_GATE_SECRET` (only its SHA-256 is stored, in `site.config`), so
  the publishable key alone cannot bypass Turnstile/validation/rate limits.
- Done 2026-10-28: `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_URL` removed from Vercel (Production + Preview)
  after the new version went live. **Still to do: rotate the service-role key** in Supabase (Project Settings →
  API Keys), since it was stored in Vercel.

### M1 — Missing security headers (Medium) — Fixed
- Evidence (production, 2026-10-28): only `strict-transport-security: max-age=63072000`; no CSP,
  `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Fix (`next.config.ts`): CSP (`default-src 'self'`, script/connect allow-lists for jsDelivr, Turnstile,
  Supabase, Tripo, `blob:`/`data:` for three.js; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`, `upgrade-insecure-requests`), `X-Frame-Options: DENY`, `nosniff`,
  `strict-origin-when-cross-origin`, `Permissions-Policy` (camera self-only for try-on),
  `Cross-Origin-Opener-Policy: same-origin`, `poweredByHeader: false`, `no-store` on `/api/*` and `/admin`,
  `X-Robots-Tag: noindex` on `/admin`.
- Residual: CSP still needs `'unsafe-inline'` (Next.js inline bootstrap without nonces on static pages) and
  `'unsafe-eval'`/`'wasm-unsafe-eval'` (MediaPipe). A nonce-based CSP would require dynamic rendering.
  HSTS left as Vercel's default (no `includeSubDomains`/preload, to avoid breaking subdomains).

### M2 — Unpinned third-party script (Medium) — Fixed
- Evidence: `src/components/tryme/ar/mediapipe.ts` loaded `https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js`
  with no version, so any future publish of that package would run on the site.
- Fix: pinned to `@mediapipe/hands@0.4.1675469240` (the current latest, so no behaviour change). SRI is not
  practical because the script loads further WASM/model files from the same path.

### M3 — `/api/generate-model` cost abuse (Medium) — Partly fixed
- Evidence: anonymous POST forwards photos to Tripo3D using `TRIPO_API_KEY`; no auth or rate limit. Production
  currently returns 503 (key not set), so not exploitable today.
- Fix: same-origin check, JPEG/PNG/WebP only, 4 MB total.
- Open: if the key is ever set in production, add auth or a rate limit first (or keep it dev-only).

### M4 — Enquiries table grants (Medium) — Fixed
- Evidence: anonymous `GET /rest/v1/enquiries` with the publishable key returns `200 []` (not
  `permission denied`): `anon` holds table privileges and only "RLS enabled, no policy" stops reads. A single
  permissive policy added later would expose every lead.
- Fix: `20261028120000_site_jobs_admin.sql` revokes all privileges on `public.enquiries` (and its sequence)
  from `anon`/`authenticated`; admins read via `public.site_admin_data()`. Verified on the hosted project after
  the migration was applied: anon → 401 `permission denied for table enquiries`.

### M5 — Open sign-up on the shared Supabase project (Medium) — Open
- Evidence: `/auth/v1/settings` → `disable_signup: false`. Anyone can create auth users / trigger sign-in emails.
  Data stays protected (every admin function requires a confirmed email on `site.admins`; the screening app
  uses `screening.admins`), but it allows email-sending abuse and junk users.
- Recommendation: once admin accounts exist, disable sign-ups (Auth → Providers → Email) — coordinate with the
  screening app, which shares this project. Configure custom SMTP (e.g. Resend) to lift Supabase's low default
  email rate limit.

### L1 — `/api/calibrate-wrist` (Low) — Fixed
- Unauthenticated image forwarder to `OLLAMA_HOST` (env-controlled, so no SSRF), no size cap; 503 in production.
  Added same-origin check and 3 MB limit.

### L2 — Email header / log hygiene (Low) — Fixed
- Subject now strips control characters (`singleLine`) and is capped; Resend takes JSON so header injection was
  unlikely. Removed message bodies from server logs when Supabase is not configured.

### Info
- **I1 Secrets:** no real secrets in any commit or the working tree (only placeholders in `.env.example`). The
  screening app's `wrangler.jsonc` contains the publishable key (public by design) and its migration a SHA-256
  gate hash (not a secret). New local secret `SITE_GATE_SECRET` lives only in the git-ignored `.env.local`.
- **I2 Client bundle:** only `NEXT_PUBLIC_SUPABASE_URL`, the publishable key and the Turnstile site key are
  exposed; no service-role or secret key.
- **I3 robots/sitemap:** no private paths listed; `/admin` is excluded from the sitemap and served `noindex`.
- **I4 Redirects:** only static `next.config.ts` redirects; magic-link `emailRedirectTo` is the current origin
  and Supabase enforces its redirect allow-list.
- **I5 CORS:** static pages carry Vercel's default `access-control-allow-origin: *` (public content, no
  credentials). API routes send no CORS headers and now also reject foreign `Origin`s.
- **I6 XSS:** React escapes all user text; job descriptions are rendered as text (no HTML); LinkedIn/resume/
  screening URLs must be `https://` (DB check constraints), so no `javascript:` links reach the admin. CSV
  export prefixes cells starting with `= + - @` (formula injection). Verified a `<script>` payload renders inert.
- **I7 JSON-LD:** `dangerouslySetInnerHTML` in `JsonLd.tsx` serialises static data only; escape `<` if it ever
  includes user/DB data.

## New attack surface added in this change set (and its controls)
- `/jobs`, `/jobs/[slug]`: read-only `site_jobs()` / `site_job()` return published rows only (drafts → 404).
- `/api/apply`: origin check, honeypot, Turnstile, validation (server + SQL), duplicate-per-job check,
  5/hour/IP, resumes PDF/DOC/DOCX ≤ 4 MB with magic-byte check.
- Storage bucket `job-resumes`: private, 5 MB, MIME allow-list. Anonymous uploads only to the exact path issued
  by `site_submit_application` within 15 minutes (no overwrite); only admins can read/delete; downloads via
  60-second signed URLs. Verified: anon list → `[]`, upload to arbitrary path → RLS denied, public URL → 400.
- `/admin`: static shell; every data call is an RPC that checks `auth.uid()` → confirmed email ∈ `site.admins`.
  Verified: anon → 401 on all admin RPCs; signed-in non-admin → `not_admin`, empty storage listing.

## Post-deploy verification (2026-10-28)
- Hosted DB: all `site` tables have RLS; no `anon`/`authenticated` grants on `public.enquiries`; allow-list =
  `parthsagar@cognaitive.in` only; `job-resumes` private (5 MB).
- Live end-to-end via the server RPC path with fake data (application + resume upload, enquiry, temporary admin
  user, signed URL, status update), then all test rows, files and the temporary user were deleted.
- Production (`www.cognaitive.in`): security headers present; `/admin` `no-store` + `noindex`; `/api/apply` and
  `/api/contact` reject invalid Turnstile tokens (400) and foreign origins (403); all sitemap URLs return 200.

## Incident: CSP broke the home page (28 Oct 17:23 – 29 Oct 18:23 IST)
- Cause: the new CSP `connect-src` blocked the try-on 3D scene's `blob:` texture loads and its HDR environment
  (drei `preset="city"` fetches from raw.githack.com, which redirects to raw.githubusercontent.com). The
  uncaught error replaced `/` and `/products/try-me` with Next.js's "This page couldn't load" screen. Server-side
  checks (curl) returned 200, so it went unnoticed.
- Restored by promoting the previous production deployment, then fixed: HDR self-hosted at
  `public/hdri/`, `blob:`/`data:` allowed in `connect-src`, githack removed, `vercel.live` allowed on previews.
- Prevention: `npm run smoke` (`scripts/smoke.mjs`) loads key pages in Chromium and WebKit and fails on console
  errors, uncaught exceptions, CSP violations or the Next.js error screen. Run it against every preview/production
  deploy.

## Limitations
- A real Turnstile challenge was not solved in automation (requires a human); the server rejects invalid tokens.
- The screening app (`apps/job-screening-test/`) was not code-reviewed beyond the secrets scan.
