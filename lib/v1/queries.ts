import { db, client } from '@/lib/db'
import { coverLetters, devices, jobs, profiles } from '@/lib/db/schema'
import { and, desc, eq, gte, isNotNull, isNull } from 'drizzle-orm'
import { v4 as uuidv4 } from 'uuid'
import { countMissingSkills, decisionOf, DEFAULT_SHORTLIST_MIN_SCORE, PAGE_SIZE, type DeviceInput, type GapSkill, type PipelineStatus, type SettingsUpdate } from '@/lib/v1/rules'

type JobRow = typeof jobs.$inferSelect

// What a job card in the app needs. Descriptions and letters stay out of lists to keep them light.
export function jobSummary(job: JobRow) {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    url: job.url,
    source: job.source,
    score: job.score_is_fallback ? null : job.score,
    seniority: job.seniority,
    work_style: job.work_style,
    salary_min: job.salary_min,
    salary_max: job.salary_max,
    salary_currency: job.salary_currency,
    salary_period: job.salary_period,
    matched_skills: job.matched_skills ?? [],
    missing_skills: job.missing_skills ?? [],
    dealbreakers: job.dealbreakers ?? [],
    status: job.status ?? 'pending',
    decision: decisionOf(job),
    outcome: job.outcome,
    saved_at: job.saved_at,
    applied_at: job.applied_at,
    follow_up_date: job.follow_up_date,
    interview_date: job.interview_date,
    created_at: job.created_at,
  }
}

export function jobDetail(job: JobRow, letter: { id: string; content: string } | null) {
  return {
    ...jobSummary(job),
    score_reason: job.score_reason,
    description: job.description,
    description_is_snippet: Boolean(job.description_is_snippet),
    notes: job.notes,
    contact_name: job.contact_name,
    contact_email: job.contact_email,
    offer_amount: job.offer_amount,
    cover_letter: letter,
  }
}

export async function getOwnJob(userId: string, jobId: string): Promise<JobRow | undefined> {
  return db.query.jobs.findFirst({ where: and(eq(jobs.id, jobId), eq(jobs.user_id, userId)) })
}

export async function getJobWithLetter(userId: string, jobId: string) {
  const job = await getOwnJob(userId, jobId)
  if (!job) return null
  const letter = await db.query.coverLetters.findFirst({
    where: and(eq(coverLetters.job_id, jobId), eq(coverLetters.user_id, userId)),
    orderBy: [desc(coverLetters.version)],
    columns: { id: true, content: true },
  })
  return jobDetail(job, letter ?? null)
}

function pipelineFilter(userId: string, status: PipelineStatus) {
  const own = eq(jobs.user_id, userId)
  switch (status) {
    case 'saved': return and(own, eq(jobs.status, 'pending'), isNotNull(jobs.saved_at))
    case 'applied': return and(own, eq(jobs.status, 'applied'), isNull(jobs.outcome))
    case 'interviewing': return and(own, eq(jobs.status, 'interviewing'), isNull(jobs.outcome))
    case 'closed': return and(own, isNotNull(jobs.outcome))
    case 'skipped': return and(own, eq(jobs.status, 'skipped'))
  }
}

export async function listPipeline(userId: string, status: PipelineStatus, offset: number) {
  const rows = await db.query.jobs.findMany({
    where: pipelineFilter(userId, status),
    orderBy: [desc(jobs.updated_at), desc(jobs.id)],
    limit: PAGE_SIZE + 1,
    offset,
  })
  return {
    jobs: rows.slice(0, PAGE_SIZE).map(jobSummary),
    next_cursor: rows.length > PAGE_SIZE ? String(offset + PAGE_SIZE) : null,
  }
}

