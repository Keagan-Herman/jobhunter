import { db } from '@/lib/db'
import { jobs, profiles, shortlistItems } from '@/lib/db/schema'
import { and, asc, count, desc, eq, gte, isNotNull, isNull, max, notInArray } from 'drizzle-orm'
import { clampMinScore, shortlistDate, shortlistSince, SHORTLIST_SIZE, DEFAULT_SHORTLIST_MIN_SCORE } from '@/lib/v1/rules'

// The daily shortlist: up to 5 of the person's best scored matches that no earlier shortlist has shown.
// It is stored, so the morning email, the push notification and the phone app all show the same jobs.
// Topping it up is safe to repeat: a full list is left alone, and a job can only appear once a day.
export async function ensureShortlist(userId: string, now = new Date()): Promise<string> {
  const date = shortlistDate(now)

  const [today] = await db
    .select({ items: count(), top: max(shortlistItems.rank) })
    .from(shortlistItems)
    .where(and(eq(shortlistItems.user_id, userId), eq(shortlistItems.shortlist_date, date)))
  const room = SHORTLIST_SIZE - Number(today?.items ?? 0)
  if (room <= 0) return date

  const profile = await db.query.profiles.findFirst({
    where: eq(profiles.id, userId),
    columns: { shortlist_min_score: true },
  })
  const minScore = clampMinScore(profile?.shortlist_min_score ?? DEFAULT_SHORTLIST_MIN_SCORE)

  const alreadyShown = db.select({ id: shortlistItems.job_id }).from(shortlistItems).where(eq(shortlistItems.user_id, userId))
  const picks = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(
      eq(jobs.user_id, userId),
      eq(jobs.status, 'pending'),
      isNull(jobs.saved_at),
      eq(jobs.score_is_fallback, false),
      isNotNull(jobs.score),
      gte(jobs.score, minScore),
      gte(jobs.created_at, shortlistSince(now)),
      notInArray(jobs.id, alreadyShown),
    ))
    .orderBy(desc(jobs.score), desc(jobs.created_at))
    .limit(room)

  if (picks.length) {
    const start = Number(today?.top ?? 0)
    await db.insert(shortlistItems)
      .values(picks.map((pick, i) => ({ user_id: userId, job_id: pick.id, shortlist_date: date, rank: start + i + 1 })))
      .onConflictDoNothing()
  }
  return date
}

export type ShortlistJob = typeof jobs.$inferSelect & { rank: number }

// The stored shortlist for one day, best first. Only the person's own jobs, even if a row were wrong.
export async function getShortlist(userId: string, date: string): Promise<ShortlistJob[]> {
  const rows = await db
    .select({ job: jobs, rank: shortlistItems.rank })
    .from(shortlistItems)
    .innerJoin(jobs, and(eq(jobs.id, shortlistItems.job_id), eq(jobs.user_id, userId)))
    .where(and(eq(shortlistItems.user_id, userId), eq(shortlistItems.shortlist_date, date)))
    .orderBy(asc(shortlistItems.rank))
  return rows.map(row => ({ ...row.job, rank: row.rank }))
}
