// Pure rules for the phone app's API (/api/v1). No imports, so they run in tests without a database.

export const SHORTLIST_SIZE = 5
export const DEFAULT_SHORTLIST_MIN_SCORE = 60
// The shortlist only looks back this far for matches it hasn't shown yet.
export const SHORTLIST_LOOKBACK_DAYS = 7
// Days run on South African time, so the 06:00 shortlist and an evening check land on the same date.
export const SHORTLIST_TIME_ZONE = 'Africa/Johannesburg'

const DAY_MS = 24 * 60 * 60 * 1000

// "YYYY-MM-DD" for the given moment in the shortlist's time zone.
export function shortlistDate(now: Date, timeZone = SHORTLIST_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function isShortlistDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

// SQLite CURRENT_TIMESTAMP shape ("YYYY-MM-DD HH:MM:SS", UTC) for the oldest job the shortlist may pick.
export function shortlistSince(now: Date, days = SHORTLIST_LOOKBACK_DAYS): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString().replace('T', ' ').slice(0, 19)
}

export function clampMinScore(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_SHORTLIST_MIN_SCORE
  return Math.min(100, Math.max(0, Math.round(n)))
}

// What the person has done with a job, as the app shows it.
export type Decision = 'pending' | 'saved' | 'skipped' | 'applied' | 'interviewing'

export function decisionOf(job: { status: string | null; saved_at?: string | null }): Decision {
  switch (job.status) {
    case 'skipped': return 'skipped'
    case 'applied': return 'applied'
    case 'interviewing': return 'interviewing'
    default: return job.saved_at ? 'saved' : 'pending'
  }
}

// Pipeline lists in the app. "saved" is a pending job the person kept; "closed" is any job with an outcome.
export const PIPELINE_STATUSES = ['saved', 'applied', 'interviewing', 'closed', 'skipped'] as const
export type PipelineStatus = (typeof PIPELINE_STATUSES)[number]

export function parsePipelineStatus(value: unknown): PipelineStatus | null {
  return typeof value === 'string' && (PIPELINE_STATUSES as readonly string[]).includes(value) ? (value as PipelineStatus) : null
}

export const PAGE_SIZE = 30

// Cursors are plain offsets; one person's pipeline is small enough that this stays cheap.
export function parseCursor(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : NaN
  return Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : 0
}

export function parseDays(value: unknown, fallback = 7): number {
  const n = typeof value === 'string' ? Number(value) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 30 ? n : fallback
}

// Decisions the app can send. "undo" takes back an earlier save or skip by its client id.
export const DECISION_ACTIONS = ['save', 'skip', 'applied', 'interviewing', 'undo'] as const
export type DecisionAction = (typeof DECISION_ACTIONS)[number]

// Skip reasons offered as chips in the app. Free text is accepted too, up to MAX_REASON_LENGTH.
export const SKIP_REASONS = ['stack', 'seniority', 'salary', 'location', 'not interested'] as const
const MAX_REASON_LENGTH = 200
const CLIENT_ID = /^[A-Za-z0-9_-]{8,64}$/

export type DecisionInput =
  | { action: 'save' | 'skip' | 'applied' | 'interviewing'; clientId: string; reason: string | null }
  | { action: 'undo'; clientId: string; undoClientId: string }

export function parseDecision(body: unknown): DecisionInput | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Send a JSON object.' }
  const b = body as Record<string, unknown>
  if (typeof b.action !== 'string' || !(DECISION_ACTIONS as readonly string[]).includes(b.action)) {
    return { error: `action must be one of ${DECISION_ACTIONS.join(', ')}.` }
  }
  if (typeof b.client_id !== 'string' || !CLIENT_ID.test(b.client_id)) {
    return { error: 'client_id must be 8 to 64 letters, digits, - or _.' }
  }
  const action = b.action as DecisionAction
  if (action === 'undo') {
    if (typeof b.undo_client_id !== 'string' || !CLIENT_ID.test(b.undo_client_id)) {
      return { error: 'undo_client_id must be the client_id of the decision to take back.' }
    }
    return { action, clientId: b.client_id, undoClientId: b.undo_client_id }
  }
  let reason: string | null = null
  if (b.reason !== undefined && b.reason !== null) {
    if (typeof b.reason !== 'string') return { error: 'reason must be text.' }
    reason = b.reason.trim().slice(0, MAX_REASON_LENGTH) || null
  }
  return { action, clientId: b.client_id, reason: action === 'skip' ? reason : null }
}

// Signal type for the scorer's learned signals, from a skip reason (same rule the web app uses).
export function signalTypeFor(reason: string): 'stack' | 'seniority' | 'salary' | 'location' | 'preference' {
  const r = reason.toLowerCase()
  if (r.includes('stack')) return 'stack'
  if (r.includes('senior')) return 'seniority'
  if (r.includes('salary')) return 'salary'
  if (r.includes('location')) return 'location'
  return 'preference'
}

// Tracking fields the app may change, with their checks. Same fields as the web's /api/jobs/update.
const DATE_TIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type TrackingUpdate = Partial<{
  notes: string | null
  interview_date: string | null
  contact_name: string | null
  contact_email: string | null
  offer_amount: number | null
  follow_up_date: string | null
}>