// Missing skills across the person's recent scored matches (at or above their shortlist score).
export async function skillsGap(userId: string, days: number, now = new Date()): Promise<{ days: number; jobs_considered: number; skills: GapSkill[] }> {
  const profile = await db.query.profiles.findFirst({ where: eq(profiles.id, userId), columns: { shortlist_min_score: true } })
  const minScore = profile?.shortlist_min_score ?? DEFAULT_SHORTLIST_MIN_SCORE
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19)
  const recent = await db.query.jobs.findMany({
    where: and(
      eq(jobs.user_id, userId),
      eq(jobs.score_is_fallback, false),
      isNotNull(jobs.score),
      gte(jobs.score, minScore),
      gte(jobs.created_at, since),
    ),
    columns: { id: true, missing_skills: true },
    orderBy: [desc(jobs.score)],
    limit: 200,
  })
  return { days, jobs_considered: recent.length, skills: countMissingSkills(recent) }
}

export async function getMe(userId: string, email: string) {
  const profile = await db.query.profiles.findFirst({ where: eq(profiles.id, userId) })
  const skills = profile?.skills ?? []
  const searchTerms = profile?.search_terms ?? []
  const missing: string[] = []
  if (!skills.length) missing.push('skills')
  if (!searchTerms.length) missing.push('search_terms')
  return {
    account: { id: userId, email },
    profile: {
      full_name: profile?.full_name || null,
      job_title: profile?.job_title || null,
      skills_count: skills.length,
      search_terms_count: searchTerms.length,
      complete: missing.length === 0,
      missing,
      last_scan_at: profile?.last_scan_at ?? null,
    },
    settings: {
      push_enabled: profile?.push_enabled ?? true,
      shortlist_min_score: profile?.shortlist_min_score ?? DEFAULT_SHORTLIST_MIN_SCORE,
      email_notifications: profile?.email_notifications ?? true,
    },
    web_profile_url: process.env.NEXT_PUBLIC_SITE_URL ? `${process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '')}/profile` : null,
  }
}

export async function updateSettings(userId: string, update: SettingsUpdate) {
  await db.update(profiles).set({ ...update, updated_at: new Date().toISOString() }).where(eq(profiles.id, userId))
}

// One row per phone. A token that moves to another account (someone signed in as someone else on the
// same phone) is taken over, so pushes never reach the previous person.
export async function registerDevice(userId: string, device: DeviceInput, now = new Date()) {
  const iso = now.toISOString()
  await db.insert(devices)
    .values({ id: uuidv4(), user_id: userId, expo_push_token: device.token, platform: device.platform, app_version: device.appVersion, last_seen_at: iso })
    .onConflictDoUpdate({
      target: devices.expo_push_token,
      set: { user_id: userId, platform: device.platform, app_version: device.appVersion, last_seen_at: iso, disabled_at: null },
    })
}

export async function removeDevice(userId: string, token: string): Promise<boolean> {
  const removed = await db.delete(devices)
    .where(and(eq(devices.user_id, userId), eq(devices.expo_push_token, token)))
    .returning({ id: devices.id })
  return removed.length > 0
}

// Deletes the account and everything kept about it. App stores require this to be possible in the app.
export async function deleteAccount(userId: string, email: string): Promise<void> {
  const statements = [
    // Child rows first, so this works whether or not SQLite enforces the foreign keys.
    { sql: 'DELETE FROM shortlist_items WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM push_log WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM devices WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM interview_outcomes WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM learned_signals WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM cover_letter_patterns WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM cover_letters WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM job_feedback WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM jobs WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM usage_counts WHERE subject = ?', args: [userId] },
    { sql: 'DELETE FROM profiles WHERE id = ?', args: [userId] },
    { sql: 'DELETE FROM auth_session WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM auth_account WHERE user_id = ?', args: [userId] },
    // Sign-in codes expire within minutes; this clears any still keyed by the plain address.
    { sql: 'DELETE FROM auth_verification WHERE identifier = ?', args: [email] },
    { sql: 'DELETE FROM auth_user WHERE id = ?', args: [userId] },
  ]
  await client.batch(statements, 'write')
}

