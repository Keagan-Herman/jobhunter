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
- Schema defined in `lib/db/schema.ts`. The database is auto-initialized via `initDb()` in `lib/db/index.ts` using raw `CREATE TABLE IF NOT EXISTS` SQL, schema changes require manual `ALTER TABLE` or deleting the `.sqlite` file.
- Identity is `ensureLocalUser()` in `lib/db/user.ts`: the signed-in Better Auth user's id when there is a session, otherwise a guest (`local-user` locally, a `jh_visitor` cookie on Vercel). On first sign-in `claimGuestProfile` moves the guest's rows to the account; add any new table with a `user_id` column to it. Accounts are off unless `BETTER_AUTH_SECRET` is set (`lib/auth-enabled.ts`), and `getAuth()` in `lib/auth.ts` builds Better Auth lazily so a missing secret never breaks imports.
- Sign-in methods come from env (`lib/auth-methods.ts`): Google and GitHub when both keys are set, email codes only when `RESEND_FROM` is set.
- Better Auth tables live in `lib/db/schema.ts` (`authUser`, `authSession`, ...) with Better Auth's camelCase property names; their SQL is in `initDb()`.
- **Naming**: DB columns and API payloads use `snake_case`; React state and TypeScript variables use `camelCase`.

### AI Integration

- All AI calls go through `lib/groq.ts` (Groq SDK, gpt-oss-120b).
- Job scoring (`lib/scoring.ts`, shared by `/api/jobs` and `/api/rescore`) uses `generateJson` in `lib/groq.ts`, which asks Groq for strict JSON Schema output, then `normaliseScoreResult` in `lib/score-result.ts` clamps and cleans it. A failed or skipped score is saved as `score: null` with `score_is_fallback: true` and shown as "Not scored", never as a number. Other routes still ask for "JSON-only, no markdown" and sanitize with `.replace(/```json|```/g, '')` before `JSON.parse`.
- Scanning lives in `lib/scan.ts` (`runScan`), shared by `/api/jobs` (Scan button, 30 minute cooldown) and `/api/cron/daily` (no cooldown). Sources are in `lib/sources/` (Adzuna, JSearch, Greenhouse and Lever career boards from `profiles.career_boards`); `lib/dedupe.ts` drops the same role found twice by company, title and city.
- Email: `lib/digest.ts` sends the top new matches through Resend, only to addresses in `DIGEST_EMAILS`. The email HTML is built and escaped in `lib/digest-email.ts`. `/api/notify` and `/api/cron/daily` check `CRON_SECRET` via `lib/cron-auth.ts`.
- `lib/retry.ts` (exponential backoff), `lib/timeout.ts` (~10 to 15s cap), `lib/cache.ts` (checks `jobs` table before API call).

## Fragile Areas

- **`lib/db/index.ts` `initDb()`**: Raw SQL schema bootstrap, any new table must be added here manually. New columns on existing tables go in `ADDED_COLUMNS`, which adds them with `ALTER TABLE` on start-up.
- **`created_at` timestamps** are SQLite `CURRENT_TIMESTAMP` (`YYYY-MM-DD HH:MM:SS`, UTC). Compare them with `sqliteTimestamp()` from `lib/digest-email.ts`, not an ISO string.
- **`lib/matching.ts`**: Per-skill regex patterns (word boundaries, case-sensitive for acronyms and everyday words like Go, HR, Lean) plus seniority/work style detection. Add a test in `tests/lib/profile.test.ts` for any new keyword, since plain substring matching gives false hits.
- **Tests**: TESTING.md references mocking Supabase (pre-migration). Mock the Drizzle client (`lib/db/index.ts`) instead.