export function parseTracking(body: unknown): TrackingUpdate | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Send a JSON object.' }
  const b = body as Record<string, unknown>
  const out: TrackingUpdate = {}

  const text = (key: 'notes' | 'contact_name', max: number): string | undefined => {
    if (!(key in b)) return undefined
    const v = b[key]
    if (v === null) { out[key] = null; return undefined }
    if (typeof v !== 'string') return `${key} must be text or null.`
    out[key] = v.slice(0, max).trim() || null
    return undefined
  }
  const date = (key: 'interview_date' | 'follow_up_date'): string | undefined => {
    if (!(key in b)) return undefined
    const v = b[key]
    if (v === null || v === '') { out[key] = null; return undefined }
    if (typeof v !== 'string' || !DATE_TIME.test(v) || Number.isNaN(new Date(v).getTime())) {
      return `${key} must be a date like 2026-12-20 or 2026-12-20T09:00, or null.`
    }
    out[key] = v
    return undefined
  }

  const problem =
    text('notes', 5000) ??
    text('contact_name', 200) ??
    date('interview_date') ??
    date('follow_up_date') ??
    (() => {
      if (!('contact_email' in b)) return undefined
      const v = b.contact_email
      if (v === null || v === '') { out.contact_email = null; return undefined }
      if (typeof v !== 'string' || v.length > 254 || !EMAIL.test(v.trim())) return 'contact_email does not look like an email address.'
      out.contact_email = v.trim()
      return undefined
    })() ??
    (() => {
      if (!('offer_amount' in b)) return undefined
      const v = b.offer_amount
      if (v === null) { out.offer_amount = null; return undefined }
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e9) return 'offer_amount must be a positive number or null.'
      out.offer_amount = v
      return undefined
    })()

  if (problem) return { error: problem }
  if (!Object.keys(out).length) return { error: 'Nothing to change.' }
  return out
}

export type SettingsUpdate = Partial<{ push_enabled: boolean; shortlist_min_score: number; email_notifications: boolean }>

export function parseSettings(body: unknown): SettingsUpdate | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Send a JSON object.' }
  const b = body as Record<string, unknown>
  const out: SettingsUpdate = {}
  for (const key of ['push_enabled', 'email_notifications'] as const) {
    if (!(key in b)) continue
    if (typeof b[key] !== 'boolean') return { error: `${key} must be true or false.` }
    out[key] = b[key] as boolean
  }
  if ('shortlist_min_score' in b) {
    const v = b.shortlist_min_score
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 100) {
      return { error: 'shortlist_min_score must be a whole number from 0 to 100.' }
    }
    out.shortlist_min_score = v
  }
  if (!Object.keys(out).length) return { error: 'Nothing to change.' }
  return out
}

// Expo push tokens look like ExponentPushToken[xxxx] (older SDKs) or ExpoPushToken[xxxx].
const PUSH_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/

export interface DeviceInput { token: string; platform: 'android' | 'ios'; appVersion: string | null }

export function isPushToken(value: unknown): value is string {
  return typeof value === 'string' && PUSH_TOKEN.test(value)
}

export function parseDevice(body: unknown): DeviceInput | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Send a JSON object.' }
  const b = body as Record<string, unknown>
  if (!isPushToken(b.token)) return { error: 'token must be an Expo push token.' }
  if (b.platform !== 'android' && b.platform !== 'ios') return { error: 'platform must be android or ios.' }
  let appVersion: string | null = null
  if (b.app_version !== undefined && b.app_version !== null) {
    if (typeof b.app_version !== 'string' || !/^[0-9A-Za-z.+-]{1,32}$/.test(b.app_version)) {
      return { error: 'app_version must be a short version string.' }
    }
    appVersion = b.app_version
  }
  return { token: b.token, platform: b.platform, appVersion }
}

// Skills gap: which missing skills come up most across recent matches.
export interface GapJob { id: string; missing_skills: string[] | null }
export interface GapSkill { skill: string; count: number; job_ids: string[] }

export function countMissingSkills(jobs: GapJob[], limit = 15, jobsPerSkill = 10): GapSkill[] {
  const bySkill = new Map<string, { names: Map<string, number>; jobIds: string[] }>()
  for (const job of jobs) {
    const seen = new Set<string>()
    for (const raw of job.missing_skills || []) {
      if (typeof raw !== 'string') continue
      const name = raw.trim()
      const key = name.toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      const entry = bySkill.get(key) ?? { names: new Map<string, number>(), jobIds: [] }
      entry.names.set(name, (entry.names.get(name) ?? 0) + 1)
      entry.jobIds.push(job.id)
      bySkill.set(key, entry)
    }
  }
  return [...bySkill.values()]
    .map(entry => {
      // Show the spelling the listings use most, so "react" and "React" read as one skill. On a tie the
      // first spelling seen wins (jobs come best match first); the sort is stable.
      const [skill] = [...entry.names.entries()].sort((a, b) => b[1] - a[1])[0]
      return { skill, count: entry.jobIds.length, job_ids: entry.jobIds.slice(0, jobsPerSkill) }
    })
    .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill))
    .slice(0, limit)
}

// Body the app sends to DELETE /api/v1/account, so a stray request can never delete an account.
export const ACCOUNT_DELETE_CONFIRM = 'delete my account'
