# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start development server
npm run build      # Production build
npm run lint       # Run ESLint
npm test           # Run all tests (Jest)
```

Run a single test file:
```bash
npx jest tests/lib/retry.test.ts
```

## Architecture

**JobHunter** is a Next.js 16 App Router application, a local-first, single-user AI job search tool.

### Routing & Middleware

- `proxy.ts` acts as Next.js middleware (replaces `middleware.ts`), keep its matcher patterns in sync with actual routes. Do not add auth logic here without care.

### Database

- SQLite via `@libsql/client` + Drizzle ORM. Locally the DB file lives at `data/jobhunter.sqlite`. On the hosted demo set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` so every Vercel instance shares one database (the per-instance `/tmp` fallback loses data between requests).
- Schema defined in `lib/db/schema.ts`. `initDb()` in `lib/db/index.ts` creates missing tables with raw `CREATE TABLE IF NOT EXISTS` SQL, then runs the numbered `MIGRATIONS` that are not yet recorded in `schema_migrations`. To change an existing database, add a migration at the end with the next number and also update the `CREATE TABLE` SQL and `schema.ts`; never edit a migration that has shipped. Each step must be safe to run twice (use `addColumns`, `IF NOT EXISTS`, `INSERT OR IGNORE`).
- Identity is `ensureLocalUser()` in `lib/db/user.ts`: the signed-in Better Auth user's id when there is a session, otherwise a guest (`local-user` locally, a `jh_visitor` cookie on Vercel). On first sign-in `claimGuestProfile` moves the guest's rows to the account; add any new table with a `user_id` column to it. Accounts are off unless `BETTER_AUTH_SECRET` is set (`lib/auth-enabled.ts`), and `getAuth()` in `lib/auth.ts` builds Better Auth lazily so a missing secret never breaks imports.
- Sign-in methods come from env (`lib/auth-methods.ts`): Google and GitHub when both keys are set, email and password unless `EMAIL_PASSWORD=off`, email codes only when `RESEND_FROM` is set. Password accounts' emails are unverified, so never set Better Auth's `accountLinking.requireLocalEmailVerified` to false or add trusted providers: that would let someone pre-register another person's email and share their account.
- Better Auth tables live in `lib/db/schema.ts` (`authUser`, `authSession`, ...) with Better Auth's camelCase property names; their SQL is in `initDb()`.
- **Naming**: DB columns and API payloads use `snake_case`; React state and TypeScript variables use `camelCase`.

### AI Integration

- All AI calls go through `lib/groq.ts` (Groq SDK, gpt-oss-120b).
- Job scoring (`lib/scoring.ts`, shared by `/api/jobs` and `/api/rescore`) uses `generateJson` in `lib/groq.ts`, which asks Groq for strict JSON Schema output, then `normaliseScoreResult` in `lib/score-result.ts` clamps and cleans it. A failed or skipped score is saved as `score: null` with `score_is_fallback: true` and shown as "Not scored", never as a number. Other routes still ask for "JSON-only, no markdown" and sanitize with `.replace(/```json|```/g, '')` before `JSON.parse`.
- Scanning lives in `lib/scan.ts` (`runScan`), shared by `/api/jobs` (Scan button, 30 minute cooldown) and `/api/cron/daily` (no cooldown). Sources are in `lib/sources/` (Adzuna, JSearch, Greenhouse and Lever career boards from `profiles.career_boards`); `lib/dedupe.ts` drops the same role found twice by company, title and city.
- Phone app API: `/api/v1/*` serves the companion app (separate repo). Routes use `withAccount` and `readJson` from `lib/v1/http.ts` (signed-in only, JSON only, no-store, generic 500s); input checks are pure in `lib/v1/rules.ts`; queries in `lib/v1/queries.ts`; response shapes in `types/api-v1.ts`, which the app copies. The daily shortlist is stored in `shortlist_items` by `lib/shortlist.ts` and shared by the email, push and app. Saving, skipping and applying go through `recordJobAction` in `lib/job-actions.ts` (web and app alike); "saved" is status `pending` plus `saved_at`. App decisions carry a `client_id` so retries count once. Any new per-user table must also be added to `claimGuestProfile` and `deleteAccount`. Push: `lib/push.ts` (send, once per phone per day via `push_log`'s unique index; receipts) with pure parts in `lib/push-rules.ts`; called from the daily cron.
- Email: `lib/digest.ts` sends the day's stored shortlist through Resend, only to addresses in `DIGEST_EMAILS`. The email HTML is built and escaped in `lib/digest-email.ts`. `/api/notify` and `/api/cron/daily` check `CRON_SECRET` via `lib/cron-auth.ts`.
- Job text in prompts: `lib/job-text.ts` trims a description to its requirements and role sections (`focusDescription`) and wraps it in `<job_listing>` tags (`fenceUntrusted`) so a listing can't give the model instructions. Use both for any new prompt that includes listing text.
- Salaries: `lib/salary.ts`. Jobs keep the source's currency and pay period (`salary_currency`, `salary_period`); the profile minimum is annual in the profile country's currency. Only compare the two through `salaryBelowMinimum`, which returns null when they can't be compared. Adzuna gives annual salaries in the searched country's currency and only a description snippet (`description_is_snippet`).
- Daily limits: `lib/usage.ts` (`takeDailyLimit(userId, kind)`) counts scans, recalibrations, cover letters, CV uploads and scored links per person and site-wide in `usage_counts`, only on Vercel. Defaults and env overrides are in `lib/usage-limits.ts`. Call it in any new route that spends Groq or API quota, after `ensureLocalUser()`.
- Scoring a pasted job: `/api/score-link` takes a link or pasted text. `lib/job-link.ts` (pure) parses the link and reads a page's JobPosting data or text; `lib/link-job.ts` fetches it through `lib/safe-fetch.ts`, which refuses private and local addresses (`lib/net-guard.ts`) on every redirect hop and caps time and size. Any new server-side fetch of a user-supplied URL must go through `safeFetchText`. Saving reuses `saveScoredJob` from `lib/scan.ts`.
- Applications: `jobs.status` is where it is in the pipeline (pending, applied, interviewing, skipped) and `jobs.outcome` is how it ended (offer, rejected, ghosted, withdrew; null while open). The dashboard's Closed tab is any job with an outcome. `jobs.applied_at` is set the first time it's marked applied or interviewing, with a default `follow_up_date` a week later. Follow-up rules are in `lib/follow-up.ts` (pure), shared by the dashboard and the daily email.
- `lib/retry.ts` (exponential backoff), `lib/timeout.ts` (~10 to 15s cap), `lib/cache.ts` (checks `jobs` table before API call).

## Fragile Areas

- **`lib/db/index.ts` `initDb()`**: Raw SQL schema bootstrap plus numbered `MIGRATIONS`. A new table or column needs both the `CREATE TABLE` SQL (for new databases) and a migration (for existing ones such as the hosted Turso database).
- **`created_at` timestamps** are SQLite `CURRENT_TIMESTAMP` (`YYYY-MM-DD HH:MM:SS`, UTC). Compare them with `sqliteTimestamp()` from `lib/digest-email.ts`, not an ISO string.
- **`lib/matching.ts`**: Per-skill regex patterns (word boundaries, case-sensitive for acronyms and everyday words like Go, HR, Lean) plus seniority/work style detection. Add a test in `tests/lib/profile.test.ts` for any new keyword, since plain substring matching gives false hits.
- **Tests**: TESTING.md references mocking Supabase (pre-migration). Mock the Drizzle client (`lib/db/index.ts`) instead.
