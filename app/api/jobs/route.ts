import { db } from '@/lib/db';
import { jobs, profiles, scanLogs } from '@/lib/db/schema';
import { eq, and, inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server'
import { scoreCache } from '@/lib/cache'
import { withTimeout } from '@/lib/timeout'
import { ensureLocalUser } from '@/lib/db/user';
import { getUserProfile, getUserFeedbackContext, getLearnedSignals } from '@/lib/profile'
import { detectSeniority, detectWorkStyle, calculateStackOverlap, extractStack, getCountryName } from '@/lib/matching'
import { scoreJob, STORED_DESCRIPTION_CHARS, type ScoreResult } from '@/lib/scoring'
import { notScored } from '@/lib/score-result'
import { mapWithLimit } from '@/lib/concurrency'
import { v4 as uuidv4 } from 'uuid';

// Vercel kills the function at this limit; the scoring deadline below must stay well under it.
export const maxDuration = 60

// Groq allows ~8k tokens/min per model and one scoring call costs ~1k, so scoring every
// result sequentially (the old behaviour) hit 429s and ran past the function limit.
// Only the best stack matches get scored per scan; the rest are picked up by the next scan.
const MAX_SCORED_PER_SCAN = 12
const SCORE_CONCURRENCY = 4
const SCORE_DEADLINE_MS = 40_000

interface AdzunaJob {
  id: string
  title: string
  company: { display_name: string }
  location: { display_name: string }
  description: string
  salary_min: number | null
  salary_max: number | null
  redirect_url: string
  source?: string
}

interface AdzunaResponse {
  results: AdzunaJob[]
}

// ✅ Fetch Adzuna for a single term
async function fetchAdzunaJobs(
  term: string,
  country: string,
  remoteOnly: boolean,
  salaryMin: number | null
): Promise<AdzunaJob[]> {
  try {
    const url = new URL(`https://api.adzuna.com/v1/api/jobs/${country}/search/1`)
    url.searchParams.set('app_id', process.env.ADZUNA_APP_ID!)
    url.searchParams.set('app_key', process.env.ADZUNA_API_KEY!)
    url.searchParams.set('results_per_page', '10')
    url.searchParams.set('what', remoteOnly ? `${term} remote` : term)
    url.searchParams.set('content-type', 'application/json')
    if (salaryMin) url.searchParams.set('salary_min', String(salaryMin))

    const res = await withTimeout(fetch(url.toString()), 10000, `Adzuna: ${term}`)
    const data = (await res.json()) as AdzunaResponse
    return data.results || []
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(`[ADZUNA] Failed for "${term}": ${message}`)
    return []
  }
}

interface JSearchJob {
  job_id: string
  job_title: string
  employer_name: string
  job_city?: string
  job_country?: string
  job_description: string
  job_min_salary: number | null
  job_max_salary: number | null
  job_apply_link: string
}

interface JSearchResponse {
  data: JSearchJob[]
}

// ✅ Fetch JSearch for a single term
async function fetchJSearchTerm(
  term: string,
  country: string,
  remoteOnly: boolean
): Promise<AdzunaJob[]> {
  try {
    const query = remoteOnly ? `${term} remote` : term
    const url = new URL('https://jsearch.p.rapidapi.com/search')
    url.searchParams.set('query', `${query} in ${getCountryName(country)}`)
    url.searchParams.set('num_pages', '1')
    url.searchParams.set('page', '1')
    url.searchParams.set('results_per_page', '10')

    const res = await withTimeout(
      fetch(url.toString(), {
        headers: {
          'X-RapidAPI-Key': process.env.JSEARCH_API_KEY!,
          'X-RapidAPI-Host': 'jsearch.p.rapidapi.com'
        }
      }),
      10000,
      `JSearch: ${term}`
    )
    const data = (await res.json()) as JSearchResponse
    return (data.data || []).map((job: JSearchJob) => ({
      id: `jsearch_${job.job_id}`,
      title: job.job_title,
      company: { display_name: job.employer_name },
      location: { display_name: `${job.job_city || ''} ${job.job_country || ''}`.trim() },
      description: job.job_description,
      salary_min: job.job_min_salary || null,
      salary_max: job.job_max_salary || null,
      redirect_url: job.job_apply_link,
      source: 'jsearch'
    }))
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(`[JSEARCH] Failed for "${term}": ${message}`)
    return []
  }
}

export async function GET() {
  try {
    const userId = await ensureLocalUser();

    // ✅ Fetch profile once, get both AI text and preferences
    const { profileText, profileData } = await getUserProfile(userId)

    // Rate limiting check
    const lastScanAt = profileData?.last_scan_at
    if (lastScanAt) {
      const lastScan = new Date(lastScanAt)
      const now = new Date()
      const diffMs = now.getTime() - lastScan.getTime()
      const diffMins = Math.floor(diffMs / 60000)
      if (diffMins < 30) {
        return NextResponse.json({ success: false, error: `Please wait ${30 - diffMins} minutes before scanning again.` }, { status: 429 })
      }
    }

    const searchTerms: string[] = profileData?.search_terms?.length
      ? profileData.search_terms
      : [profileData?.job_title || 'professional']

    const country: string = profileData?.country || 'za'
    const userSkills: string[] = profileData?.skills || []
    const remoteOnly: boolean = profileData?.remote_only || false
    const salaryMin: number | null = profileData?.salary_min || null

    // ✅ Fetch feedback and signals in parallel with job fetching
    const [feedbackContext, learnedSignals, ...jobResults] = await Promise.all([
      getUserFeedbackContext(userId),
      getLearnedSignals(userId),
      // ✅ All Adzuna + JSearch terms run in parallel
      ...searchTerms.map(term => fetchAdzunaJobs(term, country, remoteOnly, salaryMin)),
      ...searchTerms.slice(0, 2).map(term => fetchJSearchTerm(term, country, remoteOnly))
    ]) as [string, string, ...AdzunaJob[][]]

    // ✅ Merge all results and deduplicate by ID
    const allResults = jobResults.flat() as AdzunaJob[]
    const seen = new Set<string>()
    const uniqueResults = allResults.filter(job => {
      const id = String(job.id)
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })

    if (!uniqueResults.length) {
      return NextResponse.json({ success: false, error: 'No results from any source' }, { status: 500 })
    }

    // Batch check existence
    const externalIds = uniqueResults.map(j => String(j.id))
    const existingJobs = await db.query.jobs.findMany({
      where: and(
        inArray(jobs.external_id, externalIds),
        eq(jobs.user_id, userId)
      ),
      columns: {
        external_id: true
      }
    });

    const existingSet = new Set(existingJobs?.map(j => j.external_id) || [])
    const resultsToScore = uniqueResults.filter(j => !existingSet.has(String(j.id)))

    let newJobs = 0
    let scored = 0

    const candidates = resultsToScore
      .map(job => ({ job, stack: extractStack(job.description || '') }))
      .sort((a, b) => calculateStackOverlap(b.stack, userSkills) - calculateStackOverlap(a.stack, userSkills))
      .slice(0, MAX_SCORED_PER_SCAN)

    const deadline = Date.now() + SCORE_DEADLINE_MS
    const scoreResults = await mapWithLimit(candidates, SCORE_CONCURRENCY, async ({ job, stack }): Promise<ScoreResult> => {
      const cached: ScoreResult | null = await scoreCache.get(userId, String(job.id))
      if (cached) return cached

      // Past the deadline, save as an unscored fallback so Recalibrate can pick it up later
      if (Date.now() > deadline) {
        return notScored('Scoring skipped, run Recalibrate to score this one', stack)
      }

      return scoreJob({
        title: job.title,
        description: job.description || '',
        stack,
        profileText,
        feedbackContext,
        learnedSignals,
        userSkills,
        salaryMin,
        jobSalaryMin: job.salary_min || null,
        remoteOnly
      })
    })

    for (const [index, { job, stack }] of candidates.entries()) {
      const externalId = String(job.id)
      const company = job.company?.display_name || 'Unknown'
      const description = job.description || ''

      const { score, reason, score_is_fallback, stack: aiStack, culture_fit, interview_prep, matched_skills, missing_skills, dealbreakers } = scoreResults[index]

      await db.insert(jobs).values({
        id: uuidv4(),
        user_id: userId,
        external_id: externalId,
        title: job.title,
        company,
        location: job.location?.display_name || 'Unknown',
        description: description.slice(0, STORED_DESCRIPTION_CHARS),
        salary_min: job.salary_min || null,
        salary_max: job.salary_max || null,
        url: job.redirect_url,
        stack: aiStack || stack,
        score,
        score_reason: reason,
        score_is_fallback: score_is_fallback || false,
        culture_fit,
        interview_prep,
        matched_skills,
        missing_skills,
        dealbreakers,
        status: 'pending',
        source: job.source || 'adzuna',
        seniority: detectSeniority(job.title),
        work_style: detectWorkStyle(description),
        stack_overlap: calculateStackOverlap(stack, userSkills)
      })

      newJobs++
      scored++
    }

    // Update last_scan_at
    await db.update(profiles)
      .set({ last_scan_at: new Date().toISOString() })
      .where(eq(profiles.id, userId));

    // ✅ Scan log counts all sources
    await db.insert(scanLogs).values({
      id: uuidv4(),
      jobs_found: uniqueResults.length,
      jobs_new: newJobs,
      jobs_scored: scored,
      status: 'success'
    });

    return NextResponse.json({
      success: true,
      found: uniqueResults.length,
      saved: newJobs,
      skipped: uniqueResults.length - resultsToScore.length,
      deferred: resultsToScore.length - candidates.length,
      scored
    })

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message, success: false }, { status: 500 })
  }
}
