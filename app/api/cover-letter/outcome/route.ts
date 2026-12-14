import { db } from '@/lib/db';
import { coverLetters, coverLetterPatterns, jobs } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { generateContent } from '@/lib/groq'
import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user';
import { takeDailyLimit } from '@/lib/usage';
import { v4 as uuidv4 } from 'uuid';

export async function POST(request: Request) {
  try {
    const userId = await ensureLocalUser();

    const { coverLetterId, jobId, outcome } = await request.json()

    // Only act on a cover letter that belongs to this visitor
    const coverLetter = await db.query.coverLetters.findFirst({
      where: and(eq(coverLetters.id, coverLetterId), eq(coverLetters.user_id, userId)),
      columns: {
        content: true
      }
    });
    if (!coverLetter) return NextResponse.json({ error: 'Cover letter not found' }, { status: 404 })

    if (outcome === 'interviewed') {
      const quota = await takeDailyLimit(userId, 'cover_letter')
      if (!quota.allowed) return NextResponse.json({ error: quota.message }, { status: 429 })
    }

    await db.update(coverLetters)
      .set({ outcome })
      .where(and(eq(coverLetters.id, coverLetterId), eq(coverLetters.user_id, userId)));

    if (outcome === 'interviewed') {
      const job = await db.query.jobs.findFirst({
        where: and(eq(jobs.id, jobId), eq(jobs.user_id, userId)),
        columns: {
          title: true,
          company: true
        }
      });

      if (coverLetter?.content) {
        const prompt = `
Analyze this successful cover letter that led to an interview and extract 2-3 specific patterns that made it effective.

COVER LETTER:
${coverLetter.content}

Return ONLY valid JSON:
{
  "patterns": [
    "pattern 1 description",
    "pattern 2 description"
  ]
}
`
        const text = await generateContent(prompt)
        const clean = text.replace(/\`\`\`json|\`\`\`/g, '').trim()
        const { patterns } = JSON.parse(clean)

        for (const pattern of patterns) {
          await db.insert(coverLetterPatterns).values({
            id: uuidv4(),
            user_id: userId,
            pattern,
            outcome: 'interviewed',
            job_title: job?.title,
            company: job?.company
          })
        }
      }
    }

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
