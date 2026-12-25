@AGENTS.md

# IT ticketing system – working guide for Claude

Free IT help-desk for an organization's IT section (~600 users, two teams: `bolt`, `cliff`).
Public request form (no login) + staff site at `/admin` (one shared technicians login + manager login).
The owner is an Information Systems student; this repo is also a portfolio piece. **Keep it private until the owner says otherwise.**

## How to work with the owner
- Reply **in Hebrew**, concise and professional; expand only when asked. Suggest improvements proactively.
- Verify before claiming: run the app, test end to end, show screenshots for visual changes.
- Applying a reviewed migration to prod (Workflow step 4) is part of requested work. Ask first before changing or deleting prod rows directly, changing Vercel env/config, or force-pushing. Regular commits + push to `main` for requested work are fine.
- Don't upgrade dependencies (including Next.js upgrade reminders from `next dev` / `next build`) unless the owner asks.

## Language
- Everything people read on GitHub is **in English** (owner's decision): README, docs, screenshots, demo data, commit messages, PR titles and descriptions, repo description.
- The app itself stays **in Hebrew (RTL)**: UI strings in `src/`, e-mails, and the tests that check them. Don't translate them.
- README screenshots: `npm run screenshots` shows the pages in English inside the screenshot browser only (`scripts/demo/english.mjs`, phrases in `english.json`). After changing a UI text, update `english.json`; the run fails if any Hebrew is left.

## Never commit
- Org-specific data: unit/building names, floor list, people's names, phone numbers, the shared mailbox, network names. These live in Vercel env vars (`ORG_*`) or DB tables (`org_settings`, `teams`, `handlers`).
- Personal data (imported tickets, CSVs) and secrets. Keys never go in chat.

## Stack
- Next.js 16 (App Router, Server Actions, `connection()`, `after()`) – read `node_modules/next/dist/docs/` before using APIs.
- Supabase: Postgres + RLS (`is_staff()`, `is_manager()`), Auth (ES256, `getClaims()`), private storage bucket `attachments`.
- Tailwind 4 (Aurora theme, light/dark via `.dark` class, tokens in `src/app/globals.css`, `bg-surface`).
- Vercel Hobby (region lhr1, daily cron `/api/cron/maintenance`); mail via SMTP (nodemailer).

## Key places
- Request form: `src/app/ticket-form.tsx`, action `src/app/actions.ts`, per-type fields `src/lib/details.ts`, work-stopping detection `src/lib/critical.ts`.
- Staff: `src/app/admin/(dash)/` (dashboard, ticket page, analytics, handlers/settings, password). Actions: `src/app/admin/(dash)/actions.ts`.
- Users & teams (managers): `src/app/admin/(dash)/staff/` – logins (create, team, role, deactivate = `active=false` + auth ban), teams, alert mailboxes, `category_routing`. Writes go through the manager's session under RLS; only auth-user create/ban uses the secret key. A DB trigger keeps at least one active manager. `npm run add-tech` is only for bootstrapping the first manager.
- Requester tracking page: `src/app/t/[token]/`. E-mail templates: `src/lib/mail.ts`; sending + timeline logging: `src/lib/notifications.ts`.
- Labels/enums: `src/lib/constants.ts` (must match DB enums). SLA = business hours Sun–Thu 09:00–17:00 Israel time, minus "waiting" time (`business_hours`, `sla_hours` SQL functions). SLA has two classes only (owner's decision): work-stopping = urgency `critical` (default 4 h) and routine = every other urgency (default 8 h), stored in `sla_targets` rows `critical` / `normal`; managers edit them in Settings. `overdue(tickets)` / `sla_target(tickets)` are the single breach rule, mirrored for the UI by `slaState()` in `src/lib/sla.ts` (near = 75% of target). Technician-facing breach label: `SLA_BREACH_LABEL` in `src/lib/sla.ts` ("needs urgent handling"). Analytics: `analytics_sla()` + drill view `breached`. Critical = `urgency = 'critical'`; queue row colors come from `rowTone()` in `src/lib/queue.ts` (red / bright red past target / orange for regular past target); `ticket_stats` has `*_critical` keys (incl. `avg_resolve_hours_critical` = opening→closing SLA hours, 30 days) and `analytics_critical()` gives the analytics split (regular = total − critical). Owner's wording: managers see the tile "average handling time · work-stopping" instead of the SLA-breach tile; technicians see that tile as `SLA_BREACH_LABEL`. Exact Hebrew labels: `src/app/admin/(dash)/page.tsx`.
- Health: `/api/health`; daily health alerts in the cron route; CSV export/backup `/admin/export`.
- Security: `SECURITY.md` (tools + protections), `.github/workflows/security.yml` (npm audit, OSV-Scanner, gitleaks, Semgrep, ZAP baseline on the local stack), `.github/dependabot.yml` (npm security fixes only), headers/CSP in `src/lib/security-headers.ts` + `src/proxy.ts` (nonce per request; inline scripts need `nonce` from `headers().get("x-nonce")`), session cookie flags in `src/lib/supabase/cookie-options.ts`, upload content check `src/lib/file-type.ts`, login lockout `login_failures` (`LOGIN_RATE_LIMIT_MAX`, default 10 / 15 min). Tests: `tests/e2e/hardening.spec.ts`.

## Rules already decided
- A ticket can't be resolved or cancelled without a handler. Status changes are compare-and-set (safe under many parallel clicks).
- Ratings/feedback/analytics: managers only. Technicians can't change their password; the manager resets it.
- Ticket IDs continue from the old Google-Sheets numbering (history imported, legacy rows have `source` = `sheet` / `sheet_nodate`).
- Rate limit: `RATE_LIMIT_MAX` = 30 per 10 min per IP (owner's decision).
- Security: never scan production with active tools (ZAP etc.); scans run on the local stack. New tables: enable RLS and grant explicitly – `anon` gets no grants (default privileges revoked). No CodeQL/secret scanning while the repo is private (paid on private repos).

## Workflow
1. Local stack: `dockerd &` if needed, `npx supabase start` (psql: `postgresql://postgres:postgres@127.0.0.1:54322/postgres`, Mailpit :54324). Then `npm run env:local` (writes `.env.local` for the local stack) and `npm run seed` (logins mgr/shared/bolt/cliff `@test.local`, password `Local-test-pass-1`, handlers, sample tickets; local URL only).
2. New migration in `supabase/migrations/`, apply locally with psql. `npx tsc --noEmit`, `npm run build`, restart `npm start` (kill `next-server` first – stale builds cause false failures).
3. `npm run lint`, `npm run test:unit`, `npm run test:e2e` (Playwright, needs a fresh `npm run build`; add a test for new behavior in `tests/`). Wait for `tbody tr td` / real content, not the loading skeleton. CI (`.github/workflows/ci.yml`) runs the same on every push/PR. Log server events with `log` from `src/lib/log.ts` (ids only, no personal data).
4. Prod: apply the migration through the Supabase Management API (`/v1/projects/<ref>/database/query`), then commit + push to `main`. Vercel auto-deploys; if the newest deployment isn't the new commit, trigger one via the Vercel API (`v13/deployments` with `gitSource`). Confirm `READY <sha>`.
5. Commit as the user, committer `Claude <noreply@anthropic.com>`.

## Working from the cloud (no local folder)
All work runs from the Claude project's cloud container; there is no local checkout to rely on.
- Local stack: `cp .env.example .env.local`, then paste the keys printed by `npx supabase start` (SMTP_HOST=127.0.0.1, SMTP_PORT=54325). Nothing org-specific is needed locally.
- Prod access (Supabase Management API, Vercel API) goes through **network secrets** configured for the environment: the proxy injects the tokens into requests, so there are no env vars to read and no token to paste. Call the APIs without an `Authorization` header and never ask for or print tokens.
- Look up the Supabase project ref and the Vercel project/team IDs via the APIs (`GET /v1/projects`, Vercel `v9/projects`) instead of storing them.
- If an API call is rejected as unauthorized, say so and stop at that step; the owner fixes it in Project settings.
- Prod app values (`SUPABASE_SECRET_KEY`, `SMTP_*`, `ORG_*`, `CRON_SECRET`, …) live only in Vercel env vars; the container doesn't need them.
