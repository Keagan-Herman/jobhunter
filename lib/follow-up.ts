// Pure helpers for what happens after applying: outcomes and follow-up reminders.
// No imports, so they run in the browser, the daily email and tests alike.

export const OUTCOMES = ['offer', 'rejected', 'ghosted', 'withdrew'] as const
export type Outcome = (typeof OUTCOMES)[number]

export const OUTCOME_LABELS: Record<Outcome, string> = {
  offer: 'Offer',
  rejected: 'Rejected',
  ghosted: 'No reply',
  withdrew: 'Withdrew',
}

// Older versions of the app sent these names from the interview outcome buttons.
const LEGACY_OUTCOMES: Record<string, Outcome> = { rejected_after_interview: 'rejected' }

export function parseOutcome(value: unknown): Outcome | null {
  if (typeof value !== 'string') return null
  const mapped = LEGACY_OUTCOMES[value] ?? value
  return (OUTCOMES as readonly string[]).includes(mapped) ? (mapped as Outcome) : null
}

export const FOLLOW_UP_AFTER_DAYS = 7
export const QUIET_AFTER_DAYS = 21
const DAY_MS = 24 * 60 * 60 * 1000

// Follow-up dates use the same "YYYY-MM-DDTHH:mm" shape as the tracking form's date-time field.
export function followUpDate(from: Date, days = FOLLOW_UP_AFTER_DAYS): string {
  return `${new Date(from.getTime() + days * DAY_MS).toISOString().slice(0, 10)}T09:00`
}

export interface FollowUpJob {
  id: string
  title: string
  company: string
  status: string | null
  outcome?: string | null
  applied_at?: string | null
  follow_up_date?: string | null
}

export type FollowUpReason = 'due' | 'no_date' | 'quiet'

export interface FollowUp<T extends FollowUpJob = FollowUpJob> {
  job: T
  reason: FollowUpReason
  daysSinceApplied: number | null
}

function dayOf(value: string): string {
  return value.slice(0, 10)
}

// Jobs that need a nudge today, oldest first:
// - due: the follow-up date has arrived
// - no_date: applied a week or more ago and no follow-up date was ever set
// - quiet: applied three weeks or more ago with no interview, so it may be time to mark it "No reply"
// Jobs with an outcome are done and never listed.
export function followUpsDue<T extends FollowUpJob>(jobs: T[], now: Date = new Date()): FollowUp<T>[] {
  const today = now.toISOString().slice(0, 10)
  const due: (FollowUp<T> & { sortKey: string })[] = []

  for (const job of jobs) {
    if (job.outcome) continue
    if (job.status !== 'applied' && job.status !== 'interviewing') continue

    const applied = job.applied_at ? new Date(job.applied_at) : null
    const daysSinceApplied = applied && !Number.isNaN(applied.getTime())
      ? Math.floor((now.getTime() - applied.getTime()) / DAY_MS)
      : null

    if (job.follow_up_date) {
      if (dayOf(job.follow_up_date) <= today) {
        due.push({ job, reason: 'due', daysSinceApplied, sortKey: dayOf(job.follow_up_date) })
      }
      continue
    }
    if (daysSinceApplied === null) continue
    if (job.status === 'applied' && daysSinceApplied >= QUIET_AFTER_DAYS) {
      due.push({ job, reason: 'quiet', daysSinceApplied, sortKey: job.applied_at as string })
    } else if (daysSinceApplied >= FOLLOW_UP_AFTER_DAYS) {
      due.push({ job, reason: 'no_date', daysSinceApplied, sortKey: job.applied_at as string })
    }
  }

  return due.sort((a, b) => a.sortKey.localeCompare(b.sortKey)).map(({ job, reason, daysSinceApplied }) => ({ job, reason, daysSinceApplied }))
}

export function followUpMessage(item: FollowUp): string {
  const days = item.daysSinceApplied
  const ago = days === null ? '' : days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`
  if (item.reason === 'due') return ago ? `Follow-up due. You applied ${ago}.` : 'Follow-up due.'
  if (item.reason === 'quiet') return `No reply since you applied ${ago}. Follow up once more or mark it "No reply".`
  return `You applied ${ago} and haven't followed up.`
}
