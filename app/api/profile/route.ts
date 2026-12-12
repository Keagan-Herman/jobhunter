import { db } from '@/lib/db';
import { profiles } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user';

export async function GET() {
  try {
    const userId = await ensureLocalUser();
    const profile = await db.query.profiles.findFirst({
      where: eq(profiles.id, userId)
    });
    return NextResponse.json({ profile })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

// Only these fields can be saved. Spreading the whole request body let a caller overwrite any column,
// including id and last_scan_at (which skips the scan cooldown).
const EDITABLE_FIELDS = [
  'full_name', 'job_title', 'company', 'education', 'skills', 'experience', 'projects',
  'search_terms', 'country', 'salary_min', 'remote_only', 'email', 'email_notifications',
  'cover_letter_tone', 'cover_letter_length', 'career_context', 'career_boards'
] as const

export async function POST(request: Request) {
  try {
    const userId = await ensureLocalUser();
    const body = await request.json();

    const updates: Record<string, unknown> = {}
    for (const field of EDITABLE_FIELDS) {
      if (field in body) updates[field] = body[field]
    }
    if ('email' in updates) {
      const email = typeof updates.email === 'string' ? updates.email.trim() : ''
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: 'That email address does not look right.' }, { status: 400 })
      }
      updates.email = email || null
    }
    if ('career_boards' in updates) {
      const boards = Array.isArray(updates.career_boards) ? updates.career_boards : []
      updates.career_boards = boards.filter((b): b is string => typeof b === 'string' && !!b.trim()).map(b => b.trim()).slice(0, 20)
    }

    await db.update(profiles)
      .set({
        ...updates,
        updated_at: new Date().toISOString()
      })
      .where(eq(profiles.id, userId));

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
