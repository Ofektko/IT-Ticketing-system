# IT Helpdesk – Ticketing System

> מערכת לניהול קריאות שירות IT: עובדים פותחים קריאה בטופס פשוט (בלי הזדהות), צוות המחשוב מנהל, משייך ועונה מלוח בקרה מאובטח.

A lightweight, free-to-run IT service desk built for an organization of ~600 employees.
It replaces a Google Form + spreadsheet workflow with a real ticket lifecycle: intake → triage → assignment → resolution, with a status page for the requester and a dashboard for technicians.

The request form deliberately asks for **exactly the same fields as the organization's existing Google Form**, nothing more, so employees see a familiar form while IT gets a real workflow behind it.

![Dashboard](docs/screenshots/dashboard.png)

## Features

**For employees (no login required)**
- Hebrew, RTL, mobile-friendly form with the original seven fields: full name, email (optional, for status updates), phone, floor (fixed list), room/area, request type (14 types + "other" with free text), detailed description
- Context-aware guidance: for example, choosing *computer installation* requires a serial number in the description, and this is enforced on the server
- A prominent "no classified information" notice
- Remembers personal details on the device, so repeat requests take seconds
- After submitting: a ticket number and a private tracking link showing live status and replies from IT

**For technicians**
- KPI cards: open, unhandled, critical, opened today, resolved in the last 7 days, average resolution time
- Filters (status, request type, urgency, floor, assignee), search by ticket #, name, phone, room or description text, plus pagination
- Ticket page: change status, **urgency (set by IT during triage, not by the requester)** and assignee. Two kinds of comments: **internal notes** and **public replies** (the requester sees only public replies)
- Full audit timeline of every change. First response and resolution times are recorded automatically
- Excel-compatible CSV export (UTF-8 BOM for Hebrew)
- Optional **Microsoft Teams** channel notification for every new ticket

| Request form | Requester tracking page | Ticket handling |
|---|---|---|
| ![Form](docs/screenshots/request-form.png) | ![Tracking](docs/screenshots/tracking.png) | ![Ticket](docs/screenshots/ticket.png) |

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend + backend | **Next.js 16** (App Router, Server Components, Server Actions) | One codebase, no separate API server |
| Database | **PostgreSQL** on **Supabase** | Free tier, Row Level Security, built-in auth |
| Auth | Supabase Auth (email + password, technicians only) | Public sign-up disabled |
| Validation | **Zod** | The same schema validates every input on the server |
| Styling | Tailwind CSS 4 | |
| Hosting | Vercel (free) + Supabase (free) | **$0/month** |

## Architecture & security design

```
 Employee (anonymous)                      Technician (logged in)
        │                                          │
        ▼                                          ▼
 Next.js Server Action ──(secret key, server-only)──┐   Next.js (user session, RLS enforced)
   • Zod validation                                 │          │
   • honeypot + IP rate limit                       ▼          ▼
                                             ┌────────────────────────┐
                                             │ Supabase Postgres + RLS │
                                             └────────────────────────┘
```

Key decisions:

1. **Anonymous intake without an open database.** Anonymous users never talk to the database directly. Every table has RLS enabled and **no policy for the `anon` role**, so even with the public key nobody can read or insert data through the REST API. Submissions go through a Server Action that validates the input and only then writes with the server-only secret key.
2. **Defense in depth for staff access.** Being logged in is not enough. RLS policies call `is_staff()`, which requires an active row in `technicians`. A user that somehow gets an auth account still sees zero rows. This was verified in testing.
3. **Private tracking links.** Requesters get an unguessable UUID link, not a sequential ID, so ticket #1005 can't be viewed by changing a number in the URL. The public page selects only non-sensitive fields and only `is_public` replies.
4. **Abuse protection.** A honeypot field catches bots. A per-IP rate limit is stored as a **salted hash**, never the raw IP. The limit is deliberately generous because an entire office often shares one public IP behind NAT.
5. **Data minimization.** The form collects only what the existing process collects, and there are no file uploads, which removes the risk of sensitive screenshots. The Teams notification carries the request type and location, but never the free-text description.
6. **Configuration outside the code.** The form title, unit name and floor list come from environment variables (`ORG_*`), so this public repository holds no internal organizational details.
7. **Business logic in the database.** Triggers keep `updated_at`, `first_response_at` and `resolved_at` correct no matter which client changes a ticket. That makes SLA metrics reliable.
8. **CSV formula injection** is neutralized in the export.

Schema: [`supabase/migrations/20261214000000_init.sql`](supabase/migrations/20261214000000_init.sql)

## Run locally

Requirements: Node 20+, Docker (for the local Supabase stack).

```bash
npm install
npm run db:start            # starts local Supabase and applies migrations
cp .env.example .env.local  # paste the keys printed by db:start
npm run add-tech -- you@example.com 'StrongPassw0rd!' "Your Name" admin
npm run dev                 # http://localhost:3000  ·  dashboard: /admin
```

## Deploy for free (production)

1. **Supabase:** create a free project at supabase.com.
   - Apply the schema: `npx supabase link --project-ref <ref>` then `npx supabase db push`, or paste the migration file into the SQL Editor.
   - **Authentication → Sign In / Providers → disable "Allow new users to sign up".**
   - Copy the project URL, the publishable key and the secret key (Settings → API Keys).
2. **Vercel:** import the GitHub repo and set the environment variables from `.env.example`.
   Set `NEXT_PUBLIC_SITE_URL` to your Vercel URL, generate `IP_HASH_SALT` with `openssl rand -hex 32`,
   and set the `ORG_*` variables (form title, unit name, comma-separated floor list).
3. **Technicians:** run `npm run add-tech` locally with the production values in `.env.local`.
4. **Optional, Teams notifications:** in the IT channel go to ⋯ → *Workflows* → "Post to a channel when a webhook request is received". Copy the URL into `TEAMS_WEBHOOK_URL`.
5. Share the link with employees: pin it in Teams, set it as an Edge/Chrome favorite through Intune or GPO, or use a QR code on printers.

> Supabase's free tier pauses projects after a week with no activity. Daily use by employees keeps it awake. Check current free-tier limits on the Supabase site.

## Roadmap

- [ ] Email notifications to the requester on status change (Resend free tier)
- [ ] Microsoft Entra ID (Azure AD) SSO for technicians
- [ ] Canned responses and a knowledge base of common fixes
- [ ] SLA targets per urgency with breach highlighting
- [ ] Import historical tickets from the existing Google Forms responses (CSV)
- [ ] Charts: tickets per request type and floor over time

## Project structure

```
src/
  app/
    page.tsx, ticket-form.tsx, actions.ts   # public request form + submit action
    t/[token]/page.tsx                      # requester tracking page
    admin/login/                            # technician login
    admin/(dash)/                           # dashboard, ticket page, actions
    admin/export/route.ts                   # CSV export
  lib/
    supabase/{server,admin,proxy}.ts        # RLS client, server-only privileged client, session refresh
    org.ts                                  # organization settings from env (title, floors)
    auth.ts                                 # data access layer: requireStaff()
    validation.ts, constants.ts, rate-limit.ts, notify.ts
  proxy.ts                                  # guards /admin/*
supabase/migrations/                        # schema, RLS, triggers
scripts/add-technician.mjs
```
