// Daily limits on the things that cost money or Groq quota, so one visitor (or a script) can't use up
// the free tiers for everyone. Pure helpers live here so they can be tested without a database;
// lib/usage.ts does the counting.

export type UsageKind = 'scan' | 'rescore' | 'cover_letter' | 'parse_cv' | 'score_link'

export const USAGE_KINDS: UsageKind[] = ['scan', 'rescore', 'cover_letter', 'parse_cv', 'score_link']

// Per person per day, and for the whole site per day (guests can clear their cookie and come back as
// someone new, so the site-wide cap is what actually protects the API keys).
const DEFAULT_PER_USER: Record<UsageKind, number> = { scan: 3, rescore: 3, cover_letter: 10, parse_cv: 5, score_link: 10 }
const DEFAULT_SITE: Record<UsageKind, number> = { scan: 150, rescore: 150, cover_letter: 300, parse_cv: 100, score_link: 200 }

export const SITE_SUBJECT = '*'

type Env = Record<string, string | undefined>

function envNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback
}

// LIMIT_SCAN_PER_DAY, LIMIT_COVER_LETTER_PER_DAY, ... and SITE_LIMIT_SCAN_PER_DAY, ... override the defaults.
export function limitsFor(kind: UsageKind, env: Env): { perUser: number; site: number } {
  const name = kind.toUpperCase()
  return {
    perUser: envNumber(env[`LIMIT_${name}_PER_DAY`], DEFAULT_PER_USER[kind]),
    site: envNumber(env[`SITE_LIMIT_${name}_PER_DAY`], DEFAULT_SITE[kind]),
  }
}

// Limits only apply on the hosted app. Running it on your own computer is your own API keys.
export function limitsActive(env: Env): boolean {
  return Boolean(env.VERCEL) && env.USAGE_LIMITS !== 'off'
}

// UNLIMITED_EMAILS: comma-separated emails of signed-in accounts that skip the per-person limit
// (the owner, for example). The site-wide cap still applies to them.
export function isUnlimited(email: string | null | undefined, env: Env): boolean {
  if (!email) return false
  const list = (env.UNLIMITED_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean)
  return list.includes(email.trim().toLowerCase())
}

// Counts reset at midnight UTC (02:00 in South Africa).
export function usageDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

const LABELS: Record<UsageKind, string> = {
  scan: 'scans',
  rescore: 'recalibrations',
  cover_letter: 'cover letters',
  parse_cv: 'CV uploads',
  score_link: 'scored links',
}

export function limitMessage(kind: UsageKind, scope: 'user' | 'site', limit: number): string {
  return scope === 'user'
    ? `You've used today's ${limit} ${LABELS[kind]}. The limit resets at midnight UTC.`
    : `JobHunter has reached its shared daily limit for ${LABELS[kind]}. Please try again tomorrow.`
}
