import { db } from '@/lib/db';
import { jobs, interviewOutcomes, learnedSignals } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user';
import { v4 as uuidv4 } from 'uuid';
import { parseOutcome } from '@/lib/follow-up';

async function updateLearnedSignals(
  userId: string,
  job: { stack: string[] | null, seniority: string | null, work_style: string | null },
  outcome: 'positive' | 'negative'
) {
  const signals = [
    ...(job.stack || []).map((s: string) => ({ type: 'stack', value: s })),
    ...(job.seniority ? [{ type: 'seniority', value: job.seniority }] : []),
    ...(job.work_style && job.work_style !== 'unspecified'
      ? [{ type: 'work_style', value: job.work_style }]
      : []),
  ]

  for (const signal of signals) {
    const existing = await db.query.learnedSignals.findFirst({
      where: and(
        eq(learnedSignals.user_id, userId),
        eq(learnedSignals.signal_type, signal.type),
        eq(learnedSignals.signal_value, signal.value),
        eq(learnedSignals.outcome, outcome)
      )
    });

    if (existing) {
      await db.update(learnedSignals)
        .set({
          weight: (existing.weight || 0) + 0.5,
          updated_at: new Date().toISOString()
        })
        .where(eq(learnedSignals.id, existing.id));
    } else {
      await db.insert(learnedSignals).values({
        id: uuidv4(),
        user_id: userId,
        signal_type: signal.type,
        signal_value: signal.value,
        weight: 1.0,
        outcome
      })
    }
  }
}

// Records how an application ended (offer, rejected, no reply, withdrew), or reopens it with outcome null.
// The job keeps its applied or interviewing status, so it still counts as one you wanted.
export async function POST(request: Request) {
  try {
    const userId = await ensureLocalUser();

    const { jobId, outcome: rawOutcome, feedback, interviewRound } = await request.json()
    const outcome = parseOutcome(rawOutcome)
    if (rawOutcome !== null && !outcome) {
      return NextResponse.json({ error: 'Unknown outcome' }, { status: 400 })
    }

    const job = await db.query.jobs.findFirst({
        where: and(eq(jobs.id, jobId), eq(jobs.user_id, userId))
    });

    if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 })
    if (job.status !== 'applied' && job.status !== 'interviewing') {
      return NextResponse.json({ error: 'Mark the job applied before recording an outcome' }, { status: 400 })
    }

    await db.update(jobs)
      .set({ outcome, updated_at: new Date().toISOString() })
      .where(and(eq(jobs.id, jobId), eq(jobs.user_id, userId)));

    if (!outcome) return NextResponse.json({ success: true, outcome: null })

    await db.insert(interviewOutcomes).values({
      id: uuidv4(),
      user_id: userId,
      job_id: jobId,
      outcome,
      interview_round: interviewRound || 1,
      feedback: feedback || null
    })

    // An offer says the job was a good fit and a rejection says it may not have been. No reply or
    // withdrawing says little about fit, so those don't change what the scorer learns.
    if (outcome === 'offer' || outcome === 'rejected') {
      await updateLearnedSignals(userId, job, outcome === 'offer' ? 'positive' : 'negative')
    }

    return NextResponse.json({ success: true, outcome })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
