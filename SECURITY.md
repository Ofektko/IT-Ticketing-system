# Security

## Reporting a vulnerability

Please **do not open a public issue**. Report privately to the repository owner
(once the repository is public: **Security → Report a vulnerability** on GitHub).
Include what you found, how to reproduce it, and the impact. You'll get an answer within a few days.

Only the latest version on `main` (deployed to Vercel) is supported.

## Automated checks (all free)

| Tool | When | What it catches |
|---|---|---|
| **npm audit** | every push / PR, weekly | Dependencies with known high/critical vulnerabilities (GitHub Advisory Database) |
| **OSV-Scanner** (Google) | every push / PR, weekly | Same idea from the OSV database, a second source |
| **Dependabot** | continuously | Alerts and security-fix PRs for vulnerable packages; monthly PR for CI actions. Routine version bumps are off (upgrades need the owner's OK) |
| **gitleaks** | every push / PR, weekly | API keys, passwords and tokens committed anywhere in the git history |
| **Semgrep OSS** | every push / PR, weekly | Risky code patterns (XSS, injection, unsafe redirects, hard-coded secrets) in JS/TS/React/Next.js; fails on ERROR-level findings |
| **OWASP ZAP baseline** | every push / PR, weekly | Scans the *running* app (local stack on the CI runner, never production) for missing headers, cookie flags, information leaks. Accepted alerts: [`.zap/rules.tsv`](.zap/rules.tsv) |
| **Playwright security tests** | every push / PR | RLS (public key can't read/write, ratings managers-only, no self-promotion), cron secret, security headers and CSP nonce, httpOnly cookie, login lockout, fake-image upload ([`tests/e2e/security.spec.ts`](tests/e2e/security.spec.ts), [`tests/e2e/hardening.spec.ts`](tests/e2e/hardening.spec.ts)) |

CodeQL and GitHub secret scanning are not used while the repository is private: on private repositories they
require a paid GitHub Advanced Security license. If the repository is made public, enable both
(Settings → Code security) – they are free for public repositories.

## Protections in the app

- **Database:** RLS on every table; the `anon` role has no grants at all; staff access requires an active
  row in `technicians` (`is_staff()` / `is_manager()`); trigger functions can't be called directly.
- **Public form:** Zod validation, honeypot, per-IP rate limit (hashed IP, `RATE_LIMIT_MAX`), uploads limited to
  5 MB and checked by content (magic bytes) as well as declared type, private storage bucket with type/size limits.
- **Staff login:** failed attempts counted per hashed IP (`LOGIN_RATE_LIMIT_MAX`, default 10 per 15 minutes);
  public sign-up disabled in Supabase Auth; session cookie `httpOnly`, `SameSite=Lax`, `Secure` on Vercel.
- **Browser:** nonce-based CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `Cross-Origin-Opener-Policy` (`src/lib/security-headers.ts`, `src/proxy.ts`).
- **Endpoints:** `/api/cron/maintenance` requires `CRON_SECRET` (constant-time compare); `/api/health` reveals only up/down.
- **Exports:** CSV cells that start with `= + - @`, tab or CR are neutralised (spreadsheet formula injection).
- **Logs:** ids and event names only, never personal data (`src/lib/log.ts`).

## Recommended settings outside the code

- Supabase Auth: minimum password length 10 (the app already enforces 10 for passwords it sets),
  "password changed" notification e-mails on, and leaked-password protection if the plan allows it.
- GitHub: Dependabot alerts and security updates on; branch protection on `main` requiring the CI and Security checks.
- Check the live headers after a deploy with [securityheaders.com](https://securityheaders.com) or
  [Mozilla HTTP Observatory](https://developer.mozilla.org/en-US/observatory) (read-only checks, safe for production).
