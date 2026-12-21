import { db } from '@/lib/db'
import { jobs, profiles, scanLogs } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { v4 as uuidv4 } from 'uuid'
import { scoreCache } from '@/lib/cache'
import { getUserProfile, getUserFeedbackContext, getLearnedSignals } from '@/lib/profile'
import { detectSeniority, detectWorkStyle, calculateStackOverlap, extractStack } from '@/lib/matching'
import { scoreJob, STORED_DESCRIPTION_CHARS, type ScoreResult } from '@/lib/scoring'
import { notScored } from '@/lib/score-result'
import { mapWithLimit } from '@/lib/concurrency'
import { fetchAdzunaJobs, fetchJSearchTerm, fetchCareerBoard } from '@/lib/sources/fetch'
import { parseBoard, filterRelevant, type Board } from '@/lib/sources/career-pages-parse'
import { dedupeJobs, dedupeKey } from '@/lib/dedupe'
import type { RawJob } from '@/lib/sources/types'
import { currencyForCountry } from '@/lib/salary'

// Groq allows ~8k tokens/min per model and one scoring call costs ~1k, so scoring every
// result sequentially hit 429s and ran past the function limit.
// Only the best stack matches get scored per scan; the rest are picked up by the next scan.
const MAX_SCORED_PER_SCAN = 12
const SCORE_CONCURRENCY = 4
// Scoring stops this long after the scan starts, so fetching, scoring and saving all finish inside
// Vercel's 60 second limit. Jobs not scored by then are saved as "Not scored" for Recalibrate.
export const SCAN_SCORING_BUDGET_MS = 42_000
const MAX_BOARDS_PER_SCAN = 8
export const SCAN_COOLDOWN_MINUTES = 30

export type ScanResult =
  | { success: true; found: number; saved: number; skipped: number; deferred: number; scored: number; unscored: number }
  | { success: false; status: number; error: string }

export function readBoards(raw: string[] | null | undefined): Board[] {
  const seen = new Set<string>()
  const boards: Board[] = []
  for (const entry of raw || []) {
    const board = parseBoard(entry)
    if (!board) continue
    const key = `${board.provider}:${board.token}`
    if (seen.has(key)) continue
    seen.add(key)
    boards.push(board)
  }
  return boards.slice(0, MAX_BOARDS_PER_SCAN)
}

