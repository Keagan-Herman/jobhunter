import { db } from '@/lib/db'
import { jobs } from '@/lib/db/schema'
import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user'
import { checkScores } from '@/lib/score-check'

// How well the match scores line up with what this person applied to and skipped.
export async function GET() {
  try {
    const userId = await ensureLocalUser()
    const decided = await db.query.jobs.findMany({
      where: and(
        eq(jobs.user_id, userId),
        isNotNull(jobs.score),
        eq(jobs.score_is_fallback, false),
        inArray(jobs.status, ['applied', 'interviewing', 'skipped'])
      ),
      columns: { score: true, status: true, title: true, company: true },
    })
    return NextResponse.json(checkScores(decided))
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
