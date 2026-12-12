import { db, initDb } from '@/lib/db'
import { profiles } from '@/lib/db/schema'
import { and, isNotNull } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { isCronAuthorised } from '@/lib/cron-auth'
import { sendDigest } from '@/lib/digest'

// Sends the shortlist email on its own, without scanning first. The daily cron (/api/cron/daily)
// scans and then emails; this route is for a manual resend.
export async function GET(request: Request) {
  if (!isCronAuthorised(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    await initDb()
    const userProfiles = await db.query.profiles.findMany({
      where: and(isNotNull(profiles.full_name), isNotNull(profiles.email))
    })

    let notified = 0
    let errors = 0
    for (const profile of userProfiles) {
      try {
        if (await sendDigest(profile) === 'sent') notified++
      } catch (err: unknown) {
        console.log(`[NOTIFY] Failed for ${profile.id}: ${err instanceof Error ? err.message : String(err)}`)
        errors++
      }
    }
    return NextResponse.json({ success: true, notified, errors })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
