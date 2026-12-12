import { db } from '@/lib/db';
import { jobs } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user';

// Only the tracking fields the dashboard edits can be changed here. Spreading the whole request body
// let a caller rewrite any column, including user_id and score.
const EDITABLE_FIELDS = ['notes', 'interview_date', 'contact_name', 'contact_email', 'offer_amount', 'follow_up_date'] as const

export async function POST(request: Request) {
  try {
    const userId = await ensureLocalUser();
    const body = await request.json();
    const id = body?.id;
    if (typeof id !== 'string' || !id) {
      return NextResponse.json({ error: 'Missing job id' }, { status: 400 })
    }

    const updates: Record<string, unknown> = {}
    for (const field of EDITABLE_FIELDS) {
      if (field in body) updates[field] = body[field]
    }

    await db.update(jobs)
      .set({
        ...updates,
        updated_at: new Date().toISOString()
      })
      .where(and(
          eq(jobs.id, id),
          eq(jobs.user_id, userId)
      ));

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
