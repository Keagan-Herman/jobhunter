# JobHunter

A local-first, single-user AI job search tool. Finds relevant listings, scores them against your CV, tracks your applications, and drafts cover letters, all stored on your machine.

Live demo: https://jobhunter-amber.vercel.app (each visitor gets a private profile, see [Hosted demo](#hosted-demo)).

## What it is
A local-first, single-user job search tool built with Next.js. It pulls listings from Adzuna and JSearch, scores them against a parsed CV, tracks applications, and drafts cover letters using Groq models.

## Who it is for
People running their own job search who want one place to find, rank and track roles without handing their data to a hosted service.

## Features

- **Job scanning**: fetches live listings from Adzuna, JSearch and any company career pages you add (Greenhouse or Lever), removes duplicate listings, scores each one (0-100) against your parsed CV, seniority, work style, and salary expectations
- **CV parsing**: extracts skills, experience, and projects from a PDF (via `unpdf`) or Word `.docx` CV (read in `lib/docx-text.ts`, no extra dependency) + Groq, with a sample CV to try it without uploading your own
- **Cover letter generation**: context-aware drafts that reference the specific job and your background. Each draft is checked before you see it: figures that aren't in your profile or the listing are removed, and a second pass finds claims your profile doesn't back (roles, results, mentoring, tools on a project), rewrites the letter without them and removes any that remain
- **Behavioral calibration**: scoring improves as you skip or apply to roles
- **Application tracking**: status, contacts, interview dates, notes per listing, and a final outcome (offer, rejected, no reply, withdrew) that moves it to Closed
- **Follow-up reminders**: applying sets a follow-up date a week out; due follow-ups show on the dashboard and in the daily email
- **Score a job you found**: paste a link (company career pages, Greenhouse, Lever) or the description (LinkedIn, Indeed) and it's scored and added to your list
- **Keyboard shortcuts**: J/K to move, Enter to open, A applied, I interviewing, S skip, O open the listing, ? for the list
- **Daily shortlist**: a morning scan and an email of your top 5 new matches, with why each fits and what it's missing

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Database | SQLite (libSQL) + Drizzle ORM, Turso when hosted |
| AI | Groq SDK, gpt-oss-20b (scoring, CV parsing) and gpt-oss-120b (cover letters) |
| Styling | Tailwind CSS 4 |
| PDF | unpdf |
| Email | Resend |

## Setup

**Prerequisites:** Node.js 20+, API keys for Groq, Adzuna, and JSearch.

```bash
git clone https://github.com/Keagan-Herman/jobhunter.git
cd jobhunter
npm install
```

Create `.env.local`:

```env
GROQ_API_KEY=
ADZUNA_APP_ID=
ADZUNA_API_KEY=
JSEARCH_API_KEY=
RESEND_API_KEY=
NEXT_PUBLIC_SITE_URL=http://localhost:3000
CRON_SECRET=
# Daily shortlist email (optional)
RESEND_FROM=JobHunter <jobs@yourdomain.com>
DIGEST_EMAILS=you@example.com
```

To use a hosted database instead of the local file, also set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

```bash
npm run dev
```

The SQLite database is created automatically at `data/jobhunter.sqlite` on first run.

### Accounts

