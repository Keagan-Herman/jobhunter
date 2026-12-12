// Pure helpers for the AI match score. No imports, so they can be unit tested in isolation.

export interface ScoreResult {
  // null means "not scored": the AI call failed or was skipped. Never show it as a number.
  score: number | null
  reason: string
  stack: string[]
  score_is_fallback: boolean
  culture_fit?: string
  interview_prep?: string
  matched_skills: string[]
  missing_skills: string[]
  dealbreakers: string[]
}

export const SCORE_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer', description: 'Match from 0 to 100' },
    reason: { type: 'string', description: 'One sentence explaining the score' },
    stack: { type: 'array', items: { type: 'string' }, description: 'Skills and tools the job asks for' },
    matched_skills: { type: 'array', items: { type: 'string' }, description: 'Required skills the candidate has' },
    missing_skills: { type: 'array', items: { type: 'string' }, description: 'Required skills the candidate lacks' },
    dealbreakers: { type: 'array', items: { type: 'string' }, description: 'Hard blockers such as location, visa, seniority or a required licence. Empty if none.' },
    culture_fit: { type: 'string' },
    interview_prep: { type: 'string', description: 'Exactly two points separated by a newline' }
  },
  required: ['score', 'reason', 'stack', 'matched_skills', 'missing_skills', 'dealbreakers', 'culture_fit', 'interview_prep'],
  additionalProperties: false
} as const

function cleanList(value: unknown, limit = 12): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = item.trim().slice(0, 80)
    if (!text || seen.has(text.toLowerCase())) continue
    seen.add(text.toLowerCase())
    out.push(text)
    if (out.length >= limit) break
  }
  return out
}

function cleanText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

// Turns whatever the model returned into a safe ScoreResult. A missing or non-numeric score means
// the result is not trusted, so it is saved as "not scored" rather than guessed.
export function normaliseScoreResult(raw: unknown, fallbackStack: string[]): ScoreResult {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const numeric = typeof data.score === 'number' ? data.score : Number(data.score)
  if (data.score === null || data.score === undefined || data.score === '' || !Number.isFinite(numeric)) {
    return notScored('Scoring returned no score, run Recalibrate to try again', fallbackStack)
  }
  const stack = cleanList(data.stack, 20)
  return {
    score: Math.max(0, Math.min(100, Math.round(numeric))),
    reason: cleanText(data.reason) ?? 'No reason given',
    stack: stack.length ? stack : fallbackStack,
    score_is_fallback: false,
    culture_fit: cleanText(data.culture_fit),
    interview_prep: cleanText(data.interview_prep),
    matched_skills: cleanList(data.matched_skills),
    missing_skills: cleanList(data.missing_skills),
    dealbreakers: cleanList(data.dealbreakers, 5)
  }
}

export function notScored(reason: string, stack: string[]): ScoreResult {
  return {
    score: null,
    reason,
    stack,
    score_is_fallback: true,
    matched_skills: [],
    missing_skills: [],
    dealbreakers: []
  }
}

// True when a job has no trustworthy score to show.
export function isUnscored(job: { score: number | null | undefined; score_is_fallback?: boolean | null }): boolean {
  return job.score === null || job.score === undefined || !!job.score_is_fallback
}
