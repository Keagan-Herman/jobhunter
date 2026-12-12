import { db, client } from '@/lib/db'
import { jobs, jobFeedback, learnedSignals } from '@/lib/db/schema'
import { and, eq } from 'drizzle-orm'
import { v4 as uuidv4 } from 'uuid'
import { followUpDate } from '@/lib/follow-up'
import { signalTypeFor } from '@/lib/v1/rules'

// What happens when someone applies, skips, saves or reopens a job. Shared by the web dashboard
// (/api/feedback) and the phone app (/api/v1/jobs/{id}/decision) so both record it the same way.

export const JOB_ACTIONS = ['applied', 'interviewing', 'skipped', 'pending', 'saved'] as const
export type JobAction = (typeof JOB_ACTIONS)[number]

type JobRow = typeof jobs.$inferSelect

export interface RecordedAction {
  feedbackId: string
  status: string
  saved_at: string | null
  applied_at: string | null
  follow_up_date: string | null
}

// A learned signal made by a skip carries the feedback row's id, so an undo can remove it again.
const skipSignalId = (feedbackId: string) => `skip-${feedbackId}`

export async function recordJobAction(input: {
  userId: string
  job: JobRow
  action: JobAction
  reason?: string | null
  clientId?: string | null
  // The web app has always replaced the score reason with "Skipped: <reason>". The phone app keeps the
  // AI's reason so an undo can put the job back exactly as it was.
  overwriteScoreReason?: boolean
  now?: Date
}): Promise<RecordedAction> {
  const { userId, job, action } = input
  const reason = input.reason || null
  const now = input.now ?? new Date()
  const iso = now.toISOString()
  const feedbackId = uuidv4()

  // "saved" keeps the job pending (the web shows it in its normal list) and marks it as kept.
  const status = action === 'saved' ? 'pending' : action
  const startsApplication = (status === 'applied' || status === 'interviewing') && !job.applied_at
  const applied_at = startsApplication ? iso : job.applied_at
  const follow_up_date = startsApplication && !job.follow_up_date ? followUpDate(now) : job.follow_up_date
  const saved_at = action === 'saved' ? iso : action === 'pending' ? null : job.saved_at

  const writes = [
    db.insert(jobFeedback).values({
      id: feedbackId,
      user_id: userId,
      job_id: job.id,
      action,
      reason,
      client_id: input.clientId ?? null,
    }),
    db.update(jobs)
      .set({
        status,
        saved_at,
        decided_at: action === 'pending' ? null : iso,
        score_reason: input.overwriteScoreReason && action === 'skipped' && reason ? `Skipped: ${reason}` : undefined,
        // First time it's applied to: remember when, and suggest following up a week later
        ...(startsApplication ? { applied_at } : {}),
        ...(startsApplication && !job.follow_up_date ? { follow_up_date } : {}),
        // Moving a job back to the list or skipping it reopens it
        ...(status === 'pending' || status === 'skipped' ? { outcome: null } : {}),
        updated_at: iso,
      })
      .where(and(eq(jobs.id, job.id), eq(jobs.user_id, userId))),
  ] as const

  if (action === 'skipped' && reason) {
    await db.batch([
      ...writes,
      db.insert(learnedSignals).values({
        id: skipSignalId(feedbackId),
        user_id: userId,
        signal_type: signalTypeFor(reason),
        signal_value: reason,
        weight: 0.5,
        outcome: 'negative',
      }),
    ])
  } else {
    await db.batch(writes)
  }

  return { feedbackId, status, saved_at, applied_at: applied_at ?? null, follow_up_date: follow_up_date ?? null }
}

// The feedback row an app decision made, found by the client id the app gave it.
export async function findDecision(userId: string, clientId: string) {
  return db.query.jobFeedback.findFirst({
    where: and(eq(jobFeedback.user_id, userId), eq(jobFeedback.client_id, clientId)),
  })
}

export type UndoResult = 'undone' | 'already_undone' | 'not_found' | 'not_undoable' | 'not_latest'

// Takes back a save or skip made from the app. The feedback row is kept, marked "undone", so a late
// retry of the original request is still recognised and not applied a second time.
export async function undoDecision(userId: string, jobId: string, undoClientId: string, now = new Date()): Promise<UndoResult> {
  const row = await findDecision(userId, undoClientId)
  if (!row || row.job_id !== jobId) return 'not_found'
  if (row.action === 'undone') return 'already_undone'
  if (row.action !== 'saved' && row.action !== 'skipped') return 'not_undoable'

  // Only the job's latest decision can be undone; anything later would be silently reversed. Rows are
  // compared by insert order (rowid), because created_at only has whole seconds.
  const later = await client.execute({
    sql: `SELECT 1 FROM job_feedback
          WHERE user_id = ? AND job_id = ? AND action != 'undone'
            AND rowid > (SELECT rowid FROM job_feedback WHERE id = ?)
          LIMIT 1`,
    args: [userId, jobId, row.id],
  })
  if (later.rows.length) return 'not_latest'

  await db.batch([
    db.update(jobFeedback).set({ action: 'undone' }).where(and(eq(jobFeedback.id, row.id), eq(jobFeedback.user_id, userId))),
    db.delete(learnedSignals).where(and(eq(learnedSignals.id, skipSignalId(row.id)), eq(learnedSignals.user_id, userId))),
    db.update(jobs)
      .set({ status: 'pending', saved_at: null, decided_at: null, updated_at: now.toISOString() })
      .where(and(eq(jobs.id, jobId), eq(jobs.user_id, userId))),
  ])
  return 'undone'
}