Sign-in uses [Better Auth](https://www.better-auth.com) with Google, GitHub, and email and password. Accounts are off until `BETTER_AUTH_SECRET` is set; without it the app works as before, with guest profiles only. Google and GitHub buttons only appear once their two keys are set; email and password is on unless `EMAIL_PASSWORD=off`.

```env
BETTER_AUTH_SECRET=     # at least 32 random characters: openssl rand -base64 32
BETTER_AUTH_URL=        # the production address, e.g. https://jobhunter.vercel.app
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
```

- **Google:** in Google Cloud Console, create an OAuth client of type "Web application" (set up the consent screen first, as External). Add `<BETTER_AUTH_URL>/api/auth/callback/google` as an authorised redirect URI.
- **GitHub:** in GitHub, Settings > Developer settings > OAuth Apps > New OAuth App. Set the homepage to `BETTER_AUTH_URL` and the callback URL to `<BETTER_AUTH_URL>/api/auth/callback/github`.
- Google asks for a privacy policy link before you can publish the sign-in screen. Use `<BETTER_AUTH_URL>/privacy`, and set `PRIVACY_CONTACT_EMAIL` to the address people should write to about their data. The page is a plain-language draft for POPIA, not legal advice.
- Set `BETTER_AUTH_URL` so the redirect address matches what you registered. Vercel preview addresses change per deploy, so test sign-in on production or add the preview address as an extra redirect.
- Guests can still use the app without an account. The first time someone signs in, the guest profile on that browser (jobs, scores, feedback, cover letters) moves into their account. Locally, the guest profile is `local-user`.
- Signing in with Google and GitHub using the same verified email gives one account.
- Email and password needs no email sending, so it works without a domain. The trade-off: there's no password reset and no check that the email belongs to the person (both need a sender on a domain). Because the email isn't checked, Better Auth won't join a later Google or GitHub sign-in with the same email onto a password account; that person is told to sign in the way they did before. Passwords must be at least 10 characters.
- Email codes are built in too, but only switch on when `RESEND_FROM` is set, because they need a sender on a domain verified in Resend. With Resend's shared `onboarding@resend.dev` sender, codes would only reach your own Resend email.
- The auth tables (`auth_user`, `auth_session`, `auth_account`, `auth_verification`, `auth_rate_limit`) are created by `initDb()`. A signed-in person's `profiles.id` is their `auth_user.id`.
- The `@better-auth/expo` plugin is on, so the planned phone app can sign in against the same server (`APP_SCHEME`, default `jobhunter://`).

### Analytics

`<Analytics />` from `@vercel/analytics` records page views, plus three events: `signed_in`, `scan_completed` and `job_applied`. Turn on Web Analytics for the project in Vercel to see them.

### Daily shortlist

`vercel.json` runs `/api/cron/daily` at 04:00 UTC (06:00 in South Africa). For each profile with an email and Email Updates on, it scans, builds the day's shortlist (up to 5 of the best scored matches not shown on an earlier day, from the last 7 days, at or above the person's minimum score, 60 by default) and emails it, plus up to 5 applications whose follow-up is due. A day with neither sends nothing. The phone app shows the same stored shortlist. People with the phone notification on and a phone registered are included too: each phone gets one notification a day when the shortlist has a job still to swipe (Expo push, logged in `push_log`; the next run reads Expo's receipts and stops sending to phones that uninstalled the app). Optional `EXPO_ACCESS_TOKEN`: set it if you turn on enhanced push security in Expo.

- `CRON_SECRET` must be set; Vercel sends it as a Bearer token. Without it the route refuses every call.
- Only addresses listed in `DIGEST_EMAILS` (comma separated) are scanned and emailed. This keeps the daily scan's AI and email costs to the people you choose.
- `RESEND_FROM` must use a domain verified in Resend. Without it, mail comes from `onboarding@resend.dev`, which Resend only delivers to the email on your own Resend account.
- On Vercel Hobby a cron runs once a day and a function stops after 60 seconds, so each run serves one or two people, oldest scan first.
- Add company career pages in your profile, one per line: `greenhouse:company`, `lever:company`, or the board's link.

## Hosted demo

The Vercel deployment is a portfolio demo, not a multi-user product.

- Each guest gets a private profile through an httpOnly cookie that lasts 30 days, so nobody sees anyone else's jobs. Signing in keeps the data for good and makes it available on any device.
- Vercel instances have a private, read-only filesystem, so the demo stores data in Turso (hosted SQLite) via `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Without them it falls back to a per-instance temp file that loses data between requests.
- All visitors share one Groq key. A scan saves at most 12 jobs (best stack match first) and scores as many as Groq's rate limit allows in about 40 seconds; the rest are saved as "Not scored" and Recalibrate scores them a minute later. Scoring calls stop retrying once there isn't time left (`lib/deadline-retry.ts`), so a scan always finishes inside Vercel's 60 second limit.
- Daily limits protect the shared keys. Each person gets 3 scans, 3 recalibrations, 10 cover letters, 5 CV uploads and 10 scored links a day, and the whole site has its own daily caps (150 scans, 150 recalibrations, 300 cover letters, 100 CV uploads, 200 scored links), because a guest can clear their cookie and come back as someone new. Counts reset at midnight UTC. Change them with `LIMIT_SCAN_PER_DAY`, `LIMIT_RESCORE_PER_DAY`, `LIMIT_COVER_LETTER_PER_DAY`, `LIMIT_PARSE_CV_PER_DAY`, `LIMIT_SCORE_LINK_PER_DAY` and the matching `SITE_LIMIT_..._PER_DAY`. Signed-in emails in `UNLIMITED_EMAILS` (comma separated) skip the personal limit. `USAGE_LIMITS=off` turns limits off. They never apply when running locally, and the daily email scan doesn't count.

## Development

```bash
npm run dev      # dev server
npm run build    # production build
npm run lint     # ESLint
npm test         # Jest test suite
npx jest tests/lib/retry.test.ts  # single test file
```

## Privacy

Run locally, all data (CV, job listings, application history, AI signals) stays in `data/`. The only external calls are the job APIs at scan time and Groq for AI processing. The hosted demo stores visitor data in Turso instead.
