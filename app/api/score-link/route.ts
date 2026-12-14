import { NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { jobs } from '@/lib/db/schema'
import { ensureLocalUser } from '@/lib/db/user'
import { takeDailyLimit } from '@/lib/usage'
import { getUserProfile, getUserFeedbackContext, getLearnedSignals } from '@/lib/profile'
import { extractStack } from '@/lib/matching'
import { scoreJob } from '@/lib/scoring'
import { saveScoredJob } from '@/lib/scan'
import { currencyForCountry } from '@/lib/salary'
import { jobFromText } from '@/lib/job-link'
import { fetchLinkedJob } from '@/lib/link-job'
import type { RawJob } from '@/lib/sources/types'

export const maxDuration = 30

const MAX_PASTE_CHARS = 20_000

type Body = { url?: unknown; description?: unknown; title?: unknown; company?: unknown }

function text(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined
}

// Scores one job the user found themselves, from its link or its pasted description, and saves it to
// their pending list. Counts toward the daily "scored links" limit only when a new job is scored.
export async function POST(req: Request) {
  try {
    const userId = await ensureLocalUser()
    const body = (await req.json().catch(() => ({}))) as Body
    const url = text(body.url, 2000)
    const description = text(body.description, MAX_PASTE_CHARS)

    let job: RawJob | null
    let quotaTaken = false
    if (description) {
      job = jobFromText({ description, title: text(body.title, 200), company: text(body.company, 200), url })
      if (!job) return NextResponse.json({ success: false, error: 'Paste the full job description (at least a few sentences).' }, { status: 400 })
    } else if (url) {
      // Before the fetch, so pasted links can't be used to make the server fetch without limit
      const earlyQuota = await takeDailyLimit(userId, 'score_link')
      if (!earlyQuota.allowed) return NextResponse.json({ success: false, error: earlyQuota.message }, { status: 429 })
      quotaTaken = true
      try {
        job = await fetchLinkedJob(url)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Couldn\'t open that link'
        return NextResponse.json({ success: false, error: `${message}. You can paste the description instead.` }, { status: 422 })
      }
    } else {
      return NextResponse.json({ success: false, error: 'Add a job link or paste the description.' }, { status: 400 })
    }

    const existing = await db.query.jobs.findFirst({
      where: and(eq(jobs.user_id, userId), eq(jobs.external_id, job.id)),
    })
    if (existing) return NextResponse.json({ success: true, existing: true, job: existing })

    if (!quotaTaken) {
      const quota = await takeDailyLimit(userId, 'score_link')
      if (!quota.allowed) return NextResponse.json({ success: false, error: quota.message }, { status: 429 })
    }

    const { profileText, profileData } = await getUserProfile(userId)
    const [feedbackContext, learnedSignals] = await Promise.all([getUserFeedbackContext(userId), getLearnedSignals(userId)])
    const userSkills: string[] = profileData?.skills || []
    const stack = extractStack(job.description)

    const result = await scoreJob({
      title: job.title,
      description: job.description,
      stack,
      profileText,
      feedbackContext,
      learnedSignals,
      userSkills,
      salaryMin: profileData?.salary_min || null,
      salaryCurrency: currencyForCountry(profileData?.country || 'za'),
      jobSalaryMin: job.salary_min,
      jobSalaryMax: job.salary_max,
      jobSalaryCurrency: job.salary_currency ?? null,
      jobSalaryPeriod: job.salary_period ?? null,
      descriptionIsSnippet: job.description_is_snippet ?? false,
      remoteOnly: profileData?.remote_only || false,
    })

    const id = await saveScoredJob(userId, job, stack, result, userSkills)
    const saved = await db.query.jobs.findFirst({ where: eq(jobs.id, id) })
    return NextResponse.json({ success: true, existing: false, job: saved })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
