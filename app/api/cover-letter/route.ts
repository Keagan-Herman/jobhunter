import { db } from '@/lib/db';
import { jobs, profiles, coverLetters, coverLetterPatterns } from '@/lib/db/schema';
import { eq, and, desc } from 'drizzle-orm';
import { generateText, generateJson } from '@/lib/groq'
import {
  inventedNumbers, dropSentencesWith, dropClaimSentences, withoutClaimsNote, factCheckPrompt, FACT_CHECK_SCHEMA,
  type UnsupportedClaim
} from '@/lib/letter-check'
import { NextResponse } from 'next/server'
import { getUserProfile } from '@/lib/profile'
import { ensureLocalUser } from '@/lib/db/user';
import { v4 as uuidv4 } from 'uuid';
import { takeDailyLimit } from '@/lib/usage'
import { focusDescription, fenceUntrusted, UNTRUSTED_NOTE } from '@/lib/job-text'

export const maxDuration = 60
// Two drafts at most and a fact-check, all well inside the 60s limit
const LETTER_BUDGET_MS = 50_000
// Leave this much for the fact-check before trying a second draft
const FACT_CHECK_RESERVE_MS = 12_000
// A rewrite plus a second check needs about this long
const REWRITE_MIN_MS = 20_000

async function getUserPreferences(userId: string): Promise<{
  tone: string, length: string, context: string
}> {
  const data = await db.query.profiles.findFirst({
    where: eq(profiles.id, userId),
    columns: {
      cover_letter_tone: true,
      cover_letter_length: true,
      career_context: true
    }
  });

  return {
    tone: data?.cover_letter_tone || 'professional',
    length: data?.cover_letter_length || 'short',
    context: data?.career_context || 'experienced'
  }
}

async function getSuccessfulPatterns(userId: string): Promise<string> {
  const patterns = await db.query.coverLetterPatterns.findMany({
    where: and(
        eq(coverLetterPatterns.user_id, userId),
        eq(coverLetterPatterns.outcome, 'interviewed')
    ),
    orderBy: [desc(coverLetterPatterns.created_at)],
    limit: 5
  });

  if (!patterns?.length) return ''

  return `
PATTERNS FROM YOUR SUCCESSFUL COVER LETTERS (that led to interviews):
${patterns.map((p) => `- ${p.pattern} (worked for ${p.job_title} at ${p.company})`).join('\n')}

Incorporate these patterns naturally into this cover letter.
  `.trim()
}

// Lists the claims in words that the profile doesn't back, on the larger model (the fast one passed
// made-up results as supported). Null when the check can't run (rate limit, timeout).
async function findUnsupported(letter: string, profile: string, deadline: number): Promise<UnsupportedClaim[] | null> {
  try {
    const result = await generateJson<{ unsupported: UnsupportedClaim[] }>(
      factCheckPrompt(letter, profile), 'letter_fact_check', FACT_CHECK_SCHEMA, { deadline, model: 'large' }
    )
    return result.unsupported || []
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[cover-letter] fact-check skipped:', message.slice(0, 120))
    return null
  }
}

// Removes sentences with figures that none of the sources contain.
function dropInventedFigures(letter: string, sources: string[]): string {
  const invented = inventedNumbers(letter, sources)
  if (!invented.length) return letter
  console.log(`[cover-letter] removed sentences with invented figures: ${invented.join(', ')}`)
  return dropSentencesWith(letter, invented)
}

