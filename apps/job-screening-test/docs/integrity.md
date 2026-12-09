# Screening test integrity (tab / screen leave)

The candidate must **log in with the private application token** (`#app=` from `/applications/<token>`; the fragment is never sent to servers or logs, and the page removes it from the address bar) and the email they applied with. The Worker refuses `/api/start` without that token, so the generic test URL is not a shared sitting.

After a candidate **starts a section** (not on the login/disclaimer form), leaving the tab or switching away from the window voids the attempt.

## How it works

1. The browser reports `visibility_hidden`, `window_blur`, or `pagehide` to `POST /api/void`.
2. The Worker validates origin + session token and calls `public.js_void`.
3. Postgres is the source of truth: it voids only if the attempt is `in_progress` **and** at least one section has `started_at`. Disclaimer-page events are ignored. Repeat reports on an already-voided attempt are no-ops.
4. `GET /api/section` then returns `{ voided: true }`. `POST /api/submit` returns `attempt_voided`. The candidate cannot continue.

**Client-only checks are not sufficient.** Disabling or editing JavaScript can skip the report. The server never voids on a guess; it only voids when the client (or an equivalent authenticated call) reports a leave event.

Copy/paste limits and section timers are unchanged.

Hiring status: `js_admin_review` writes `screening.attempts.review_status` and maps it onto `site.job_applications.status` (`shortlisted`/`rejected`/`new`→`contacted`). The candidate page `/applications/<token>` reads both so shortlisted appears as soon as screening review is saved. Scores are never sent to that page.

## Mobile vs desktop

- **Desktop:** void on `document.hidden` / `visibilitychange`, `pagehide`, and `window.blur` (another window or app). Own `confirm()` dialogs are ignored.
- **Mobile (coarse pointer):** void only on `document.hidden` / `pagehide`. `window.blur` is ignored because iOS Safari fires it for the keyboard and URL bar.

## Limitations (cannot fully close in a browser)

- Switching to another app is **not reliably detectable** on every mobile OS/browser. Some in-app browsers never fire `visibilitychange`.
- A second device, another person, or OS-level split screen may not produce a web signal.
- First paint is not used as a leave event; listeners arm only after a section is shown and the page is visible.
- There is no heartbeat. A candidate who strips the reporting script will not be auto-voided for tab switches.
