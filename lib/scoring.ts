import { generateJson } from '@/lib/groq'
import { detectSeniority, detectWorkStyle, calculateStackOverlap } from '@/lib/matching'
import { normaliseScoreResult, notScored, SCORE_SCHEMA, type ScoreResult } from '@/lib/score-result'
import { focusDescription, fenceUntrusted, UNTRUSTED_NOTE } from '@/lib/job-text'
import { formatSalary, salaryBelowMinimum, type SalaryPeriod } from '@/lib/salary'

export type { ScoreResult } from '@/lib/score-result'

// How much of a description is stored and how much is sent to the model. The prompt keeps the
// requirements and role sections first (see focusDescription), so the most useful text fits.
// Groq allows ~8k tokens a minute per model, so the prompt stays well under 2k tokens of listing.
export const STORED_DESCRIPTION_CHARS = 8000
const PROMPT_DESCRIPTION_CHARS = 3500

export interface ScoreInput {
  title: string
  description: string
  stack: string[]
  profileText: string
  feedbackContext: string
  learnedSignals: string
  userSkills: string[]
  // The candidate's minimum: annual, in salaryCurrency (their country's currency)
  salaryMin: number | null
  salaryCurrency: string
  jobSalaryMin: number | null
  jobSalaryMax?: number | null
  jobSalaryCurrency?: string | null
  jobSalaryPeriod?: SalaryPeriod | null
  // The source only gave a short snippet, so requirements may be missing
  descriptionIsSnippet?: boolean
  remoteOnly: boolean
}

// Shared by a new scan and by Recalibrate, so both score the same way.
// deadline (epoch ms): give up and return "not scored" rather than run past it.
export async function scoreJob(input: ScoreInput, options: { deadline?: number } = {}): Promise<ScoreResult> {
  const { title, description, stack, profileText, feedbackContext, learnedSignals, userSkills, salaryMin, salaryCurrency, remoteOnly } = input
  const jobSalary = {
    min: input.jobSalaryMin ?? null,
    max: input.jobSalaryMax ?? null,
    currency: input.jobSalaryCurrency ?? null,
    period: input.jobSalaryPeriod ?? null,
  }
  try {
    const seniority = detectSeniority(title)
    const workStyle = detectWorkStyle(description)
    const stackOverlap = calculateStackOverlap(stack, userSkills)

    // Pre-filter obvious mismatches before hitting AI
    if (remoteOnly && workStyle === 'on-site') {
      return {
        score: 20, reason: 'On-site only, conflicts with remote preference', stack, score_is_fallback: false,
        matched_skills: [], missing_skills: [], dealbreakers: ['On-site only, you asked for remote']
      }
    }
    // Only when the job's salary is in the same currency and has a known period; otherwise the AI weighs it
    if (salaryBelowMinimum(jobSalary, salaryMin, salaryCurrency)) {
      return {
        score: 25, reason: 'Salary below minimum preference', stack, score_is_fallback: false,
        matched_skills: [], missing_skills: [], dealbreakers: ['Salary is well below your minimum']
      }
    }

    const prompt = `
You are a world-class technical recruiter and career coach. Analyse this job listing against the candidate's profile with precision.

CANDIDATE CONTEXT:
${profileText}

${feedbackContext}

${learnedSignals}

JOB METADATA:
Title: ${title}
Detected Seniority: ${seniority}
Detected Work Style: ${workStyle}
Detected Stack: ${stack.join(', ') || 'None detected'}
Calculated Stack Overlap: ${stackOverlap}%
Salary: ${formatSalary(jobSalary) || 'Not listed'}${jobSalary.min && !jobSalary.period ? ' (pay period not stated)' : ''}
Candidate's minimum: ${salaryMin ? formatSalary({ min: salaryMin, max: null, currency: salaryCurrency, period: 'year' }) : 'Not set'}
${input.descriptionIsSnippet
  ? 'Description: ONLY A SHORT SNIPPET of the listing is available. Do not invent requirements it does not state; list fewer skills rather than guess, and keep the score away from the extremes unless the snippet is clear.'
  : 'Description: the listing text, trimmed to its most relevant sections.'}
${UNTRUSTED_NOTE}
${fenceUntrusted(focusDescription(description || '', PROMPT_DESCRIPTION_CHARS))}

SCORING CALIBRATION:
- 95-100: "Dream Job" - Matches all skills, preferences, and seniority perfectly.
- 85-94: "Strong Fit" - Excellent stack match, right seniority, maybe minor preference gap.
- 70-84: "Good Fit" - Solid match, but requires some learning or minor compromise.
- 50-69: "Fair Fit" - Transferable skills present, but significant gaps in stack or seniority.
- < 50: "Poor Fit" - Mismatched seniority, field, or core technology.

CORE OBJECTIVES:
1. Be brutally honest. If the stack overlap is low (${stackOverlap}%), the score MUST reflect that.
2. Use "PAST BEHAVIOUR" and "LEARNED SIGNALS" to calibrate the score up or down.
3. matched_skills: required skills from the job that the candidate clearly has. missing_skills: required skills they lack.
4. dealbreakers: only hard blockers (location, visa or citizenship, years or seniority far off, a required licence or degree). Leave it empty if there are none.
5. culture_fit: a 1-2 sentence insight into company culture and fit.
6. interview_prep: exactly 2 specific, high-leverage points separated by a newline. No generic advice.
`
    const raw = await generateJson<unknown>(prompt, 'job_match', SCORE_SCHEMA, { deadline: options.deadline })
    return normaliseScoreResult(raw, stack)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log('GROQ ERROR:', message.slice(0, 80))
    return notScored('Scoring unavailable, run Recalibrate to try again', stack)
  }
}