// One scan for one user: fetch every source, drop duplicates and jobs already saved, score the best
// matches and save them. Used by the Scan button and by the daily cron.
// deadline: epoch ms by which scoring must stop (defaults to SCAN_SCORING_BUDGET_MS from now).
export async function runScan(userId: string, options: { ignoreCooldown?: boolean; deadline?: number } = {}): Promise<ScanResult> {
  const deadline = options.deadline ?? Date.now() + SCAN_SCORING_BUDGET_MS
  const { profileText, profileData } = await getUserProfile(userId)

  const lastScanAt = profileData?.last_scan_at
  if (lastScanAt && !options.ignoreCooldown) {
    const diffMins = Math.floor((Date.now() - new Date(lastScanAt).getTime()) / 60000)
    if (diffMins < SCAN_COOLDOWN_MINUTES) {
      return { success: false, status: 429, error: `Please wait ${SCAN_COOLDOWN_MINUTES - diffMins} minutes before scanning again.` }
    }
  }

  const searchTerms: string[] = profileData?.search_terms?.length
    ? profileData.search_terms
    : [profileData?.job_title || 'professional']
  const country: string = profileData?.country || 'za'
  const userSkills: string[] = profileData?.skills || []
  const remoteOnly: boolean = profileData?.remote_only || false
  const salaryMin: number | null = profileData?.salary_min || null
  const boards = readBoards(profileData?.career_boards)

  const [feedbackContext, learnedSignals, ...sourceResults] = await Promise.all([
    getUserFeedbackContext(userId),
    getLearnedSignals(userId),
    ...searchTerms.map(term => fetchAdzunaJobs(term, country, remoteOnly, salaryMin)),
    ...searchTerms.slice(0, 2).map(term => fetchJSearchTerm(term, country, remoteOnly)),
    ...boards.map(async board => filterRelevant(await fetchCareerBoard(board), searchTerms, country))
  ]) as [string, string, ...RawJob[][]]

  const uniqueResults = dedupeJobs(sourceResults.flat())
  if (!uniqueResults.length) {
    return { success: false, status: 500, error: 'No results from any source' }
  }

  // Skip anything already saved for this user, by id or by the same company, title and city
  const existingJobs = await db.query.jobs.findMany({
    where: eq(jobs.user_id, userId),
    columns: { external_id: true, title: true, company: true, location: true }
  })
  const existingIds = new Set(existingJobs.map(j => j.external_id))
  const existingKeys = new Set(existingJobs.map(j => dedupeKey({ title: j.title, company: j.company, location: j.location || '' })))
  const resultsToScore = uniqueResults.filter(j => !existingIds.has(j.id) && !existingKeys.has(dedupeKey(j)))

  const candidates = resultsToScore
    .map(job => ({ job, stack: extractStack(job.description) }))
    .sort((a, b) => calculateStackOverlap(b.stack, userSkills) - calculateStackOverlap(a.stack, userSkills))
    .slice(0, MAX_SCORED_PER_SCAN)

  const scoreResults = await mapWithLimit(candidates, SCORE_CONCURRENCY, async ({ job, stack }): Promise<ScoreResult> => {
    const cached = await scoreCache.get(userId, job.id)
    if (cached) return cached

    // Past the deadline, save as not scored so Recalibrate can pick it up later
    if (Date.now() > deadline) {
      return notScored('Scoring skipped, run Recalibrate to score this one', stack)
    }

    return scoreJob({
      title: job.title,
      description: job.description,
      stack,
      profileText,
      feedbackContext,
      learnedSignals,
      userSkills,
      salaryMin,
      salaryCurrency: currencyForCountry(country),
      jobSalaryMin: job.salary_min,
      jobSalaryMax: job.salary_max,
      jobSalaryCurrency: job.salary_currency ?? null,
      jobSalaryPeriod: job.salary_period ?? null,
      descriptionIsSnippet: job.description_is_snippet ?? false,
      remoteOnly
    }, { deadline })
  })

  // One insert for the whole batch: saving row by row to the hosted database took several seconds
  const rows = candidates.map(({ job, stack }, index) => jobRow(userId, job, stack, scoreResults[index], userSkills))
  if (rows.length) await db.insert(jobs).values(rows)
  const saved = rows.length
  const unscored = scoreResults.filter(r => r.score_is_fallback).length

  await db.update(profiles)
    .set({ last_scan_at: new Date().toISOString() })
    .where(eq(profiles.id, userId))

  await db.insert(scanLogs).values({
    id: uuidv4(),
    jobs_found: uniqueResults.length,
    jobs_new: saved,
    jobs_scored: saved - unscored,
    status: 'success'
  })

  return {
    success: true,
    found: uniqueResults.length,
    saved,
    skipped: uniqueResults.length - resultsToScore.length,
    deferred: resultsToScore.length - candidates.length,
    scored: saved - unscored,
    unscored
  }
}

// The row a scored listing is saved as: a pending job for the user.
export function jobRow(userId: string, job: RawJob, stack: string[], result: ScoreResult, userSkills: string[]) {
  return {
    id: uuidv4(),
    user_id: userId,
    external_id: job.id,
    title: job.title,
    company: job.company,
    location: job.location || 'Unknown',
    description: job.description.slice(0, STORED_DESCRIPTION_CHARS),
    salary_min: job.salary_min,
    salary_max: job.salary_max,
    salary_currency: job.salary_currency ?? null,
    salary_period: job.salary_period ?? null,
    description_is_snippet: job.description_is_snippet ?? false,
    url: job.url,
    stack: result.stack || stack,
    score: result.score,
    score_reason: result.reason,
    score_is_fallback: result.score_is_fallback,
    culture_fit: result.culture_fit,
    interview_prep: result.interview_prep,
    matched_skills: result.matched_skills,
    missing_skills: result.missing_skills,
    dealbreakers: result.dealbreakers,
    status: 'pending' as const,
    source: job.source,
    seniority: detectSeniority(job.title),
    work_style: detectWorkStyle(job.description),
    stack_overlap: calculateStackOverlap(stack, userSkills)
  }
}

// Saves one scored listing as a pending job for the user and returns its new id.
export async function saveScoredJob(userId: string, job: RawJob, stack: string[], result: ScoreResult, userSkills: string[]): Promise<string> {
  const row = jobRow(userId, job, stack, result, userSkills)
  await db.insert(jobs).values(row)
  return row.id
}
