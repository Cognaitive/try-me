# Cogn'AI'tive

Marketing site for **Cogn'AI'tive** - an AI consultancy shipping software-as-a-service products and bespoke service-as-a-service systems.

Built with Next.js (App Router), TypeScript, Tailwind CSS v4, and Framer Motion. Dark-neon aesthetic with an animated WebGL "DarkVeil" background, scroll animations, tilt cards, and page transitions.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Scripts

- `npm run dev` - start the dev server
- `npm run build` - production build
- `npm start` - serve the production build
- `npm run lint` - lint
- `npm run smoke [-- <base-url>]` - browser smoke test (Chromium + WebKit) of key pages; fails on console errors,
  CSP violations or the Next.js error screen. Defaults to production; run `npx playwright install chromium webkit`
  once. For protected previews set `VERCEL_AUTOMATION_BYPASS_SECRET` (Vercel → Deployment Protection).

## Structure

- `src/app` - routes: home, `products` + `products/[slug]`, `services` + `services/[slug]`, `about`, `contact`, `jobs` + `jobs/[slug]`, `admin`, and `api/contact` + `api/apply`
- `src/components` - UI primitives (`ui.tsx`), layout (`Navbar`, `Footer`), animation helpers (`Reveal`, `Transition`, `AnimatedBackground`, `DarkVeil`), `Hero`, and cards (`ToolCard`, `ToolDetail`)
- `src/components/tryme` - the Try Me experience: `WatchScene` (3D viewer), `WatchTryOn` (live AR try-on), and `TryMePreview` (the 3D view / live try-on toggle panel)
- `src/data/tools.ts` - the single source of truth for every product/service. **Add a new tool by adding one entry here** and its listing + detail page appear automatically.

## Try Me (product try-on)

Try Me (home page section and `/products/try-me`) lets shoppers try a watch on themselves before they buy:

- **Interactive view** - inspect the product from every angle (drag to rotate).
- **Live try-on** - turn on the camera and see the watch on your own wrist in real time, with automatic orientation and manual alignment controls.

The camera requires a secure context: `localhost` works in dev; production must be HTTPS (Vercel is HTTPS by default).

### Photo-built watch

On `/products/try-me`, four photo slots (Front, Back, Side, Strip) build a watch in the browser. Code lives in `src/components/tryme`:

- `watchDesign.ts` reads each photo and decides case shape, metal colours, bracelet or strap, clasp, and caseback.
- `assembledWatch.tsx` builds that watch: case, dial, bracelet or mesh or leather, and clasp.
- `framePart.ts` crops the white sheet around a photo. It does not recolour the watch.
- `WatchTryOn` and `ar/WatchRenderer.ts` wear the photo-built watch. The sample Apple Watch GLB is shown only when no photos have been added.

What to review on this branch:

- The first bracelet rows sit on the case, in the same link pattern as the rest of the band, with no gap at the joint. Mesh and leather leave the face of the case.
- Caseback engraving stays upright. A diagonal crown or bracelet in the photo does not cock the text.
- Colours come from the body of each part in that photo. A missing part stays missing.

### Optional GLB generation

The same page can also send 4-5 photos to a hosted generator and load a GLB. Enable it by setting `TRIPO_API_KEY` in `.env.local` (free key at [platform.tripo3d.ai](https://platform.tripo3d.ai)). Without the key the panel still renders and shows a clear "not configured" message. Do not commit `.env.local` or any real key.

## Contact form, jobs and admin

- `POST /api/contact` and `POST /api/apply` (job applications) check the request origin, a honeypot field and Cloudflare Turnstile, then write through gated database functions (`public.site_submit_*`) that validate again and rate-limit per IP. Each enquiry is also emailed to enquiry@ via the Gmail API, keylessly (see `docs/email-sending.md`).
- `/jobs` and `/jobs/[slug]` list published postings from the database; after applying, the candidate sees the job's screening-test link.
- `/admin` (Supabase email + password sign-in, allow-list in `site.admins`) shows enquiries, applications (resume download via 60-second signed URLs), status and notes, filters, CSV export, job-posting CRUD, and screening-test results matched by email.
- Schema: `supabase/migrations/20261028120000_site_jobs_admin.sql` (private `site` schema; no table is readable with the publishable key). Resumes go to the private `job-resumes` Storage bucket.
- Staged candidate details (`supabase/migrations/20261112180000_candidate_stages.sql`): stage 1 background on the application form; stage 2 (references, previous employment) once shortlisted and stage 3 (background & police verification, documents in the private `candidate-documents` bucket) once the offer is accepted, both on `/applications/<token>` after the candidate confirms their email. PAN, passport, Voter ID, DL and UAN are AES-256-GCM encrypted with `BGV_ENCRYPTION_KEY`; admins reveal them one at a time (logged). Check end to end with `DB=local|linked node scripts/check-candidate-stages.mjs <base-url>`.

Copy `.env.example` to `.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` - public-safe; no service-role key is used.
- `SITE_GATE_SECRET` - server-only; its sha256 must match `site.config.gate_hash`.
- `BGV_ENCRYPTION_KEY` - server-only AES key for stage 2/3 identity numbers (`openssl rand -base64 32`; keep a backup, values can't be read without it).
- `CRON_SECRET` - server-only; authorises the daily Vercel Cron `/api/cron/purge-files` that deletes erased/expired files from Storage.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` - Cloudflare Turnstile (forms reject submissions without them).
- `GCP_PROJECT_NUMBER` / `GCP_WIF_POOL_ID` / `GCP_WIF_PROVIDER_ID` / `GCP_MAILER_SA_EMAIL` - optional, non-secret identifiers for the enquiry email (production only; see `docs/email-sending.md`).

Add another admin: `insert into site.admins (email) values ('name@cognaitive.in');` and allow `https://<domain>/admin` under Supabase **Auth -> URL Configuration -> Redirect URLs**.

The "Book a call" button links to a Calendly placeholder (`https://calendly.com/`) - swap it for your real scheduling link in `src/app/contact/page.tsx` and `src/components/Navbar.tsx`.

## Deploy (Vercel)

1. Commit and push the repo to GitHub (the ~15 MB watch GLB in `public/models/` is fine to commit - well under GitHub's 100 MB limit, no LFS needed).
2. In [vercel.com/new](https://vercel.com/new), import the GitHub repo. Vercel auto-detects Next.js; no build settings need changing (`npm run build`).
3. Under **Project Settings -> Environment Variables**, add the vars from `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SITE_GATE_SECRET`, `BGV_ENCRYPTION_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` - enquiries, jobs, applications and `/admin`.
   - `GCP_PROJECT_NUMBER`, `GCP_WIF_POOL_ID`, `GCP_WIF_PROVIDER_ID`, `GCP_MAILER_SA_EMAIL` - optional email notification per enquiry (Production only).
   - `TRIPO_API_KEY` - optional, enables photo-to-3D generation on the Try Me page.
4. Deploy. Then point the `cognaitive.in` domain at the project (Vercel **Domains** tab) - the site URL used for SEO metadata, sitemap and robots is hardcoded to `https://cognaitive.in` in `src/lib/site-config.ts`; update it there if deploying elsewhere.

## Live tools referenced

- Cognivision - https://cognivision.cognaitive.in
- Cognafacture - https://manufacturing.cognaitive.in
- LogiFlow - https://logiflow.cognaitive.in
- Try Me - coming soon (`tryme.cognaitive.in`)
