# IT Ticketing System

[![CI](https://github.com/Ofektko/IT-Ticketing-system/actions/workflows/ci.yml/badge.svg)](https://github.com/Ofektko/IT-Ticketing-system/actions/workflows/ci.yml)

> An IT help desk: employees open a ticket in a simple form (no login), it is routed automatically to the right team, and technicians handle, transfer and close it from a secure dashboard. The requester gets updates by e-mail.

A free-to-run IT service desk for an organization of ~600 employees with an IT department split into **two teams**.
It replaces a Google Form + spreadsheet workflow with a real ticket lifecycle:
**intake → automatic routing → triage & assignment → transfer between teams → resolution or cancellation → requester feedback.**

![Technician queue: critical tickets in red, past-target ones in bright red](docs/screenshots/tech-queue.png)

**In short:** public request form → automatic routing to a team → technician queue with a working-hours SLA and work-stopping alerts → resolution, e-mail update and requester rating → analytics for managers.

**Stack:** Next.js 16 · Supabase (Postgres + RLS) · Tailwind 4 · Vercel · GitHub Actions CI · Playwright · $0/month.

## Screenshots

> The live app is in **Hebrew (right-to-left)**, for the organization it serves. The screenshots are shown **in English**: the screenshot script translates the pages ([`scripts/demo/english.json`](scripts/demo/english.json)).
> They use **fictional demo data** on a local stack (`npm run screenshots`). No production or organization data.

**Employees (no login)**

| Request form | Mobile | Tracking page |
|---|---|---|
| ![Request form](docs/screenshots/request-form.png) | ![Request form on a phone](docs/screenshots/request-form-mobile.png) | ![Tracking page](docs/screenshots/tracking.png) |

**Technicians:** a clean queue and a ticket page, nothing to configure

| Team queue | Ticket page | Dark mode |
|---|---|---|
| ![Technician queue](docs/screenshots/tech-queue.png) | ![Ticket page](docs/screenshots/ticket.png) | ![Dark mode](docs/screenshots/dark-queue.png) |

**Managers:** dashboard tiles, analytics, people and teams

| Dashboard | Analytics |
|---|---|
| ![Manager queue](docs/screenshots/manager-queue.png) | ![Analytics](docs/screenshots/analytics.png) |

**Behind the scenes (managers only):** how things are defined

| Users & teams | Settings (response targets, contacts, handlers) |
|---|---|
| ![Users and teams](docs/screenshots/staff.png) | ![Settings](docs/screenshots/settings.png) |

## Features

### For employees (no login)
- Hebrew/RTL, mobile-friendly form with **exactly the fields of the organization's existing form**: full name, e-mail (optional, for updates), phone, floor (fixed list), room/area, request type (14 types + "other" with free text), detailed description
- Optional attachment (image/PDF, max 5 MB).
- A private, **live** tracking page that updates by itself while it is open (every 10 s, paused while the requester is typing or the tab is hidden): status and progress, replies from IT, a **1–5 star rating** after resolution and a one-click **reopen**
- E-mails: confirmation on submit, a **1–5 star rating request** when the ticket is resolved, and the **cancellation reason** with a one-click "reopen" when it is cancelled

### For technicians
- **Automatic routing:** every request type maps to a team (`category_routing` table). Managers change it on the **Users & teams** screen, with no redeploy
- **Team queues:** "Open tickets – Team Bolt / Team Cliff / All teams". Each technician lands on their own team's queue, with these columns: last update, status, opened, room, floor, phone, name, description, request type, ticket ID, latest note, team, assignee
- **Transfer between teams** with a **mandatory note**. The ticket returns to the new team's unassigned queue and that team gets an e-mail
- **Cancel** with a **mandatory reason**, which is e-mailed to the requester
- Status, urgency (set by IT during triage) and assignee (limited to the handling team), plus internal notes vs. public replies
- Full audit timeline and KPI cards per team: open, unhandled, today, resolved in the last 7 days, and a tile for tickets that need urgent handling
- The queue shows work-stopping tickets in red and tickets that need urgent handling in bright red or orange, sorted first. Technicians see no targets or hour definitions, only what needs attention
- Excel-compatible CSV export

### For managers
- The same queue for all teams, plus dashboard tiles: every count shows how many of its tickets are **work-stopping**, average handling time (overall and for work-stopping tickets) and average rating
- Analytics: requests by type, top handlers, SLA compliance, ratings and feedback, reopened tickets, drill-down from any number

### Behind the scenes (managers, Settings and Users & teams)
- Response targets: work-stopping tickets (default 4 working hours) and routine tickets (default 8). They drive the "needs urgent handling" mark and the compliance figures, and are edited in Settings with no redeploy
- How times are counted (working hours Sun–Thu, waiting-for-customer excluded), logins, teams, alert mailboxes, routing, handlers and team contact details

### Roles
| | Technician | Manager |
|---|---|---|
| Team queues, handle / transfer / cancel tickets | ✓ | ✓ |
| Requester **ratings and feedback** (ticket page, KPI, export) | – | ✓ |
| Analytics dashboard | – | ✓ |
| **Users & teams** screen: create / deactivate logins, roles, teams, alert mailboxes, routing | – | ✓ |

Ratings live in a separate `ticket_feedback` table whose RLS policy allows **managers only**. Technicians get zero rows even when they call the API directly, and they can't promote themselves to manager.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js 16** (App Router, Server Components, Server Actions) | One codebase, no separate API server |
| Database | **PostgreSQL** on **Supabase** | Free tier, Row Level Security, auth and private file storage |
| Auth | Supabase Auth (technicians only) | Public sign-up disabled |
| E-mail | **Nodemailer over plain SMTP** | Works with any mailbox (e.g. a Gmail account with an App Password). No vendor lock-in |
| Validation | **Zod** | Every input is validated on the server |
| Styling | Tailwind CSS 4 | |
| Hosting | Vercel (free) + Supabase (free) | **$0/month** |

## Architecture & security design

```
 Employee (anonymous)                          Technician (logged in)
        │                                              │
        ▼                                              ▼
 Server Action ──(secret key, server-only)──┐   Server Actions (user session → RLS)
   • Zod validation                         │          │
   • honeypot + hashed-IP rate limit        ▼          ▼
   • file type/size check          ┌──────────────────────────────────┐
                                   │ Postgres + RLS                    │
                                   │  trigger: route_ticket()  → team  │
                                   │  trigger: lifecycle timestamps    │
                                   └──────────────────────────────────┘
                                                 │
                                      SMTP ──────┴──► requester / team mailboxes
```

1. **Anonymous intake without an open database.** Every table has RLS enabled and **no policy for the `anon` role**. Even with the public key, nobody can read or write through the REST API. This was verified for every table and for storage.
2. **Defense in depth for staff.** Being logged in is not enough. Policies call `is_staff()` or `is_manager()`, which require an active row in `technicians`. A random authenticated user sees zero rows. Ratings are readable by managers only.
3. **Business rules live in the database.**
   - Routing is done by a trigger, so no client can file a ticket to the wrong team.
   - `cancel_needs_reason` is a CHECK constraint.
   - `resolved_at`, `closed_at` and `first_response_at` are maintained by triggers, which makes the SLA metrics reliable.
   - SLA targets come in two classes: work-stopping (critical, default 4 working hours) and routine (every other urgency, default 8), stored in `sla_targets` and edited by managers in Settings. The `overdue` computed column compares business-hours age (waiting-for-customer excluded) with the target, so the queue, dashboard tile, daily health alert and analytics all use one rule.
4. **Private tracking links.** Requesters get an unguessable UUID link, not a sequential ID. The public page selects only non-sensitive fields and only public messages.
5. **Data minimization.** Team e-mails carry the request type, location and phone, but never the free-text description. Attachments sit in a private bucket and are opened through 10-minute signed URLs.
6. **E-mail never breaks the workflow.** A send failure is written to the ticket timeline as an internal note, so technicians can follow up by phone.
7. **Configuration outside the code.** Organization name and floor list come from `ORG_*` environment variables, so this public repository holds no internal details.
8. **Browser-side hardening.** A nonce-based Content-Security-Policy (only the app's own scripts run, `frame-ancestors 'none'`), HSTS, `nosniff`, `Referrer-Policy` (the secret tracking link never leaks to other sites) and `Permissions-Policy`. The session cookie is `httpOnly` (scripts can't read it) and `Secure` on Vercel.
9. **Abuse limits.** Uploads are checked by their real content (magic bytes), not by the type the browser claims. Failed staff logins are counted per hashed IP (default 10 per 15 minutes) because Supabase's own limit only sees the server's IP. Database grants are least-privilege: `anon` has no table rights at all, not even ones RLS would block.

Security scanners and how to report a vulnerability: [SECURITY.md](SECURITY.md).

Schema: [`supabase/migrations/20261214000000_init.sql`](supabase/migrations/20261214000000_init.sql)

## Run locally

Requirements: Node 20+, Docker.

```bash
npm install
npm run db:start            # local Supabase (+ Mailpit mail trap on :54324) and migrations
cp .env.example .env.local  # paste the keys printed by db:start; SMTP_HOST=127.0.0.1 SMTP_PORT=54325
npm run add-tech -- you@example.com 'StrongPassw0rd!' "Your Name" - manager   # manager, no team
npm run add-tech -- tech@example.com 'StrongPassw0rd!' "Tech Name" bolt          # technician
npm run dev                 # http://localhost:3000  ·  dashboard: /admin
```

Shortcut for a ready-made local environment with test data:

```bash
npm run db:start
npm run env:local           # writes .env.local from the local stack (mail → Mailpit)
npm run seed                # test logins + handlers + sample tickets (local URL only)
```

`npm run seed` creates `mgr@test.local` (manager), `shared@test.local` (shared technicians login),
`bolt@test.local` and `cliff@test.local` (team technicians), all with the password `Local-test-pass-1`
(override with `SEED_PASSWORD`). It is safe to run again and refuses to run against a non-local database.

To regenerate the README screenshots: `npm run build && npm start`, then `npm run screenshots` in another terminal.
It loads fictional demo tickets ([`scripts/demo/demo-data.sql`](scripts/demo/demo-data.sql), **replaces all local tickets**),
refuses anything but a local stack, and writes `docs/screenshots/` with Playwright. The pages are translated to English in the
screenshot browser only; the run stops if any Hebrew text is left (add the missing phrase to `scripts/demo/english.json`).

## Tests & CI

| Command | What it checks |
|---|---|
| `npm run typecheck` | Generates Next.js route types, then `tsc` (strict) |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm run test:unit` | Pure logic in `src/lib`: form validation, per-type fields, work-stopping detection, durations |
| `npm run test:e2e` | Playwright against the local stack: request form → tracking page → e-mail, staff login and roles, closing/cancelling a ticket, RLS (public key, ratings, self-promotion), health and cron endpoints, security headers/CSP, httpOnly cookie, login lockout, fake-image upload |

End-to-end tests need the local stack, `npm run env:local`, `npm run seed` and `npm run build`; Playwright starts `npm start` itself.
E-mails are checked in the local Mailpit trap, so no real mail is sent.

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs all of it on every push to `main` and every pull request,
with a throwaway Supabase stack built from `supabase/migrations/`. A failed run uploads the Playwright report (traces and screenshots).
[`.github/workflows/security.yml`](.github/workflows/security.yml) adds free security scanners on every push, PR and weekly:
npm audit + OSV-Scanner (vulnerable packages), gitleaks (secrets in the whole git history), Semgrep OSS (risky code patterns)
and an OWASP ZAP baseline scan of the app running on the runner's local stack. Dependabot opens security-fix PRs. Details in [SECURITY.md](SECURITY.md).

Server logs are structured (`src/lib/log.ts`): one JSON line per event (`ticket.created`, `mail.failed`, `cron.maintenance`…),
searchable in the Vercel logs, and never containing names, phones, addresses or descriptions.

## Deploy for free

1. **Supabase:** create a free project.
   - Apply the schema with `npx supabase link --project-ref <ref>` and then `npx supabase db push`.
   - **Authentication → Sign In / Providers → disable "Allow new users to sign up".**
2. **E-mail:** create a dedicated mailbox, e.g. a new Gmail account. Turn on 2-Step Verification and create an **App Password**.
   Then set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`.
3. **Vercel:** import the repo and set all variables from `.env.example`, including the `ORG_*` ones and `NEXT_PUBLIC_SITE_URL`.
4. **First manager:** `npm run add-tech -- <email> <password> "<name>" - manager`, run once with production values in `.env.local`. Everything else (more logins, team names, alert mailboxes, routing) is done in the app at `/admin/staff`.

> Free-tier limits change, so check the providers' current numbers. A personal Gmail account can send a few hundred e-mails a day, which comfortably covers this organization's volume.

## Roadmap

- [x] Analytics dashboard (managers only)
- [x] Import historical tickets from the existing Google Forms responses
- [x] SLA in business hours with overdue highlighting
- [x] SLA targets for work-stopping vs routine tickets (configurable), breach and near-breach marks, SLA compliance in analytics
- [x] Critical / regular split of all counts; red and bright-red queue rows for critical tickets
- [x] Admin screen for logins, teams and routing (`/admin/staff`)

## Project structure

```
src/
  app/
    page.tsx, ticket-form.tsx, actions.ts   # request form and submit action
    t/[token]/                              # requester tracking page (live refresh), rating, reopen
    admin/login/                            # technician login
    admin/(dash)/                           # team queues, ticket page, update/transfer/cancel actions
    admin/(dash)/staff/                     # managers: logins, roles, teams, alert mailboxes, routing
    admin/export/route.ts                   # CSV export
  lib/
    supabase/{server,admin,proxy}.ts        # RLS client, server-only privileged client, session refresh
    auth.ts                                 # data access layer: requireStaff()
    mail.ts, notifications.ts               # SMTP transport, HTML e-mail templates, who gets what
    org.ts, constants.ts, validation.ts, rate-limit.ts, log.ts
  proxy.ts                                  # guards /admin/*
supabase/migrations/                        # schema, routing, RLS, triggers, storage
scripts/add-technician.mjs                  # bootstrap the first manager (CLI)
scripts/demo/                               # fictional demo data + README screenshot generator (English)
```
