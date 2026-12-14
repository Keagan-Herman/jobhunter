import { db } from '@/lib/db';
import { jobs, jobFeedback } from '@/lib/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user';
import { recordJobAction } from '@/lib/job-actions';

const ACTIONS = ['applied', 'interviewing', 'skipped', 'pending'] as const

export async function POST(request: Request) {
  try {
    const userId = await ensureLocalUser();

    const { jobId, action, reason } = await request.json()
    if (!ACTIONS.includes(action)) {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }

    // Only act on a job that belongs to this visitor
    const job = await db.query.jobs.findFirst({
      where: and(eq(jobs.id, jobId), eq(jobs.user_id, userId))
    });
    if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 })

    const result = await recordJobAction({
      userId,
      job,
      action: action as (typeof ACTIONS)[number],
      reason: typeof reason === 'string' ? reason : null,
      overwriteScoreReason: true,
    })

    return NextResponse.json({
      success: true,
      applied_at: result.applied_at,
      follow_up_date: result.follow_up_date,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function GET() {
  try {
    const userId = await ensureLocalUser();

    // Get last 20 feedback entries to build AI context
    const feedback = await db.query.jobFeedback.findMany({
      where: eq(jobFeedback.user_id, userId),
      orderBy: [desc(jobFeedback.created_at)],
      limit: 20,
      with: {
        job: {
            columns: {
                title: true,
                company: true,
                stack: true,
                score: true
            }
        }
      }
    });

    // Map to match the expected structure of the frontend/previous API
    const formattedFeedback = feedback.map(f => ({
        ...f,
        jobs: f.job
    }));

    return NextResponse.json({ feedback: formattedFeedback })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
