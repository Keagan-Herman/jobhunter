import { db } from '@/lib/db';
import { jobs } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { NextResponse } from 'next/server'
import { getUserProfile, getUserFeedbackContext, getLearnedSignals } from '@/lib/profile'
import { extractStack } from '@/lib/matching'
import { scoreJob } from '@/lib/scoring'
import { ensureLocalUser } from '@/lib/db/user';
import { mapWithLimit } from '@/lib/concurrency'
import { currencyForCountry, normalisePeriod } from '@/lib/salary'
import { takeDailyLimit } from '@/lib/usage'

export const maxDuration = 60

// Recalibrate: score jobs that a scan saved as "not scored", using the same scorer as a new scan.
// Scoring stops this long after the request starts, leaving time to save inside the 60s limit
const RESCORE_BUDGET_MS = 45_000

export async function POST() {
  const deadline = Date.now() + RESCORE_BUDGET_MS
  try {
    const userId = await ensureLocalUser();

    const jobsToRescore = await db.query.jobs.findMany({
      where: and(
        eq(jobs.user_id, userId),
        eq(jobs.score_is_fallback, true),
        eq(jobs.status, 'pending')
      ),
      limit: 10
    });

    if (!jobsToRescore?.length) {
      return NextResponse.json({ message: 'No jobs need rescoring', rescored: 0 })
    }

    const quota = await takeDailyLimit(userId, 'rescore')
    if (!quota.allowed) {
      return NextResponse.json({ error: quota.message }, { status: 429 })
    }

    const { profileText, profileData } = await getUserProfile(userId)
    const feedbackContext = await getUserFeedbackContext(userId)
    const learnedSignals = await getLearnedSignals(userId)
    const userSkills: string[] = profileData?.skills || []
    let rescoredCount = 0

    await mapWithLimit(jobsToRescore, 4, async (job) => {
      const description = job.description || ''
      const result = await scoreJob({
        title: job.title,
        description,
        stack: job.stack?.length ? job.stack : extractStack(description),
        profileText,
        feedbackContext,
        learnedSignals,
        userSkills,
        salaryMin: profileData?.salary_min || null,
        salaryCurrency: currencyForCountry(profileData?.country),
        jobSalaryMin: job.salary_min || null,
        jobSalaryMax: job.salary_max || null,
        jobSalaryCurrency: job.salary_currency,
        jobSalaryPeriod: normalisePeriod(job.salary_period),
        // Jobs saved before the snippet flag existed: Adzuna only ever gave snippets
        descriptionIsSnippet: job.description_is_snippet ?? job.source === 'adzuna',
        remoteOnly: profileData?.remote_only || false
      }, { deadline })

      if (result.score_is_fallback) {
        console.log(`RESCORE FAILED: ${job.title}`)
        return
      }

      await db.update(jobs)
        .set({
          score: result.score,
          score_reason: result.reason,
          score_is_fallback: false,
          stack: result.stack,
          culture_fit: result.culture_fit,
          interview_prep: result.interview_prep,
          matched_skills: result.matched_skills,
          missing_skills: result.missing_skills,
          dealbreakers: result.dealbreakers
        })
        .where(and(eq(jobs.id, job.id), eq(jobs.user_id, userId)));

      rescoredCount++
    })

    return NextResponse.json({
      success: true,
      rescored: rescoredCount,
      remaining: jobsToRescore.length - rescoredCount
    })

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