export async function POST(request: Request) {
  const deadline = Date.now() + LETTER_BUDGET_MS
  try {
    const userId = await ensureLocalUser();

    const { jobId } = await request.json()
    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
    }

    const job = await db.query.jobs.findFirst({
      where: and(eq(jobs.id, jobId), eq(jobs.user_id, userId))
    });

    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 })
    }

    const quota = await takeDailyLimit(userId, 'cover_letter')
    if (!quota.allowed) {
      return NextResponse.json({ error: quota.message }, { status: 429 })
    }

    const { profileText: profile } = await getUserProfile(userId)
    const preferences = await getUserPreferences(userId)
    const patterns = await getSuccessfulPatterns(userId)

    const toneGuide = {
      professional: 'formal, confident and polished, like a senior professional',
      conversational: 'warm, friendly and natural, like talking to a person not a recruiter',
      creative: 'bold, distinctive and memorable, break conventions slightly'
    }

    const lengthGuide = {
      short: 'maximum 3 paragraphs, under 200 words, punchy and direct',
      detailed: '4-5 paragraphs, up to 350 words, thorough but not padded'
    }

    const contextGuide = {
      first_job: 'This is their first job, emphasise potential, education, and eagerness to learn over experience',
      career_change: 'They are changing careers, emphasise transferable skills and motivation for the change',
      experienced: 'They are an experienced hire, lead with impact and the specific achievements in their CV data'
    }

    const prompt = `
You are an elite ghostwriter for top-tier software engineers. Your goal is to write a cover letter that sounds authentic, high-impact, and irresistibly relevant.

CANDIDATE DATA:
${profile}

SUCCESSFUL PATTERNS TO REPLICATE:
${patterns}

TARGET JOB:
Title: ${job.title}
Company: ${job.company}
Location: ${job.location}
Key Stack: ${(job.stack || []).join(', ')}
${UNTRUSTED_NOTE}
${fenceUntrusted(focusDescription(job.description || '', 4000))}

WRITING PARAMETERS:
- Tone: ${toneGuide[preferences.tone as keyof typeof toneGuide]}
- Length: ${lengthGuide[preferences.length as keyof typeof lengthGuide]}
- Career context: ${contextGuide[preferences.context as keyof typeof contextGuide]}

MISSION-CRITICAL RULES:
0. TRUTH FIRST: The candidate will send this letter under their own name, so every claim must come from CANDIDATE DATA. Never invent numbers, percentages, user counts, uptime, team sizes, job titles, employers, certifications, tools or results. Do not claim experience with a technology unless it appears in CANDIDATE DATA. If the job asks for something the candidate lacks, either leave it out or say plainly they would be learning it. When the data has no figure, describe the work without one.
1. NO CLICHÉS: Absolute ban on "passionate", "motivated", "dynamic", "team player", "highly skilled", "looking for a challenge".
2. NO WEAK OPENINGS: Do not start with "I am writing to...", "My name is...", or "I was excited to see...". Start with a punchy value proposition or a specific observation about the company's product/engineering.
3. SHOW, DON'T TELL: Instead of saying you're good at React, reference specific work from CANDIDATE DATA that matches the job's requirements.
4. BE CONCISE: Respect the reader's time. Every sentence must earn its place.
5. CALL TO ACTION: End with a confident, direct next step.
6. FORMAT: No headers, no "Dear X", no "Sincerely". Just the core narrative paragraphs.

Before you answer, check every number in your letter against CANDIDATE DATA and the job listing. Remove any number, percentage or count that is not written there.
`

    // The letter is checked before it is shown: any figure that isn't in the profile, the listing or
    // the user's own past patterns gets one rewrite, and sentences still carrying one are removed.
    const sources = [profile, patterns, job.title, job.company, job.description || '']
    let content: string
    try {
      content = await generateText(prompt, { deadline })
      const invented = inventedNumbers(content, sources)
      if (invented.length && deadline - Date.now() > 15_000 + FACT_CHECK_RESERVE_MS) {
        const retry = await generateText(
          `${prompt}\nYour previous draft used figures that are not in CANDIDATE DATA or the job listing: ${invented.join(', ')}. Write the letter again without any figure that isn't there.`,
          { deadline }
        ).catch(() => null)
        if (retry) content = retry
      }
      content = dropInventedFigures(content, sources)

      // Claims in words: rewrite once without them when there is time, check the rewrite, and remove
      // whatever flagged sentence is left. If the check can't run, the number-checked letter goes out.
      let claims = await findUnsupported(content, profile, deadline)
      if (claims?.length && deadline - Date.now() > REWRITE_MIN_MS) {
        const rewrite = await generateText(`${prompt}\n${withoutClaimsNote(claims)}`, { deadline }).catch(() => null)
        if (rewrite) {
          const checkedRewrite = dropInventedFigures(rewrite, sources)
          const rewriteClaims = await findUnsupported(checkedRewrite, profile, deadline)
          if (rewriteClaims) {
            content = checkedRewrite
            claims = rewriteClaims
          }
        }
      }
      if (claims?.length) {
        console.log(`[cover-letter] removed ${claims.length} unsupported claim(s): ${claims.map(c => c.claim).join('; ').slice(0, 200)}`)
        content = dropClaimSentences(content, claims)
        if (!content) throw new Error('No supported sentences left in the letter')
      } else if (claims) {
        console.log('[cover-letter] fact-check found nothing unsupported')
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      console.error('[cover-letter] generation failed:', message.slice(0, 120))
      await quota.refund().catch(() => {})
      return NextResponse.json({ error: 'Could not write the cover letter just now. Please try again in a minute.' }, { status: 503 })
    }

    const existing = await db.query.coverLetters.findFirst({
      where: eq(coverLetters.job_id, jobId),
      orderBy: [desc(coverLetters.version)],
      columns: { id: true, version: true }
    });
    const nextVersion = existing?.version ? existing.version + 1 : 1
    await db.insert(coverLetters).values({
      id: uuidv4(),
      job_id: jobId,
      content,
      version: nextVersion,
      user_id: userId
    });

    // Plain text in one piece; the dashboard reads the body the same way it read the old stream
    return new Response(content, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
    })

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message, success: false }, { status: 500 })
  }
}
