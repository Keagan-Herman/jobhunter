import { db } from '@/lib/db';
import { jobs, jobFeedback, learnedSignals } from '@/lib/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import { NextResponse } from 'next/server'
import { v4 as uuidv4 } from 'uuid';
import { ensureLocalUser } from '@/lib/db/user';
import { followUpDate } from '@/lib/follow-up';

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

    // Save feedback
    await db.insert(jobFeedback).values({
      id: uuidv4(),
      user_id: userId,
      job_id: jobId,
      action,
      reason: reason || null
    })

    // Update job status. "interviewing" used to be saved as "applied", so it was lost on reload.
    const status = action as (typeof ACTIONS)[number]
    const now = new Date()
    const startsApplication = (status === 'applied' || status === 'interviewing') && !job.applied_at

    await db.update(jobs)
      .set({
        status,
        score_reason: (action === 'skipped' && reason) ? `Skipped: ${reason}` : undefined,
        // First time it's applied to: remember when, and suggest following up a week later
        ...(startsApplication ? { applied_at: now.toISOString() } : {}),
        ...(startsApplication && !job.follow_up_date ? { follow_up_date: followUpDate(now) } : {}),
        // Moving a job back to the list or skipping it reopens it
        ...(status === 'pending' || status === 'skipped' ? { outcome: null } : {}),
        updated_at: now.toISOString(),
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.user_id, userId)));

    // Extract signals if skipped
    if (action === 'skipped' && reason) {
        // Add to learned_signals with negative outcome
        const signalType = reason.toLowerCase().includes('stack') ? 'stack' :
                           reason.toLowerCase().includes('senior') ? 'seniority' :
                           reason.toLowerCase().includes('salary') ? 'salary' : 'preference'

        await db.insert(learnedSignals).values({
            id: uuidv4(),
            user_id: userId,
            signal_type: signalType,
            signal_value: reason,
            weight: 0.5,
            outcome: 'negative'
        })
    }

    return NextResponse.json({
      success: true,
      applied_at: startsApplication ? now.toISOString() : job.applied_at,
      follow_up_date: startsApplication && !job.follow_up_date ? followUpDate(now) : job.follow_up_date,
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
