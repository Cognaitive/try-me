# Testing on deploy (admin / auth)

Ongoing checks so a `site_is_admin` ↔ `require_admin` recursion (or a broken allow-list) cannot silently lock out admins again.

## What runs when

| Trigger | What | Where |
|--------|------|--------|
| Push / merge to `main` | Unit tests + auth smoke (Playwright headless) | GitHub Action [`.github/workflows/post-deploy-smoke.yml`](../.github/workflows/post-deploy-smoke.yml) |
| Same push (optional) | Live `pg_get_functiondef` recursion check | Same workflow, only if `SUPABASE_ACCESS_TOKEN` is set |
| Cursor Automation (agent) | Pulls `main`, runs `npm test`, definition SQL, `smoke:auth` (+ optional admin login), reports pass/fail | Automations UI — see “Cursor Automation” below |
| Local | Same scripts | Commands below |

Production deploys from GitHub `main` (Vercel). The Action is the non-agent backup; the Cursor Automation is the agentic follow-up.

## Admin recursion regression (what it looks like)

A migration that redefines `public.site_is_admin()` as a wrapper that `perform site.require_admin()` (while `require_admin` calls `site_is_admin`) causes stack-depth failure. An `EXCEPTION` handler then returns `false`, so every confirmed allow-listed admin sees **“not on the admin allow-list”** on `/admin` and screening admin. Fix shape: direct `site.admins` allow-list check only — **never wrap `site_is_admin` ↔ `require_admin`** (same for `screening.is_admin` / `screening.require_admin`). Guarded by:

- `supabase/migrations/20261118100000_fix_site_is_admin_recursion.sql` (CHECK comment)
- `supabase/tests/site_is_admin.sql` (local, transactional + rollback)
- `supabase/tests/site_is_admin_definition.sql` (safe on linked prod)
- `tests/site-is-admin.test.mjs` + `npm run smoke:auth`

## Commands

```bash
npm test                          # unit tests including migration guards
npm run smoke:auth                # www + screening admin gates (default production URLs)
npm run smoke:auth -- http://localhost:3000
# Local DB behavioural test (needs local Supabase Docker):
docker exec -i supabase_db_Cognaitive psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/site_is_admin.sql
# Linked prod definition-only (this repo: supabase-cog):
supabase-cog db query --linked -f supabase/tests/site_is_admin_definition.sql
```

`npm run smoke` remains the broader page smoke; `smoke:auth` is focused on login / allow-list / anon API denial.

## Secrets (optional full login E2E)

Do **not** commit passwords. Set only in GitHub Actions secrets, Vercel env, Cursor Automation env, or local gitignored `.env`:

| Name | Purpose |
|------|---------|
| `SMOKE_ADMIN_EMAIL` | Confirmed allow-listed admin |
| `SMOKE_ADMIN_PASSWORD` | Password for that admin |
| `SMOKE_NONADMIN_EMAIL` | Non-admin (or fake) account |
| `SMOKE_NONADMIN_PASSWORD` | Paired password — must be refused for admin APIs |
| `SUPABASE_ACCESS_TOKEN` | GitHub Action live definition query (personal access / CLI token) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Only if targeting a protected Vercel preview |

Without `SMOKE_ADMIN_*`, smoke still verifies: migration/source guards, anon `site_admin_me` / `js_admin_list` denial, and unauthenticated `/admin` login pages on www + screening.

### GitHub

Repo → **Settings → Secrets and variables → Actions** → add the names above. Re-run: **Actions → Post-deploy smoke → Run workflow**.

### Local

Put values in `.env` / `.env.local` (gitignored) and export before `npm run smoke:auth`, or use your shell password manager. Never paste passwords into chat or commits.

## Cursor Automation

Agentic team that runs after major deploys (prefer: push / PR merge to `main`). Prompt should:

1. Pull / check latest `main` and production deploy
2. Run `npm test`, definition SQL (`site_is_admin_definition.sql` via `supabase-cog` when available), `npm run smoke:auth`
3. Verify admin gate: no recursion in `site_is_admin`, anon cannot hit admin APIs, login pages load
4. If `SMOKE_ADMIN_*` are in the automation env, do real admin login + dashboard; refuse non-admin
5. Report pass/fail with links; **never print secrets**

Create/edit the automation in the Cursor Automations UI (draft is opened from chat when setting this up). Manual re-run: open the automation → Run.

## Screening admin

Unauthenticated callers must not list attempts (`js_admin_list` requires authenticated + `screening.require_admin` / allow-list). Covered by `smoke:auth` and `supabase/tests/site_is_admin.sql`.
