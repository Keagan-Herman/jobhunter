import { db, initDb } from '@/lib/db'
import { devices, profiles } from '@/lib/db/schema'
import { and, asc, eq, exists, isNotNull, isNull, or } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { isCronAuthorised } from '@/lib/cron-auth'
import { runScan } from '@/lib/scan'
import { sendDigest } from '@/lib/digest'
import { ensureShortlist } from '@/lib/shortlist'
import { isAllowedRecipient } from '@/lib/digest-email'
import { checkReceipts, pushShortlist } from '@/lib/push'

export const maxDuration = 60

// One scan takes up to ~40s (fetching plus scoring that stops 40s after the run starts), so only start a new user while
// there is clearly time for it. On Vercel Hobby the cron runs once a day, so in practice this serves
// one or two users per run; Pro (more frequent crons or a longer maxDuration) raises that.
const START_BUDGET_MS = 12_000
const CRON_SCORING_END_MS = 40_000

// Morning run: scan for each person who has the daily email or the phone notification on, then send
// their top new matches by email and push.
// People whose last scan is oldest go first, so everyone gets a turn across runs.
export async function GET(request: Request) {
  if (!isCronAuthorised(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const started = Date.now()
  const results: { user: string; scan: string; email: string; push: string }[] = []
  let receipts: number | string = 0

  try {
    await initDb()
    // Yesterday's push receipts first: stops sending to phones that uninstalled the app.
    receipts = await checkReceipts().catch((err: unknown) => `error: ${err instanceof Error ? err.message : String(err)}`)
    const candidates = await db.select().from(profiles)
      .where(and(
        isNotNull(profiles.full_name),
        isNotNull(profiles.email),
        or(
          eq(profiles.email_notifications, true),
          // Phone notification on and a phone registered for it.
          and(
            eq(profiles.push_enabled, true),
            exists(db.select({ id: devices.id }).from(devices).where(and(eq(devices.user_id, profiles.id), isNull(devices.disabled_at)))),
          ),
        ),
      ))
      .orderBy(asc(profiles.last_scan_at))
    // Only people on the DIGEST_EMAILS list, so demo visitors cannot run up API usage.
    const eligible = candidates.filter(p => isAllowedRecipient(p.email, process.env.DIGEST_EMAILS))

    for (const profile of eligible) {
      if (Date.now() - started > START_BUDGET_MS) break
      const entry = { user: profile.id, scan: 'skipped', email: 'skipped', push: 'skipped' }
      try {
        // Scoring stops in time to leave room for the shortlist, email and push before the 60s limit
        const scan = await runScan(profile.id, { ignoreCooldown: true, deadline: started + CRON_SCORING_END_MS })
        entry.scan = scan.success ? `saved ${scan.saved}` : scan.error
        // Stored even when the email is off, so the phone app shows the same morning shortlist
        const date = await ensureShortlist(profile.id)
        const fresh = await db.query.profiles.findFirst({ where: eq(profiles.id, profile.id) })
        entry.email = await sendDigest(fresh ?? profile)
        entry.push = await pushShortlist(profile.id, date)
      } catch (err: unknown) {
        entry.email = `error: ${err instanceof Error ? err.message : String(err)}`
      }
      results.push(entry)
    }

    return NextResponse.json({ success: true, eligible: eligible.length, processed: results.length, receipts, results })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ success: false, error: message, results }, { status: 500 })
  }
}
