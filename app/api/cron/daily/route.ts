import { db, initDb } from '@/lib/db'
import { profiles } from '@/lib/db/schema'
import { and, asc, eq, isNotNull } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { isCronAuthorised } from '@/lib/cron-auth'
import { runScan } from '@/lib/scan'
import { sendDigest } from '@/lib/digest'
import { ensureShortlist } from '@/lib/shortlist'
import { isAllowedRecipient } from '@/lib/digest-email'

export const maxDuration = 60

// One scan takes up to ~45s (fetching plus a 40s scoring deadline), so only start a new user while
// there is clearly time for it. On Vercel Hobby the cron runs once a day, so in practice this serves
// one or two users per run; Pro (more frequent crons or a longer maxDuration) raises that.
const START_BUDGET_MS = 12_000

// Morning run: scan for each person who has the daily email on, then send their top new matches.
// People whose last scan is oldest go first, so everyone gets a turn across runs.
export async function GET(request: Request) {
  if (!isCronAuthorised(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const started = Date.now()
  const results: { user: string; scan: string; email: string }[] = []

  try {
    await initDb()
    const candidates = await db.query.profiles.findMany({
      where: and(isNotNull(profiles.full_name), isNotNull(profiles.email), eq(profiles.email_notifications, true)),
      orderBy: [asc(profiles.last_scan_at)]
    })
    // Only people on the DIGEST_EMAILS list, so demo visitors cannot run up API usage.
    const eligible = candidates.filter(p => isAllowedRecipient(p.email, process.env.DIGEST_EMAILS))

    for (const profile of eligible) {
      if (Date.now() - started > START_BUDGET_MS) break
      const entry = { user: profile.id, scan: 'skipped', email: 'skipped' }
      try {
        const scan = await runScan(profile.id, { ignoreCooldown: true })
        entry.scan = scan.success ? `saved ${scan.saved}` : scan.error
        // Stored even when the email is off, so the phone app shows the same morning shortlist
        await ensureShortlist(profile.id)
        const fresh = await db.query.profiles.findFirst({ where: eq(profiles.id, profile.id) })
        entry.email = await sendDigest(fresh ?? profile)
      } catch (err: unknown) {
        entry.email = `error: ${err instanceof Error ? err.message : String(err)}`
      }
      results.push(entry)
    }

    return NextResponse.json({ success: true, eligible: eligible.length, processed: results.length, results })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ success: false, error: message, results }, { status: 500 })
  }
}
