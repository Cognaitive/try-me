# Cogn'AI'tive — Internal onboarding handbook

For interns and employees joining engineering / product work. No employee-specific data. Keep secrets out of git.

## Who we are

Cogn'AI'tive (cognaitive.in) builds AI software and services for MSMEs and SMEs. Marketing site and hiring portal live in the `Cognaitive` GitHub repo (this handbook). Product work often spans sibling repos (campus ERP, manufacturing/loom, logistics, billing, and others). Prefer reusing an existing module from the agency module vault before inventing a parallel feature.

## Tools

| Tool | Use |
|------|-----|
| **Cursor** | Day-to-day coding, reviews, and agent workflows |
| **GitHub** | Source of truth; production deploys from `main` (Vercel for this site) |
| **Supabase** | Auth, Postgres, private Storage. This repo: project `hrfecrushatspxxucwxb`. Use `supabase-cog` for remote CLI (never bare `supabase` here; Loom uses a different account wrapper) |
| **Cloudflare Turnstile** | Bot checks on public forms |
| **Vercel** | Hosts www.cognaitive.in |

## How this repo is structured

```
src/app/           Next.js App Router pages and API routes
src/components/    UI, admin, candidate stages, Try Me
src/lib/           Shared server/client helpers (jobs, candidates, mail, crypto)
src/data/          Content sources (tools catalogue, home copy, founder)
apps/              Sibling apps (e.g. job screening test Worker)
supabase/          Migrations, tests, local config
docs/              Internal docs (this handbook, email, security notes)
scripts/           Smoke checks and operational scripts
```

Useful routes:

- Public: `/`, `/products`, `/services`, `/jobs`, `/contact`, `/privacy`
- Candidate: `/applications/<token>` (progress, offer accept, BGV + joining documents after offer acceptance)
- HR hub: `/hr` (admin console + joining overview). Ops: offers, emails, payroll slips, workspace, people, onboarding, attendance (allow-list). Employee self-serve: `/portal` (password). Document uploads stay on `/applications/<token>`
- Candidate login: `/login` (token + email). Portal invite: `/portal/set-password?t=…` from invite email
- Admin hiring CRM: `/admin` (allow-listed emails only)

Products and services on the marketing site are driven by `src/data/tools.ts`. Prefer adding a catalogue entry over one-off pages when the pattern fits.

## Module and project reuse

Before building a new domain feature, check:

1. `agency-module-vault/MASTER_INDEX.md` and `REGISTRY.json`
2. Feature reuse rule (Agency Module Vault)

Examples of indexed modules: campus ERP (Cogneducate / College-Copilot), apparel loom sync, billing portal, courier platforms. Cogn'AI'tive `/hr/*` is the people shell adapted from College-Copilot HR pages: people/onboarding use live applications; attendance/payroll are lite demos. Joining documents still upload only on `/applications/<token>` (not on `/hr`).

## Development practices

1. **Small diffs.** Touch only what the task needs. Match existing style.
2. **TypeScript + App Router.** Read current Next.js docs under `node_modules/next/dist/docs/` when APIs look unfamiliar; this stack moves.
3. **Verify.** Prefer a failing check or smoke path, then fix. Site scripts: `npm test`, `npm run smoke`, `npm run smoke:auth` as appropriate.
4. **Database.** Schema lives in `supabase/migrations/`. Private tables sit in the `site` schema; the publishable key must not read them. New behaviour goes through gated RPCs (`public.site_*`) with validation and rate limits where public.
5. **Deploy.** Merge or push to `main`; Vercel deploys. Do not change Instagram or LinkedIn automation unless asked.

## Design practices (this marketing site)

- Dark-neon visual language already in `src/app/globals.css` and shared UI primitives (`GlassCard`, `GradientText`, `NeonButton`).
- Prefer existing components over new card systems or purple gradient tropes.
- Candidate and admin flows should stay calm, readable, and privacy-aware (no indexing of private pages).

## Security practices (non-negotiable)

1. **Never commit secrets.** No API keys, tokens, `.env`, service-role keys, or `BGV_ENCRYPTION_KEY` in git. Use `.env.local` / Vercel / Cloudflare secrets.
2. **Env only for credentials.** Client may see `NEXT_PUBLIC_*` publishable values only.
3. **Turnstile** on public write endpoints (`/api/contact`, `/api/apply`).
4. **Admin allow-list** in `site.admins`. Confirmed email required. Do not break `site_is_admin` / `require_admin` with recursive wrappers.
5. **Candidate documents** go to the private `candidate-documents` bucket. Identity numbers (PAN, passport, voter ID, DL, UAN) are encrypted at rest (`BGV_ENCRYPTION_KEY`). Aadhaar: **last 4 digits only**.
6. **PII.** Offer letters and employee packs stay in private storage (e.g. `~/cognaitive-hr/` or gitignored `data/hr/`). Do not push personal offer letters to GitHub.
7. **Supabase CLI.** This repo: `supabase-cog …`. Never print access tokens.

## Joining pack vs ongoing HR

| | Joining pack / BGV | Ongoing HR (people ops) |
|--|--------------------|-------------------------|
| **Where** | `https://www.cognaitive.in/applications/<token>` after offer accepted | `/hr` hub (public); `/hr/employees`, `/hr/onboarding`, `/hr/attendance`, `/hr/payroll` (admin) |
| **What** | Verification form, photo, address, masked Aadhaar, PAN, education, bank details, etc. | People/onboarding from live applications; attendance + payroll lite demos |
| **Access** | Email confirmation on the private token link | Same Supabase admin allow-list as `/admin` (`site_admin_me`) |

## Contacts

- General / hiring: enquiry@cognaitive.in  
- Privacy / grievances: complain@cognaitive.in  

Welcome aboard. Ask early, ship carefully, and keep client and candidate data private.
